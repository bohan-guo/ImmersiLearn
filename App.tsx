import React, { useCallback, useMemo, useState } from 'react';
import Scene from './components/Scene';
import ChatInterface from './components/ChatInterface';
import Tutorial from './components/Tutorial';
import StructurePanel from './components/StructurePanel';
import { generateGraphUpdate } from './services/geminiService';
import {
  applyGraphDelta,
  computeGraphMetrics,
  createKnowledgeVersion,
  emptyMetrics,
  verifyGraphDelta
} from './services/structureEngine';
import { applyUserRevision, recommendExplorationAnchors } from './services/revisionEngine';
import type { UserRevision } from './services/revisionEngine';
import {
  GraphData,
  GraphNode,
  KnowledgeStateVersion,
  Message,
  StructureMetrics,
  ValidationIssue
} from './services/types';

const initialTimestamp = Date.now();

const INITIAL_GRAPH: GraphData = {
  nodes: [
    {
      id: 'immersilearn',
      label: 'ImmersiLearn',
      category: 'Root System',
      kind: 'system',
      layer: 'semantic',
      val: 40,
      desc: 'Persistent structure-aware knowledge exploration state.',
      visitStatus: 'pinned',
      uncertainty: {
        confidence: 1,
        ambiguity: 0,
        conflictRisk: 0,
        status: 'supported',
        rationale: 'System root node.'
      },
      provenance: {
        source: 'system',
        timestamp: initialTimestamp
      },
      createdAt: initialTimestamp,
      updatedAt: initialTimestamp,
      versionId: 'initial'
    }
  ],
  links: [],
  operationLog: [
    {
      id: 'log_initial',
      actor: 'system',
      operation: 'initialize_structure_aware_graph',
      timestamp: initialTimestamp,
      summary: 'Created the root Structure-Aware Knowledge Exploration Graph.'
    }
  ],
  meta: {
    versionId: 'initial',
    updatedAt: initialTimestamp,
    activeNodeId: 'immersilearn',
    unresolvedQuestions: []
  }
};

const INITIAL_MESSAGE: Message = {
  id: 'init-1',
  role: 'model',
  content:
    'Welcome. I will treat each request as a proposed graph-state update: typed nodes, grounded relations, uncertainty, provenance, and re-entry state.',
  timestamp: initialTimestamp
};

const INITIAL_METRICS: StructureMetrics = computeGraphMetrics(INITIAL_GRAPH, {
  ...emptyMetrics,
  nodeCount: 1,
  edgeCount: 0,
  isolatedNodeCount: 1
});

