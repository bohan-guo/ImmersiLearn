import {
  EvidenceRef,
  GraphAction,
  GraphData,
  GraphLink,
  GraphNode,
  KnowledgeStateVersion,
  StructureMetrics,
  UncertaintyRecord,
  ValidationIssue,
  VerifiedGraphDelta
} from './types';
import {
  areContradictoryRelations,
  evidenceSupportScore,
  getRelationSpec,
  normalizeRelation,
  relationCompatibility,
  relationLayer,
  wouldCreateHierarchyCycle
} from './ontology';

const GENERIC_RELATIONS = new Set(['related', 'connected', 'associated', 'link']);

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

const endpointId = (endpoint: string | GraphNode): string =>
  typeof endpoint === 'string' ? endpoint : endpoint.id;

const normalizeId = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const edgeKey = (source: string, target: string) =>
  [normalizeId(source), normalizeId(target)].sort().join('__');

const relationKey = (source: string, target: string, relation = 'related') =>
  `${edgeKey(source, target)}::${relation.trim().toLowerCase()}`;

const makeVersionId = () => `ks_${Date.now().toString(36)}`;

const defaultUncertainty = (
  confidence = 0.55,
  rationale?: string
): UncertaintyRecord => {
  const safeConfidence = clamp01(confidence);
  return {
    confidence: safeConfidence,
    ambiguity: clamp01(1 - safeConfidence),
    conflictRisk: safeConfidence < 0.45 ? 0.45 : 0.12,
    status: safeConfidence >= 0.72 ? 'supported' : safeConfidence >= 0.5 ? 'weakly_supported' : 'unverified',
    rationale
  };
};

const evidenceFromText = (items: string[] | undefined, actionId: string): EvidenceRef[] =>
  (items || [])
    .filter(Boolean)
    .slice(0, 4)
    .map((text, index) => ({
      id: `${actionId}_ev_${index + 1}`,
      text,
      supportScore: Math.min(1, Math.max(0.2, text.length / 140)),
      retrievedAt: Date.now()
    }));

const layerForKind = (kind: GraphNode['kind']): GraphNode['layer'] => {
  if (kind === 'evidence' || kind === 'uncertainty') return 'epistemic';
  if (kind === 'question' || kind === 'annotation') return 'interaction';
  return 'semantic';
};

const layerForRelation = (relation: string): GraphLink['layer'] => {
  return relationLayer(relation);
};

const normalizeAction = (action: GraphAction, index: number): GraphAction => ({
  ...action,
  id: action.id || `op_${Date.now().toString(36)}_${index}`,
  subject: {
    ...action.subject,
    id: normalizeId(action.subject?.id || action.subject?.label || `node_${index}`),
    category: action.subject?.category || 'Concept',
    label: action.subject?.label || action.subject?.id || `Node ${index + 1}`
  },
  object: action.object ? normalizeId(action.object) : undefined,
  relation: action.relation?.trim() || (action.object ? 'related' : undefined),
  confidence: typeof action.confidence === 'number' ? clamp01(action.confidence) : 0.55
});

export const emptyMetrics: StructureMetrics = {
  schemaValidity: 1,
  entityNovelty: 1,
  relationPlausibility: 1,
  graphConnectivity: 1,
  evidenceSupport: 0,
  ontologyCompatibility: 1,
  acyclicity: 1,
  redundancy: 0,
  conflictRisk: 0,
  overall: 1,
  nodeCount: 0,
  edgeCount: 0,
  isolatedNodeCount: 0
};

