import { GraphLink, GraphNode, KnowledgeGraphLayer, KnowledgeNodeKind } from './types';

export type RelationId =
  | 'supports'
  | 'contradicts'
  | 'causes'
  | 'correlates_with'
  | 'contrasts_with'
  | 'part_of'
  | 'is_a'
  | 'depends_on'
  | 'prerequisite_of'
  | 'evaluates'
  | 'improves'
  | 'mitigates'
  | 'exemplifies'
  | 'asked_about'
  | 'annotates'
  | 'revised_by'
  | 'generated_from';

interface RelationSpec {
  id: RelationId;
  layer: KnowledgeGraphLayer;
  allowedSourceKinds: KnowledgeNodeKind[];
  allowedTargetKinds: KnowledgeNodeKind[];
  requiresEvidence: boolean;
  hierarchical?: boolean;
  contradicts?: RelationId[];
  aliases?: string[];
}

const semanticKinds: KnowledgeNodeKind[] = ['system', 'concept', 'claim', 'cluster'];
const epistemicKinds: KnowledgeNodeKind[] = ['claim', 'evidence', 'uncertainty', 'concept'];
const interactionKinds: KnowledgeNodeKind[] = ['question', 'annotation', 'concept', 'claim', 'cluster'];

export const RELATION_ONTOLOGY: Record<RelationId, RelationSpec> = {
  supports: {
    id: 'supports',
    layer: 'epistemic',
    allowedSourceKinds: ['evidence', 'claim', 'concept'],
    allowedTargetKinds: ['claim', 'concept', 'cluster'],
    requiresEvidence: true,
    contradicts: ['contradicts']
  },
  contradicts: {
    id: 'contradicts',
    layer: 'epistemic',
    allowedSourceKinds: ['claim', 'evidence', 'concept'],
    allowedTargetKinds: ['claim', 'concept'],
    requiresEvidence: true,
    contradicts: ['supports', 'exemplifies']
  },
  causes: {
    id: 'causes',
    layer: 'semantic',
    allowedSourceKinds: ['claim', 'concept'],
    allowedTargetKinds: ['claim', 'concept'],
    requiresEvidence: true,
    contradicts: ['correlates_with']
  },
  correlates_with: {
    id: 'correlates_with',
    layer: 'semantic',
    allowedSourceKinds: ['claim', 'concept'],
    allowedTargetKinds: ['claim', 'concept'],
    requiresEvidence: true,
    contradicts: ['causes'],
    aliases: ['correlates', 'correlation', 'associated_with']
  },
  contrasts_with: {
    id: 'contrasts_with',
    layer: 'semantic',
    allowedSourceKinds: semanticKinds,
    allowedTargetKinds: semanticKinds,
    requiresEvidence: false,
    aliases: ['opposes', 'contrast', 'different_from']
  },
  part_of: {
    id: 'part_of',
    layer: 'semantic',
    allowedSourceKinds: semanticKinds,
    allowedTargetKinds: ['concept', 'cluster', 'system'],
    requiresEvidence: false,
    hierarchical: true,
    aliases: ['contains', 'component_of']
  },
  is_a: {
    id: 'is_a',
    layer: 'semantic',
    allowedSourceKinds: ['concept', 'claim', 'cluster'],
    allowedTargetKinds: ['concept', 'cluster'],
    requiresEvidence: false,
    hierarchical: true,
    aliases: ['type_of', 'subtype_of']
  },
  depends_on: {
    id: 'depends_on',
    layer: 'semantic',
    allowedSourceKinds: semanticKinds,
    allowedTargetKinds: semanticKinds,
    requiresEvidence: false,
    aliases: ['requires']
  },
  prerequisite_of: {
    id: 'prerequisite_of',
    layer: 'semantic',
    allowedSourceKinds: ['concept', 'claim'],
    allowedTargetKinds: ['concept', 'claim'],
    requiresEvidence: false,
    hierarchical: true,
    aliases: ['precedes']
  },
  evaluates: {
    id: 'evaluates',
    layer: 'semantic',
    allowedSourceKinds: ['claim', 'concept'],
    allowedTargetKinds: ['claim', 'concept'],
    requiresEvidence: true
  },
  improves: {
    id: 'improves',
    layer: 'semantic',
    allowedSourceKinds: ['claim', 'concept'],
    allowedTargetKinds: ['claim', 'concept'],
    requiresEvidence: true
  },
  mitigates: {
    id: 'mitigates',
    layer: 'semantic',
    allowedSourceKinds: ['claim', 'concept'],
    allowedTargetKinds: ['claim', 'concept'],
    requiresEvidence: true
  },
  exemplifies: {
    id: 'exemplifies',
    layer: 'semantic',
    allowedSourceKinds: ['concept', 'claim', 'evidence'],
    allowedTargetKinds: ['concept', 'claim'],
    requiresEvidence: false
  },
  asked_about: {
    id: 'asked_about',
    layer: 'interaction',
    allowedSourceKinds: ['question'],
    allowedTargetKinds: interactionKinds,
    requiresEvidence: false
  },
  annotates: {
    id: 'annotates',
    layer: 'interaction',
    allowedSourceKinds: ['annotation'],
    allowedTargetKinds: interactionKinds,
    requiresEvidence: false
  },
  revised_by: {
    id: 'revised_by',
    layer: 'interaction',
    allowedSourceKinds: interactionKinds,
    allowedTargetKinds: ['annotation', 'question'],
    requiresEvidence: false
  },
  generated_from: {
    id: 'generated_from',
    layer: 'epistemic',
    allowedSourceKinds: epistemicKinds,
    allowedTargetKinds: epistemicKinds,
    requiresEvidence: false
  }
};

