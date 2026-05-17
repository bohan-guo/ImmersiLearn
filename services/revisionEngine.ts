import { GraphData, GraphLink, GraphNode, OperationLogEntry } from './types';
import { normalizeRelation, relationLayer } from './ontology';

const endpointId = (endpoint: string | GraphNode): string =>
  typeof endpoint === 'string' ? endpoint : endpoint.id;

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export interface AffectedSubgraph {
  nodeIds: string[];
  linkIds: string[];
  distances: Record<string, number>;
}

export interface UserRevision {
  type: 'revise_relation' | 'rename_node' | 'confirm_node' | 'reject_node' | 'annotate_node';
  targetId: string;
  value?: string;
  note?: string;
}

export interface ExplorationAnchor {
  node: GraphNode;
  score: number;
  reasons: string[];
}

const relationDependencyWeight = (relation: string) => {
  const normalized = normalizeRelation(relation);
  if (normalized === 'supports' || normalized === 'contradicts') return 1;
  if (normalized === 'depends_on' || normalized === 'prerequisite_of') return 0.9;
  if (normalized === 'causes' || normalized === 'mitigates' || normalized === 'improves') return 0.8;
  if (normalized === 'part_of' || normalized === 'is_a') return 0.7;
  if (normalized === 'asked_about' || normalized === 'annotates') return 0.35;
  return 0.5;
};

export const computeAffectedSubgraph = (
  graph: GraphData,
  targetId: string,
  depth = 2
): AffectedSubgraph => {
  const adjacency = new Map<string, Array<{ id: string; weight: number }>>();
  const linkIds: string[] = [];
  const seedNodes = new Set<string>();
  const targetLinkIds = new Set<string>();

  graph.links.forEach((link) => {
    const source = endpointId(link.source);
    const target = endpointId(link.target);
    const linkId = link.id || `${source}__${target}__${link.relation}`;
    if (linkId === targetId) {
      seedNodes.add(source);
      seedNodes.add(target);
      targetLinkIds.add(linkId);
    }
    if (!adjacency.has(source)) adjacency.set(source, []);
    if (!adjacency.has(target)) adjacency.set(target, []);
    const weight = relationDependencyWeight(link.relationType || link.relation);
    adjacency.get(source)?.push({ id: target, weight });
    adjacency.get(target)?.push({ id: source, weight: weight * 0.75 });
  });

  const initialNodes = seedNodes.size > 0 ? [...seedNodes] : [targetId];
  const visited = new Set<string>(initialNodes);
  const distances: Record<string, number> = Object.fromEntries(initialNodes.map((id) => [id, 0]));
  const queue: Array<{ id: string; distance: number }> = initialNodes.map((id) => ({ id, distance: 0 }));

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || current.distance >= depth) continue;
    (adjacency.get(current.id) || []).forEach((neighbor) => {
      if (neighbor.weight < 0.3) return;
      if (visited.has(neighbor.id)) return;
      visited.add(neighbor.id);
      distances[neighbor.id] = current.distance + 1;
      queue.push({ id: neighbor.id, distance: current.distance + 1 });
    });
  }

  graph.links.forEach((link) => {
    const source = endpointId(link.source);
    const target = endpointId(link.target);
    const linkId = link.id || `${source}__${target}__${link.relation}`;
    if (targetLinkIds.has(linkId) || (visited.has(source) && visited.has(target))) {
      linkIds.push(link.id || `${source}__${target}__${link.relation}`);
    }
  });

  return {
    nodeIds: [...visited],
    linkIds,
    distances
  };
};