export const verifyGraphDelta = (
  graph: GraphData,
  actions: GraphAction[] = []
): VerifiedGraphDelta => {
  const normalizedActions = actions.map(normalizeAction);
  const issues: ValidationIssue[] = [];
  const acceptedActions: GraphAction[] = [];
  const rejectedActions: GraphAction[] = [];

  const existingNodeMap = new Map(graph.nodes.map((node) => [normalizeId(node.id), node]));
  const existingNodeIds = new Set(existingNodeMap.keys());
  const pendingNodeIds = new Set(existingNodeIds);
  const pendingNodeKinds = new Map<string, GraphNode['kind']>();
  graph.nodes.forEach((node) => pendingNodeKinds.set(normalizeId(node.id), node.kind || 'concept'));
  normalizedActions.forEach((action) => {
    pendingNodeIds.add(action.subject.id);
    pendingNodeKinds.set(action.subject.id, action.subject.kind || 'concept');
  });

  const existingRelations = new Map<string, Set<string>>();
  const existingRelationKeys = new Set<string>();
  graph.links.forEach((link) => {
    const source = endpointId(link.source);
    const target = endpointId(link.target);
    const pair = edgeKey(source, target);
    const relation = (link.relation || 'related').toLowerCase();
    existingRelationKeys.add(relationKey(source, target, relation));
    if (!existingRelations.has(pair)) existingRelations.set(pair, new Set());
    existingRelations.get(pair)?.add(relation);
  });

  const seenNewRelations = new Set<string>();
  const cycleCheckLinks: GraphLink[] = [...graph.links];
  let validSchema = 0;
  let duplicateCount = 0;
  let relationQualitySum = 0;
  let ontologyCompatibilitySum = 0;
  let relationCount = 0;
  let evidenceScoreSum = 0;
  let connectedActionCount = 0;
  let conflictRiskSum = 0;
  let acyclicRelationCount = 0;
  let acyclicRelationPassCount = 0;

  normalizedActions.forEach((action) => {
    const opId = action.id;
    const actionType = action.action;
    const hasSubject = Boolean(action.subject?.id && action.subject?.label);
    const wantsEdge = Boolean(action.object) || actionType === 'create_edge' || actionType === 'connect';
    const relation = action.relation || '';
    const objectId = action.object;
    const actionIssues: ValidationIssue[] = [];
    const evidenceScore = evidenceSupportScore(evidenceFromText(action.evidence, opId || 'op'));

    if (!hasSubject) {
      actionIssues.push({
        code: 'schema_missing_subject',
        severity: 'error',
        operationId: opId,
        message: 'Graph operation is missing a valid subject node.'
      });
    }

    if (wantsEdge && !objectId) {
      actionIssues.push({
        code: 'schema_missing_object',
        severity: 'error',
        operationId: opId,
        message: `Operation "${actionType}" needs a target node id.`
      });
    }

    if (objectId && !pendingNodeIds.has(objectId)) {
      actionIssues.push({
        code: 'dangling_edge_target',
        severity: 'error',
        operationId: opId,
        message: `Relation target "${objectId}" is not present in the current or proposed graph.`
      });
    }

    if ((actionType === 'create_node' || actionType === 'create') && existingNodeIds.has(action.subject.id)) {
      duplicateCount += 1;
      actionIssues.push({
        code: 'duplicate_node',
        severity: action.object ? 'warning' : 'error',
        operationId: opId,
        message: `Node "${action.subject.label}" already exists.`
      });
    }

    if (wantsEdge && objectId) {
      relationCount += 1;
      connectedActionCount += 1;
      const relKey = relationKey(action.subject.id, objectId, relation || 'related');
      const pairKey = edgeKey(action.subject.id, objectId);
      const relationSet = existingRelations.get(pairKey);
      const normalizedRelation = relation.toLowerCase();
      const ontologyRelation = normalizeRelation(relation);
      const relationSpec = getRelationSpec(relation);
      const isDuplicateRelation = existingRelationKeys.has(relKey) || seenNewRelations.has(relKey);
      const sourceKind = action.subject.kind || pendingNodeKinds.get(action.subject.id) || 'concept';
      const targetKind = pendingNodeKinds.get(objectId) || 'concept';
      const compatibility = relationCompatibility(relation, sourceKind, targetKind);
      ontologyCompatibilitySum += compatibility.score;

      if (isDuplicateRelation) {
        duplicateCount += 1;
        actionIssues.push({
          code: 'duplicate_relation',
          severity: 'warning',
          operationId: opId,
          message: `The relation "${relation || 'related'}" already exists for this node pair.`
        });
      }

      if (!ontologyRelation) {
        conflictRiskSum += 0.18;
        actionIssues.push({
          code: 'unknown_relation_type',
          severity: 'warning',
          operationId: opId,
          message: `Relation "${relation || 'empty'}" is not in the relation ontology.`
        });
      }

      if (!compatibility.valid) {
        conflictRiskSum += 0.18;
        actionIssues.push({
          code: 'relation_kind_mismatch',
          severity: 'warning',
          operationId: opId,
          message: compatibility.reason
        });
      }

      if (relationSpec?.requiresEvidence && evidenceScore < 0.35) {
        conflictRiskSum += 0.2;
        actionIssues.push({
          code: 'weak_evidence_support',
          severity: 'warning',
          operationId: opId,
          message: `Relation "${relation}" requires evidence, but this operation has weak or missing support.`
        });
      }

      if (action.subject.kind === 'claim' && evidenceScore < 0.35) {
        conflictRiskSum += 0.16;
        actionIssues.push({
          code: 'weak_claim_grounding',
          severity: 'warning',
          operationId: opId,
          message: `Claim node "${action.subject.label}" is weakly grounded.`
        });
      }

      if (relationSet && relationSet.size > 0 && !relationSet.has(normalizedRelation)) {
        conflictRiskSum += 0.45;
        actionIssues.push({
          code: 'relation_conflict',
          severity: 'warning',
          operationId: opId,
          message: `This edge proposes a new relation for an already connected node pair.`
        });
      }

      if (relationSet && [...relationSet].some((existingRelation) => areContradictoryRelations(relation, existingRelation))) {
        conflictRiskSum += 0.6;
        actionIssues.push({
          code: 'relation_contradiction',
          severity: 'warning',
          operationId: opId,
          message: `Relation "${relation}" contradicts an existing relation for this node pair.`
        });
      }

      const createsCycle = wouldCreateHierarchyCycle(cycleCheckLinks, action.subject.id, objectId, relation);
      if (relationSpec?.hierarchical) {
        acyclicRelationCount += 1;
        if (!createsCycle) acyclicRelationPassCount += 1;
      }
      if (createsCycle) {
        conflictRiskSum += 0.85;
        actionIssues.push({
          code: 'hierarchy_cycle',
          severity: 'error',
          operationId: opId,
          message: `Hierarchical relation "${relation}" would create a cycle.`
        });
      }

      if (GENERIC_RELATIONS.has(normalizedRelation)) {
        actionIssues.push({
          code: 'generic_relation',
          severity: 'warning',
          operationId: opId,
          message: `Relation "${relation}" is too generic for a structure-aware graph.`
        });
      }

      const relationQuality =
        relation.length >= 3 && !GENERIC_RELATIONS.has(normalizedRelation) && ontologyRelation
          ? 1
          : relation.length >= 3
            ? 0.55
            : 0.2;
      relationQualitySum += relationQuality;
      evidenceScoreSum += evidenceScore;
      seenNewRelations.add(relKey);
    }

    if (!wantsEdge) {
      actionIssues.push({
        code: 'orphan_proposal',
        severity: 'info',
        operationId: opId,
        message: `Node "${action.subject.label}" is proposed without a relation; it may become an isolated concept.`
      });
    }

    if (!wantsEdge && action.subject.kind === 'claim' && evidenceScore < 0.35) {
      conflictRiskSum += 0.1;
      actionIssues.push({
        code: 'weak_claim_grounding',
        severity: 'warning',
        operationId: opId,
        message: `Claim node "${action.subject.label}" has weak model-proposed evidence.`
      });
    }

    actionIssues.forEach((issue) => issues.push(issue));
    const hasFatalIssue = actionIssues.some((issue) => issue.severity === 'error');

    if (!hasFatalIssue) {
      acceptedActions.push(action);
      validSchema += 1;
      if (wantsEdge && objectId) {
        cycleCheckLinks.push({
          id: `${action.subject.id}__${objectId}__${relation || 'related'}`,
          source: action.subject.id,
          target: objectId,
          relation: normalizeRelation(relation) || relation || 'related',
          relationType: normalizeRelation(relation) || relation || 'related'
        });
      }
    } else {
      rejectedActions.push(action);
    }
  });

  const actionCount = normalizedActions.length || 1;
  const schemaValidity = validSchema / actionCount;
  const entityNovelty = clamp01(1 - duplicateCount / actionCount);
  const relationPlausibility = relationCount > 0 ? relationQualitySum / relationCount : 1;
  const ontologyCompatibility = relationCount > 0 ? ontologyCompatibilitySum / relationCount : 1;
  const graphConnectivity = normalizedActions.length > 0 ? connectedActionCount / normalizedActions.length : 1;
  const evidenceSupport = relationCount > 0 ? evidenceScoreSum / relationCount : 0;
  const acyclicity = acyclicRelationCount > 0 ? acyclicRelationPassCount / acyclicRelationCount : 1;
  const redundancy = clamp01(duplicateCount / actionCount);
  const conflictRisk = clamp01(conflictRiskSum / actionCount);

  const overall = clamp01(
    0.2 * schemaValidity +
      0.14 * entityNovelty +
      0.15 * relationPlausibility +
      0.13 * ontologyCompatibility +
      0.12 * graphConnectivity +
      0.12 * evidenceSupport +
      0.08 * acyclicity +
      0.06 * (1 - conflictRisk)
  );

  const metrics: StructureMetrics = {
    schemaValidity,
    entityNovelty,
    relationPlausibility,
    graphConnectivity,
    evidenceSupport,
    ontologyCompatibility,
    acyclicity,
    redundancy,
    conflictRisk,
    overall,
    nodeCount: graph.nodes.length,
    edgeCount: graph.links.length,
    isolatedNodeCount: countIsolatedNodes(graph)
  };

  return { acceptedActions, rejectedActions, issues, metrics };
};