const aliasToRelation = new Map<string, RelationId>();
Object.values(RELATION_ONTOLOGY).forEach((spec) => {
  aliasToRelation.set(spec.id, spec.id);
  spec.aliases?.forEach((alias) => aliasToRelation.set(alias, spec.id));
});

export const normalizeRelation = (relation?: string): RelationId | null => {
  if (!relation) return null;
  const normalized = relation.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return aliasToRelation.get(normalized) || null;
};

export const getRelationSpec = (relation?: string): RelationSpec | null => {
  const id = normalizeRelation(relation);
  return id ? RELATION_ONTOLOGY[id] : null;
};

export const relationLayer = (relation?: string): KnowledgeGraphLayer => {
  return getRelationSpec(relation)?.layer || 'semantic';
};

export const isHierarchicalRelation = (relation?: string) =>
  Boolean(getRelationSpec(relation)?.hierarchical);

export const evidenceSupportScore = (evidence?: Array<{ text: string; supportScore?: number }>) => {
  if (!evidence || evidence.length === 0) return 0;
  const scored = evidence.map((item) => item.supportScore ?? Math.min(1, item.text.length / 140));
  return scored.reduce((sum, value) => sum + value, 0) / scored.length;
};

export const relationCompatibility = (
  relation: string | undefined,
  sourceKind: KnowledgeNodeKind = 'concept',
  targetKind: KnowledgeNodeKind = 'concept'
) => {
  const spec = getRelationSpec(relation);
  if (!spec) {
    return {
      valid: false,
      score: 0,
      reason: `Unknown relation type "${relation || 'empty'}".`
    };
  }

  const validSource = spec.allowedSourceKinds.includes(sourceKind);
  const validTarget = spec.allowedTargetKinds.includes(targetKind);
  const valid = validSource && validTarget;
  return {
    valid,
    score: valid ? 1 : validSource || validTarget ? 0.45 : 0,
    reason: valid
      ? 'Relation kind compatibility satisfied.'
      : `Relation "${spec.id}" is weakly compatible with ${sourceKind} -> ${targetKind}.`
  };
};

export const areContradictoryRelations = (a?: string, b?: string) => {
  const relA = normalizeRelation(a);
  const relB = normalizeRelation(b);
  if (!relA || !relB) return false;
  return Boolean(RELATION_ONTOLOGY[relA].contradicts?.includes(relB));
};

const endpointId = (endpoint: string | GraphNode) => (typeof endpoint === 'string' ? endpoint : endpoint.id);

export const wouldCreateHierarchyCycle = (
  links: GraphLink[],
  source: string,
  target: string,
  relation: string
) => {
  if (!isHierarchicalRelation(relation)) return false;
  const adjacency = new Map<string, string[]>();

  links.forEach((link) => {
    if (!isHierarchicalRelation(link.relationType || link.relation)) return;
    const linkSource = endpointId(link.source);
    const linkTarget = endpointId(link.target);
    if (!adjacency.has(linkSource)) adjacency.set(linkSource, []);
    adjacency.get(linkSource)?.push(linkTarget);
  });

  if (!adjacency.has(source)) adjacency.set(source, []);
  adjacency.get(source)?.push(target);

  const visiting = new Set<string>();
  const visited = new Set<string>();

  const dfs = (nodeId: string): boolean => {
    if (visiting.has(nodeId)) return true;
    if (visited.has(nodeId)) return false;
    visiting.add(nodeId);
    for (const next of adjacency.get(nodeId) || []) {
      if (dfs(next)) return true;
    }
    visiting.delete(nodeId);
    visited.add(nodeId);
    return false;
  };

  return dfs(source);
};