const App: React.FC = () => {
  const [graphData, setGraphData] = useState<GraphData>(INITIAL_GRAPH);
  const [versions, setVersions] = useState<KnowledgeStateVersion[]>([]);
  const [messages, setMessages] = useState<Message[]>([INITIAL_MESSAGE]);
  const [isLoading, setIsLoading] = useState(false);
  const [hoveredNode, setHoveredNode] = useState<GraphNode | null>(null);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(INITIAL_GRAPH.nodes[0]);
  const [showTutorial, setShowTutorial] = useState(false);
  const [metrics, setMetrics] = useState<StructureMetrics>(INITIAL_METRICS);
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([]);
  const [suggestedQuestions, setSuggestedQuestions] = useState<string[]>([]);

  const activeNode = useMemo(() => {
    if (hoveredNode) return hoveredNode;
    if (selectedNode) return selectedNode;
    return graphData.nodes.find((node) => node.id === graphData.meta?.activeNodeId) || null;
  }, [graphData.nodes, graphData.meta?.activeNodeId, hoveredNode, selectedNode]);

  const explorationAnchors = useMemo(() => recommendExplorationAnchors(graphData, 5), [graphData]);

  const markNodeVisited = useCallback((node: GraphNode) => {
    const timestamp = Date.now();
    setGraphData((current) => ({
      ...current,
      nodes: current.nodes.map((item) =>
        item.id === node.id
          ? {
              ...item,
              visitStatus: item.visitStatus === 'pinned' ? 'pinned' : 'visited',
              spatial: {
                ...item.spatial,
                x: item.x,
                y: item.y,
                z: item.z,
                lastViewedAt: timestamp
              },
              updatedAt: timestamp
            }
          : item
      ),
      operationLog: [
        ...(current.operationLog || []),
        {
          id: `log_visit_${node.id}_${timestamp}`,
          actor: 'user',
          operation: 'visit_node',
          targetId: node.id,
          timestamp,
          summary: `Visited ${node.label}.`
        }
      ],
      meta: {
        ...(current.meta || { versionId: 'adhoc', updatedAt: timestamp }),
        activeNodeId: node.id,
        updatedAt: timestamp
      }
    }));
  }, []);

  const handleNodeSelect = useCallback(
    (node: GraphNode) => {
      setSelectedNode(node);
      markNodeVisited(node);
    },
    [markNodeVisited]
  );

  const handleNodeHover = useCallback((node: GraphNode | null) => {
    setHoveredNode(node);
  }, []);

  const processUserMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isLoading) return;

      const userMsg: Message = {
        id: `user_${Date.now()}`,
        role: 'user',
        content: trimmed,
        timestamp: Date.now()
      };
      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);

      try {
        const contextNodeIds = graphData.nodes
          .filter((node) => node.kind !== 'evidence' && node.kind !== 'question')
          .slice(-60)
          .map((node) => node.id);

        const response = await generateGraphUpdate(trimmed, contextNodeIds);
        const verifiedDelta = verifyGraphDelta(graphData, response.graph_actions);
        const nextGraph = applyGraphDelta(graphData, verifiedDelta, trimmed);
        const nextMetrics = computeGraphMetrics(nextGraph, verifiedDelta.metrics);
        const version = createKnowledgeVersion(
          trimmed,
          nextGraph,
          nextMetrics,
          verifiedDelta.issues,
          response.structural_summary
        );

        const verifierSummary =
          verifiedDelta.rejectedActions.length > 0
            ? `\n\nSCV rejected ${verifiedDelta.rejectedActions.length} malformed or dangling operation(s).`
            : '';

        const aiMsg: Message = {
          id: `model_${Date.now()}`,
          role: 'model',
          content: `${response.markdown_reply}${verifierSummary}`,
          timestamp: Date.now()
        };

        setMessages((prev) => [...prev, aiMsg]);
        setGraphData(nextGraph);
        setMetrics(nextMetrics);
        setValidationIssues(verifiedDelta.issues);
        setSuggestedQuestions(response.suggested_questions || []);
        setSelectedNode(nextGraph.nodes.find((node) => node.id === nextGraph.meta?.activeNodeId) || null);
        setVersions((prev) => [version, ...prev].slice(0, 20));
      } catch (error) {
        console.error('Interaction Error:', error);
        setMessages((prev) => [
          ...prev,
          {
            id: `error_${Date.now()}`,
            role: 'model',
            content: 'The structure-aware update failed before it could be committed. Please retry the request.',
            timestamp: Date.now()
          }
        ]);
      } finally {
        setIsLoading(false);
      }
    },
    [graphData, isLoading]
  );

  const handleRestoreVersion = useCallback((version: KnowledgeStateVersion) => {
    setGraphData(version.graph);
    setMetrics(version.metrics);
    setValidationIssues(version.issues);
    setSuggestedQuestions(version.unresolvedQuestions || []);
    setSelectedNode(version.graph.nodes.find((node) => node.id === version.activeNodeId) || version.graph.nodes[0] || null);
    setMessages((prev) => [
      ...prev,
      {
        id: `restore_${Date.now()}`,
        role: 'model',
        content: `Restored knowledge state "${version.query}" with ${version.graph.nodes.length} nodes and ${version.graph.links.length} edges.`,
        timestamp: Date.now()
      }
    ]);
  }, []);

  const handleNodeRevision = useCallback(
    (type: UserRevision['type'], note?: string) => {
      if (!activeNode) return;

      const revision: UserRevision = {
        type,
        targetId: activeNode.id,
        note
      };
      const nextGraph = applyUserRevision(graphData, revision);
      const nextMetrics = computeGraphMetrics(nextGraph, metrics);
      const revisedNode = nextGraph.nodes.find((node) => node.id === activeNode.id) || activeNode;
      const version = createKnowledgeVersion(
        `${type}: ${activeNode.label}`,
        nextGraph,
        nextMetrics,
        [],
        `User operation ${type} propagated through the affected subgraph.`
      );

      setGraphData(nextGraph);
      setMetrics(nextMetrics);
      setValidationIssues([]);
      setSuggestedQuestions(nextGraph.meta?.unresolvedQuestions || []);
      setSelectedNode(revisedNode);
      setVersions((prev) => [version, ...prev].slice(0, 20));
      setMessages((prev) => [
        ...prev,
        {
          id: `revision_${Date.now()}`,
          role: 'model',
          content: `Applied ${type} to "${activeNode.label}" and marked affected structures for re-inspection.`,
          timestamp: Date.now()
        }
      ]);
    },
    [activeNode, graphData, metrics]
  );

  return (
    <div className="relative w-screen h-screen bg-black font-sans text-white overflow-hidden">
      <Scene graphData={graphData} onNodeSelect={handleNodeSelect} onNodeHover={handleNodeHover} />

      <div className="absolute top-4 left-4 z-30 flex max-h-[calc(100vh-2rem)] w-72 flex-col items-start overflow-y-auto pr-2 pointer-events-none">
        <div className="mb-4 flex items-center gap-3 pointer-events-auto">
          <h1 className="text-2xl font-bold tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-600 drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)]">
            Immersi<span className="text-white">Learn</span>
          </h1>
          <button
            onClick={() => setShowTutorial(true)}
            className="rounded-md bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 transition-colors hover:bg-cyan-500"
          >
            Tutorial
          </button>
        </div>

        <div className="mb-4 flex items-center gap-2 pointer-events-auto">
          <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-green-500" />
          <span className="text-xs uppercase tracking-widest text-gray-400">SKEG Online</span>
        </div>

        <StructurePanel
          metrics={metrics}
          issues={validationIssues}
          versions={versions}
          activeNode={activeNode}
          suggestedQuestions={suggestedQuestions}
          explorationAnchors={explorationAnchors}
          onRestoreVersion={handleRestoreVersion}
          onAskSuggestedQuestion={processUserMessage}
          onReviseNode={handleNodeRevision}
        />
      </div>

      <Tutorial isOpen={showTutorial} onClose={() => setShowTutorial(false)} />

      <ChatInterface messages={messages} onSendMessage={processUserMessage} isLoading={isLoading} />
    </div>
  );
};

export default App;