export const applyGraphDelta = (
  graph: GraphData,
  verifiedDelta: VerifiedGraphDelta,
  query: string,
  model = 'gemini-2.5-flash'
): GraphData => {
  const versionId = makeVersionId();
  const timestamp = Date.now();
  const nodes = graph.nodes.map((node) => ({ ...node }));
  const links = graph.links.map((link) => ({ ...link }));
  const operationLog = [...(graph.operationLog || [])];
  const nodeIndex = new Map(nodes.map((node, index) => [normalizeId(node.id), index]));
  const linkKeys = new Set(
    links.map((link) => relationKey(endpointId(link.source), endpointId(link.target), link.relation))
  );
  const queryNodeId = `q_${normalizeId(query).slice(0, 42)}_${timestamp.toString(36)}`;

  const appendLink = (
    source: string,
    target: string,
    relation: string,
    action: GraphAction | null,
    layer: GraphLink['layer']
  ) => {
    const actionId = action?.id || `op_${timestamp}`;
    const key = relationKey(source, target, relation);
    if (linkKeys.has(key)) return;

    const uncertainty = defaultUncertainty(action?.confidence ?? 0.75, action?.rationale);
    const link: GraphLink = {
      id: `${source}__${target}__${normalizeId(relation)}`,
      source,
      target,
      relation,
      relationType: action?.relationType || relation,
      layer,
      weight: action?.confidence ?? 0.75,
      evidence: evidenceFromText(action?.evidence, actionId),
      uncertainty,
      provenance: {
        source: action ? 'llm' : 'system',
        timestamp,
        model,
        promptId: actionId,
        query,
        operationId: actionId
      },
      versionId,
      createdAt: timestamp,
      updatedAt: timestamp
    };
    links.push(link);
    linkKeys.add(key);
  };

  if (query.trim()) {
    const queryNode: GraphNode = {
      id: queryNodeId,
      label: query.length > 44 ? `${query.slice(0, 44)}...` : query,
      category: 'Question',
      kind: 'question',
      layer: 'interaction',
      desc: query,
      val: 22,
      visitStatus: 'visited',
      uncertainty: {
        confidence: 1,
        ambiguity: 0,
        conflictRisk: 0,
        status: 'user_confirmed',
        rationale: 'User-authored query anchoring this exploration turn.'
      },
      provenance: {
        source: 'user',
        timestamp,
        query
      },
      versionId,
      createdAt: timestamp,
      updatedAt: timestamp
    };
    nodes.push(queryNode);
    nodeIndex.set(queryNodeId, nodes.length - 1);
  }

  const upsertNode = (action: GraphAction): GraphNode => {
    const actionId = action.id || `op_${timestamp}`;
    const existingIndex = nodeIndex.get(action.subject.id);
    const uncertainty = defaultUncertainty(action.confidence, action.rationale);
    const baseNode: GraphNode = {
      id: action.subject.id,
      label: action.subject.label,
      category: action.subject.category || 'Concept',
      kind: action.subject.kind || 'concept',
      layer: layerForKind(action.subject.kind || 'concept'),
      desc: action.subject.desc,
      val: action.subject.kind === 'cluster' ? 36 : 30,
      visitStatus: 'unseen',
      evidence: evidenceFromText(action.evidence, actionId),
      uncertainty,
      provenance: {
        source: 'llm',
        timestamp,
        model,
        promptId: actionId,
        query,
        operationId: actionId
      },
      versionId,
      createdAt: timestamp,
      updatedAt: timestamp
    };

    if (existingIndex === undefined) {
      nodes.push(baseNode);
      nodeIndex.set(baseNode.id, nodes.length - 1);
      return baseNode;
    }

    const existingNode = nodes[existingIndex];
    const mergedNode: GraphNode = {
      ...existingNode,
      label: action.subject.label || existingNode.label,
      category: action.subject.category || existingNode.category,
      kind: action.subject.kind || existingNode.kind,
      layer: layerForKind(action.subject.kind || existingNode.kind || 'concept'),
      desc: action.subject.desc || existingNode.desc,
      visitStatus: existingNode.visitStatus || 'unseen',
      evidence: [...(existingNode.evidence || []), ...evidenceFromText(action.evidence, actionId)],
      uncertainty,
      provenance: {
        source: 'llm',
        timestamp,
        model,
        promptId: actionId,
        query,
        operationId: actionId
      },
      versionId,
      updatedAt: timestamp
    };
    nodes[existingIndex] = mergedNode;
    return mergedNode;
  };

  verifiedDelta.acceptedActions.forEach((action) => {
    const actionId = action.id || `op_${timestamp}`;
    const type = action.action;
    const node = upsertNode(action);

    if (query.trim()) {
      appendLink(queryNodeId, node.id, 'asked_about', null, 'interaction');
    }

    evidenceFromText(action.evidence, actionId).forEach((item, index) => {
      const evidenceNodeId = `${node.id}_ev_${actionId}_${index + 1}`;
      if (!nodeIndex.has(evidenceNodeId)) {
        const evidenceNode: GraphNode = {
          id: evidenceNodeId,
          label: `Evidence ${index + 1}`,
          category: 'Evidence',
          kind: 'evidence',
          layer: 'epistemic',
          desc: item.text,
          val: 16,
          visitStatus: 'unseen',
          uncertainty: {
            confidence: action.confidence ?? 0.55,
            ambiguity: clamp01(1 - (action.confidence ?? 0.55)),
            conflictRisk: action.confidence && action.confidence < 0.45 ? 0.4 : 0.1,
            status: action.confidence && action.confidence >= 0.72 ? 'supported' : 'weakly_supported',
            rationale: 'Evidence node generated from the model-provided grounding snippet.'
          },
          provenance: {
            source: 'llm',
            timestamp,
            model,
            promptId: actionId,
            query,
            operationId: actionId
          },
          versionId,
          createdAt: timestamp,
          updatedAt: timestamp
        };
        nodes.push(evidenceNode);
        nodeIndex.set(evidenceNodeId, nodes.length - 1);
      }
      appendLink(evidenceNodeId, node.id, 'supports', action, 'epistemic');
    });

    if (type === 'annotate') {
      const targetIndex = nodeIndex.get(node.id);
      if (targetIndex !== undefined && action.rationale) {
        const target = nodes[targetIndex];
        target.annotations = [
          ...(target.annotations || []),
          {
            id: `${actionId}_annotation`,
            targetId: node.id,
            text: action.rationale,
            createdAt: timestamp
          }
        ];
      }
      return;
    }

    if (!action.object) return;

    const targetId = action.object;
    if (!nodeIndex.has(targetId)) return;

    const relation = action.relation || 'related';
    appendLink(node.id, targetId, relation, action, layerForRelation(relation));
  });

  operationLog.push({
    id: `log_${versionId}`,
    actor: 'ai',
    operation: 'apply_verified_graph_delta',
    timestamp,
    query,
    summary: `${verifiedDelta.acceptedActions.length} accepted operations, ${verifiedDelta.rejectedActions.length} rejected operations.`
  });

  return {
    nodes,
    links,
    operationLog,
    meta: {
      versionId,
      updatedAt: timestamp,
      lastQuery: query,
      activeNodeId: verifiedDelta.acceptedActions[0]?.subject.id || queryNodeId,
      unresolvedQuestions: []
    }
  };
};

