import { GraphData, KnowledgeStateVersion } from './types';

const endpointId = (endpoint: string | { id: string }) =>
  typeof endpoint === 'string' ? endpoint : endpoint.id;

export interface EvaluationSummary {
  nodeCount: number;
  edgeCount: number;
  operationCount: number;
  semanticNodeCount: number;
  epistemicNodeCount: number;
  interactionNodeCount: number;
  staleNodeCount: number;
  staleEdgeCount: number;
  userRevisionCount: number;
  nodeRevisionCount: number;
  relationRevisionCount: number;
  aiOperationCount: number;
  confirmedNodeCount: number;
  contestedNodeCount: number;
  averageConfidence: number;
  averageRevisionImpactDistance: number;
  evidenceBearingNodeCount: number;
  evidenceBearingEdgeCount: number;
  unresolvedQuestionCount: number;
  versionCount: number;
}

const average = (values: number[]) =>
  values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

export const summarizeForEvaluation = (
  graph: GraphData,
  versions: KnowledgeStateVersion[] = []
): EvaluationSummary => {
  const confidenceValues = [
    ...graph.nodes.map((node) => node.uncertainty?.confidence).filter((value): value is number => typeof value === 'number'),
    ...graph.links.map((link) => link.uncertainty?.confidence).filter((value): value is number => typeof value === 'number')
  ];
  const operationLog = graph.operationLog || [];
  const revisionDistances = [
    ...graph.nodes.map((node) => node.revisionImpact?.distance).filter((value): value is number => typeof value === 'number'),
    ...graph.links.map((link) => link.revisionImpact?.distance).filter((value): value is number => typeof value === 'number')
  ];

  return {
    nodeCount: graph.nodes.length,
    edgeCount: graph.links.length,
    operationCount: operationLog.length,
    semanticNodeCount: graph.nodes.filter((node) => node.layer === 'semantic').length,
    epistemicNodeCount: graph.nodes.filter((node) => node.layer === 'epistemic').length,
    interactionNodeCount: graph.nodes.filter((node) => node.layer === 'interaction').length,
    staleNodeCount: graph.nodes.filter((node) => node.stale).length,
    staleEdgeCount: graph.links.filter((link) => link.stale).length,
    userRevisionCount: operationLog.filter((item) => item.actor === 'user' && item.operation !== 'visit_node').length,
    nodeRevisionCount: operationLog.filter((item) => item.actor === 'user' && item.operation.endsWith('_node')).length,
    relationRevisionCount: operationLog.filter((item) => item.actor === 'user' && item.operation === 'revise_relation').length,
    aiOperationCount: operationLog.filter((item) => item.actor === 'ai').length,
    confirmedNodeCount: graph.nodes.filter((node) => node.uncertainty?.status === 'user_confirmed').length,
    contestedNodeCount: graph.nodes.filter((node) => node.uncertainty?.status === 'contested').length,
    averageConfidence: average(confidenceValues),
    averageRevisionImpactDistance: average(revisionDistances),
    evidenceBearingNodeCount: graph.nodes.filter((node) => (node.evidence || []).length > 0).length,
    evidenceBearingEdgeCount: graph.links.filter((link) => (link.evidence || []).length > 0).length,
    unresolvedQuestionCount: graph.meta?.unresolvedQuestions?.length || 0,
    versionCount: versions.length
  };
};

export const exportGraphForEvaluation = (
  graph: GraphData,
  versions: KnowledgeStateVersion[] = []
) => ({
  summary: summarizeForEvaluation(graph, versions),
  nodes: graph.nodes.map((node) => ({
    id: node.id,
    label: node.label,
    kind: node.kind,
    layer: node.layer,
    confidence: node.uncertainty?.confidence ?? null,
    status: node.uncertainty?.status ?? null,
    stale: Boolean(node.stale),
    evidenceCount: node.evidence?.length || 0,
    meanEvidenceSupport:
      node.evidence && node.evidence.length > 0
        ? average(node.evidence.map((item) => item.supportScore || 0))
        : null,
    annotationCount: node.annotations?.length || 0,
    visitStatus: node.visitStatus || 'unseen',
    revisionImpactDistance: node.revisionImpact?.distance ?? null
  })),
  edges: graph.links.map((link) => ({
    id: link.id || `${endpointId(link.source)}__${endpointId(link.target)}__${link.relation}`,
    source: endpointId(link.source),
    target: endpointId(link.target),
    relation: link.relation,
    relationType: link.relationType,
    layer: link.layer,
    confidence: link.uncertainty?.confidence ?? null,
    status: link.uncertainty?.status ?? null,
    stale: Boolean(link.stale),
    evidenceCount: link.evidence?.length || 0,
    meanEvidenceSupport:
      link.evidence && link.evidence.length > 0
        ? average(link.evidence.map((item) => item.supportScore || 0))
        : null,
    revisionImpactDistance: link.revisionImpact?.distance ?? null
  })),
  operationLog: graph.operationLog || [],
  versions: versions.map((version) => ({
    id: version.id,
    query: version.query,
    createdAt: version.createdAt,
    nodeCount: version.graph.nodes.length,
    edgeCount: version.graph.links.length,
    scvOverall: version.metrics.overall,
    issueCount: version.issues.length
  }))
});

export const exportEvaluationCsv = (
  graph: GraphData,
  versions: KnowledgeStateVersion[] = []
) => {
  const summary = summarizeForEvaluation(graph, versions);
  const headers = Object.keys(summary) as Array<keyof EvaluationSummary>;
  const values = headers.map((key) => String(summary[key]));
  return `${headers.join(',')}\n${values.join(',')}`;
};