export const applyUserRevision = (
  graph: GraphData,
  revision: UserRevision
): GraphData => {
  const timestamp = Date.now();
  const affected = computeAffectedSubgraph(graph, revision.targetId);
  const operationId = `log_revision_${revision.targetId}_${timestamp}`;
  const operationLog: OperationLogEntry[] = [
    ...(graph.operationLog || []),
    {
      id: operationId,
      actor: 'user',
      operation: revision.type,
      targetId: revision.targetId,
      timestamp,
      summary: revision.note || revision.value
    }
  ];

  const nodes = graph.nodes.map((node) => {
    if (node.id !== revision.targetId) {
      if (!affected.nodeIds.includes(node.id)) return node;
      const distance = affected.distances[node.id] ?? 1;
      const decay = Math.max(0.03, 0.12 / Math.max(1, distance));
      return {
        ...node,
        stale: true,
        revisionImpact: {
          sourceOperationId: operationId,
          affectedAt: timestamp,
          distance,
          rationale: `Affected by ${revision.type} on ${revision.targetId}.`
        },
        uncertainty: node.uncertainty
          ? {
              ...node.uncertainty,
              confidence: clamp01(node.uncertainty.confidence - decay),
              ambiguity: clamp01(node.uncertainty.ambiguity + decay),
              conflictRisk: clamp01(node.uncertainty.conflictRisk + decay),
              rationale: 'Marked stale because a structurally dependent element was revised.'
            }
          : node.uncertainty,
        updatedAt: timestamp
      };
    }

    if (revision.type === 'rename_node' && revision.value) {
      return {
        ...node,
        label: revision.value,
        visitStatus: 'revised' as const,
        stale: false,
        revisionImpact: undefined,
        updatedAt: timestamp,
        provenance: {
          source: 'user' as const,
          timestamp,
          operationId: operationLog[operationLog.length - 1].id
        }
      };
    }

    if (revision.type === 'confirm_node') {
      return {
        ...node,
        visitStatus: 'revised' as const,
        stale: false,
        revisionImpact: undefined,
        uncertainty: {
          confidence: 1,
          ambiguity: 0,
          conflictRisk: 0,
          status: 'user_confirmed' as const,
          rationale: revision.note || 'User confirmed this structure.'
        },
        updatedAt: timestamp
      };
    }

    if (revision.type === 'reject_node') {
      return {
        ...node,
        visitStatus: 'revised' as const,
        stale: true,
        revisionImpact: {
          sourceOperationId: operationId,
          affectedAt: timestamp,
          distance: 0,
          rationale: revision.note || 'User rejected this structure.'
        },
        uncertainty: {
          confidence: 0,
          ambiguity: 1,
          conflictRisk: 1,
          status: 'contested' as const,
          rationale: revision.note || 'User rejected this structure.'
        },
        updatedAt: timestamp
      };
    }

    if (revision.type === 'annotate_node' && revision.note) {
      return {
        ...node,
        annotations: [
          ...(node.annotations || []),
          {
            id: `annotation_${node.id}_${timestamp}`,
            targetId: node.id,
            text: revision.note,
            createdAt: timestamp
          }
        ],
        stale: false,
        updatedAt: timestamp
      };
    }

    return node;
  });

  const links = graph.links.map((link): GraphLink => {
    const linkId = link.id || `${endpointId(link.source)}__${endpointId(link.target)}__${link.relation}`;
    if (linkId !== revision.targetId) {
      if (!affected.linkIds.includes(linkId)) return link;
      const sourceDistance = affected.distances[endpointId(link.source)] ?? 1;
      const targetDistance = affected.distances[endpointId(link.target)] ?? 1;
      const distance = Math.min(sourceDistance, targetDistance);
      const decay = Math.max(0.03, 0.1 / Math.max(1, distance));
      return {
        ...link,
        stale: true,
        revisionImpact: {
          sourceOperationId: operationId,
          affectedAt: timestamp,
          distance,
          rationale: `Affected by ${revision.type} on ${revision.targetId}.`
        },
        uncertainty: link.uncertainty
          ? {
              ...link.uncertainty,
              confidence: clamp01(link.uncertainty.confidence - decay),
              ambiguity: clamp01(link.uncertainty.ambiguity + decay),
              conflictRisk: clamp01(link.uncertainty.conflictRisk + decay),
              rationale: 'Marked stale because a related graph structure was revised.'
            }
          : link.uncertainty,
        updatedAt: timestamp
      };
    }

    if (revision.type === 'revise_relation' && revision.value) {
      const revisedRelation = normalizeRelation(revision.value) || revision.value;
      return {
        ...link,
        relation: revisedRelation,
        relationType: revisedRelation,
        layer: relationLayer(revisedRelation),
        stale: false,
        revisionImpact: undefined,
        uncertainty: {
          confidence: 1,
          ambiguity: 0,
          conflictRisk: 0,
          status: 'user_confirmed',
          rationale: revision.note || 'User revised this relation.'
        },
        provenance: {
          source: 'user',
          timestamp,
          operationId: operationLog[operationLog.length - 1].id
        },
        updatedAt: timestamp
      };
    }

    return link;
  });

  return {
    ...graph,
    nodes,
    links,
    operationLog,
    meta: {
      ...(graph.meta || { versionId: `revision_${timestamp}`, updatedAt: timestamp }),
      activeNodeId: revision.targetId,
      updatedAt: timestamp,
      unresolvedQuestions: [
        ...(graph.meta?.unresolvedQuestions || []),
        `Review ${affected.nodeIds.length} structures affected by ${revision.type}.`
      ].slice(-8)
    }
  };
};

export const recommendExplorationAnchors = (
  graph: GraphData,
  limit = 5
): ExplorationAnchor[] => {
  const degree = new Map<string, number>();
  graph.links.forEach((link) => {
    const source = endpointId(link.source);
    const target = endpointId(link.target);
    degree.set(source, (degree.get(source) || 0) + 1);
    degree.set(target, (degree.get(target) || 0) + 1);
  });

  const maxDegree = Math.max(1, ...graph.nodes.map((node) => degree.get(node.id) || 0));

  return graph.nodes
    .filter((node) => node.kind !== 'evidence' && node.kind !== 'question')
    .map((node) => {
      const uncertainty = 1 - (node.uncertainty?.confidence ?? 0.55);
      const centrality = (degree.get(node.id) || 0) / maxDegree;
      const novelty = node.visitStatus === 'unseen' || !node.visitStatus ? 1 : 0.25;
      const contested = node.uncertainty?.status === 'contested' ? 0.3 : 0;
      const staleBoost = node.stale ? 0.25 : 0;
      const score = 0.3 * centrality + 0.25 * uncertainty + 0.2 * novelty + 0.15 * staleBoost + 0.1 * contested;
      const reasons = [
        centrality > 0.45 ? 'central' : '',
        uncertainty > 0.45 ? 'uncertain' : '',
        novelty > 0.5 ? 'unvisited' : '',
        staleBoost > 0 ? 'stale' : '',
        contested > 0 ? 'contested' : ''
      ].filter(Boolean);

      return { node, score, reasons };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
};