export const countIsolatedNodes = (graph: GraphData): number => {
  const connected = new Set<string>();
  graph.links.forEach((link) => {
    connected.add(endpointId(link.source));
    connected.add(endpointId(link.target));
  });
  return graph.nodes.filter((node) => !connected.has(node.id)).length;
};

export const computeGraphMetrics = (
  graph: GraphData,
  base: StructureMetrics = emptyMetrics
): StructureMetrics => {
  const confidenceValues = [
    ...graph.nodes.map((node) => node.uncertainty?.confidence).filter((value): value is number => typeof value === 'number'),
    ...graph.links.map((link) => link.uncertainty?.confidence).filter((value): value is number => typeof value === 'number')
  ];
  const avgConfidence =
    confidenceValues.length > 0
      ? confidenceValues.reduce((sum, value) => sum + value, 0) / confidenceValues.length
      : base.overall;

  return {
    ...base,
    nodeCount: graph.nodes.length,
    edgeCount: graph.links.length,
    isolatedNodeCount: countIsolatedNodes(graph),
    overall: clamp01((base.overall + avgConfidence) / 2)
  };
};

export const createKnowledgeVersion = (
  query: string,
  graph: GraphData,
  metrics: StructureMetrics,
  issues: ValidationIssue[],
  summary?: string
): KnowledgeStateVersion => ({
  id: graph.meta?.versionId || makeVersionId(),
  query,
  graph,
  metrics: computeGraphMetrics(graph, metrics),
  issues,
  summary,
  activeNodeId: graph.meta?.activeNodeId,
  unresolvedQuestions: graph.meta?.unresolvedQuestions || [],
  createdAt: graph.meta?.updatedAt || Date.now()
});

export const retrieveRelevantVersions = (
  query: string,
  currentGraph: GraphData,
  versions: KnowledgeStateVersion[],
  limit = 5
): KnowledgeStateVersion[] => {
  const queryTokens = new Set(normalizeId(query).split('_').filter(Boolean));
  const currentNodes = new Set(currentGraph.nodes.map((node) => node.id));

  const score = (version: KnowledgeStateVersion) => {
    const versionTokens = new Set(normalizeId(version.query).split('_').filter(Boolean));
    const textOverlap = [...queryTokens].filter((token) => versionTokens.has(token)).length;
    const versionNodes = new Set(version.graph.nodes.map((node) => node.id));
    const graphOverlap = [...currentNodes].filter((nodeId) => versionNodes.has(nodeId)).length;
    const recency = 1 / Math.max(1, (Date.now() - version.createdAt) / 60000);
    return textOverlap * 2 + graphOverlap * 0.5 + recency;
  };

  return [...versions]
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit);
};
