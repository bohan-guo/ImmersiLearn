// Structure-aware knowledge state model used by ImmersiLearn.

export type ProvenanceSource = 'llm' | 'user' | 'retrieval' | 'system';

export type VerificationStatus =
  | 'unverified'
  | 'weakly_supported'
  | 'supported'
  | 'contested'
  | 'user_confirmed';

export type KnowledgeNodeKind =
  | 'system'
  | 'concept'
  | 'claim'
  | 'evidence'
  | 'question'
  | 'annotation'
  | 'uncertainty'
  | 'cluster';

export type KnowledgeGraphLayer = 'semantic' | 'epistemic' | 'interaction';

export type VisitStatus = 'unseen' | 'visited' | 'pinned' | 'revised';

export interface EvidenceRef {
  id: string;
  text: string;
  source?: string;
  url?: string;
  supportScore?: number;
  retrievedAt?: number;
  spanStart?: number;
  spanEnd?: number;
  alignment?: {
    tokenOverlap: number;
    relationCue: number;
    lengthSignal: number;
    matchedTokens: string[];
    matchedCues: string[];
  };
}

export interface ProvenanceRecord {
  source: ProvenanceSource;
  timestamp: number;
  model?: string;
  promptId?: string;
  query?: string;
  operationId?: string;
}

export interface UncertaintyRecord {
  confidence: number;
  ambiguity: number;
  conflictRisk: number;
  status: VerificationStatus;
  rationale?: string;
}

export interface UserAnnotation {
  id: string;
  text: string;
  createdAt: number;
  targetId: string;
}

export interface RevisionImpact {
  sourceOperationId: string;
  affectedAt: number;
  distance: number;
  rationale: string;
}

export interface GraphNode {
  id: string;
  label: string;
  category: string;
  kind?: KnowledgeNodeKind;
  layer?: KnowledgeGraphLayer;
  desc?: string;
  val?: number;
  color?: string;
  x?: number;
  y?: number;
  z?: number;
  fx?: number;
  fy?: number;
  fz?: number;
  spatial?: {
    x?: number;
    y?: number;
    z?: number;
    scale?: number;
    visible?: boolean;
    clusterId?: string;
    lastViewedAt?: number;
  };
  visitStatus?: VisitStatus;
  evidence?: EvidenceRef[];
  provenance?: ProvenanceRecord;
  uncertainty?: UncertaintyRecord;
  annotations?: UserAnnotation[];
  stale?: boolean;
  revisionImpact?: RevisionImpact;
  versionId?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface GraphLink {
  id?: string;
  source: string | GraphNode;
  target: string | GraphNode;
  relation: string;
  relationType?: string;
  layer?: KnowledgeGraphLayer;
  weight?: number;
  evidence?: EvidenceRef[];
  provenance?: ProvenanceRecord;
  uncertainty?: UncertaintyRecord;
  annotations?: UserAnnotation[];
  stale?: boolean;
  revisionImpact?: RevisionImpact;
  versionId?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
  operationLog?: OperationLogEntry[];
  meta?: {
    versionId: string;
    updatedAt: number;
    lastQuery?: string;
    activeNodeId?: string;
    unresolvedQuestions?: string[];
  };
}

export interface OperationLogEntry {
  id: string;
  actor: 'ai' | 'user' | 'system';
  operation: string;
  targetId?: string;
  timestamp: number;
  query?: string;
  summary?: string;
}

export interface Message {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: number;
}

export type GraphOperationType =
  | 'create_node'
  | 'create_edge'
  | 'update_node'
  | 'revise_edge'
  | 'merge_nodes'
  | 'split_node'
  | 'annotate'
  | 'reject'
  // Legacy operations are accepted so older model responses remain usable.
  | 'create'
  | 'connect'
  | 'update';

export interface GraphActionSubject {
  id: string;
  label: string;
  category: string;
  kind?: KnowledgeNodeKind;
  desc?: string;
}

export interface GraphAction {
  id?: string;
  action: GraphOperationType;
  subject: GraphActionSubject;
  object?: string;
  relation?: string;
  relationType?: string;
  confidence?: number;
  evidence?: string[];
  rationale?: string;
}

export interface AgentResponse {
  markdown_reply: string;
  graph_actions: GraphAction[];
  structural_summary?: string;
  suggested_questions?: string[];
  warnings?: string[];
}

export type ValidationSeverity = 'info' | 'warning' | 'error';

export interface ValidationIssue {
  code: string;
  severity: ValidationSeverity;
  message: string;
  operationId?: string;
}

export interface StructureMetrics {
  schemaValidity: number;
  entityNovelty: number;
  relationPlausibility: number;
  graphConnectivity: number;
  evidenceSupport: number;
  ontologyCompatibility: number;
  acyclicity: number;
  redundancy: number;
  conflictRisk: number;
  overall: number;
  nodeCount: number;
  edgeCount: number;
  isolatedNodeCount: number;
}

export interface VerifiedGraphDelta {
  acceptedActions: GraphAction[];
  rejectedActions: GraphAction[];
  issues: ValidationIssue[];
  metrics: StructureMetrics;
}

export interface KnowledgeStateVersion {
  id: string;
  query: string;
  graph: GraphData;
  metrics: StructureMetrics;
  issues: ValidationIssue[];
  createdAt: number;
  summary?: string;
  activeNodeId?: string;
  unresolvedQuestions?: string[];
}

export interface HandGesture {
  isPinching: boolean;
  gestureMode: 'pointing' | 'zoom' | 'idle';
  pinchDistance: number;
  pointer: {
    x: number;
    y: number;
  };
}
