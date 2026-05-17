import React, { useState } from 'react';
import {
  GraphNode,
  KnowledgeStateVersion,
  StructureMetrics,
  ValidationIssue
} from '../services/types';
import type { ExplorationAnchor } from '../services/revisionEngine';

interface StructurePanelProps {
  metrics: StructureMetrics;
  issues: ValidationIssue[];
  versions: KnowledgeStateVersion[];
  activeNode: GraphNode | null;
  suggestedQuestions: string[];
  explorationAnchors: ExplorationAnchor[];
  onRestoreVersion: (version: KnowledgeStateVersion) => void;
  onAskSuggestedQuestion: (question: string) => void;
  onReviseNode: (type: 'confirm_node' | 'reject_node' | 'annotate_node', note?: string) => void;
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

const MetricBar: React.FC<{ label: string; value: number; tone?: 'normal' | 'risk' }> = ({
  label,
  value,
  tone = 'normal'
}) => {
  const color = tone === 'risk' ? 'bg-amber-400' : value > 0.72 ? 'bg-emerald-400' : value > 0.45 ? 'bg-cyan-400' : 'bg-rose-400';
  return (
    <div>
      <div className="flex justify-between text-[10px] uppercase tracking-wider text-slate-300">
        <span>{label}</span>
        <span>{percent(value)}</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-white/10">
        <div className={`h-full rounded-full ${color}`} style={{ width: percent(value) }} />
      </div>
    </div>
  );
};

const StructurePanel: React.FC<StructurePanelProps> = ({
  metrics,
  issues,
  versions,
  activeNode,
  suggestedQuestions,
  explorationAnchors,
  onRestoreVersion,
  onAskSuggestedQuestion,
  onReviseNode
}) => {
  const [annotationText, setAnnotationText] = useState('');
  const visibleIssues = issues.slice(0, 3);
  const recentVersions = versions.slice(0, 5);
  const evidence = activeNode?.evidence?.slice(0, 2) || [];
  const confidence = activeNode?.uncertainty?.confidence ?? null;

  return (
    <div className="pointer-events-auto w-full space-y-3">
      <section className="bg-slate-950/70 border border-cyan-500/25 rounded-lg p-3 backdrop-blur-md">
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="text-[10px] uppercase tracking-[0.22em] text-cyan-300">SCV Monitor</div>
            <div className="text-sm font-semibold text-white">Structural Consistency</div>
          </div>
          <div className="text-xl font-bold text-cyan-200">{percent(metrics.overall)}</div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <MetricBar label="Schema" value={metrics.schemaValidity} />
          <MetricBar label="Novelty" value={metrics.entityNovelty} />
          <MetricBar label="Relations" value={metrics.relationPlausibility} />
          <MetricBar label="Ontology" value={metrics.ontologyCompatibility} />
          <MetricBar label="Evidence" value={metrics.evidenceSupport} />
          <MetricBar label="Acyclic" value={metrics.acyclicity} />
          <MetricBar label="Connected" value={metrics.graphConnectivity} />
          <MetricBar label="Conflict" value={metrics.conflictRisk} tone="risk" />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] text-slate-300">
          <div className="rounded bg-white/5 p-1.5">
            <div className="font-bold text-white">{metrics.nodeCount}</div>
            <div>Nodes</div>
          </div>
          <div className="rounded bg-white/5 p-1.5">
            <div className="font-bold text-white">{metrics.edgeCount}</div>
            <div>Edges</div>
          </div>
          <div className="rounded bg-white/5 p-1.5">
            <div className="font-bold text-white">{metrics.isolatedNodeCount}</div>
            <div>Isolated</div>
          </div>
        </div>
      </section>

      {activeNode && (
        <section className="bg-slate-950/70 border border-white/10 rounded-lg p-3 backdrop-blur-md">
          <div className="text-[10px] uppercase tracking-[0.22em] text-slate-400">Node-grounded Inspector</div>
          <h3 className="mt-1 text-base font-semibold text-white leading-tight">{activeNode.label}</h3>
          <p className="mt-1 text-xs text-slate-300 leading-relaxed">{activeNode.desc || 'No description available.'}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] uppercase tracking-wide">
            <span className="rounded bg-cyan-400/15 px-2 py-1 text-cyan-200">{activeNode.category}</span>
            <span className="rounded bg-white/10 px-2 py-1 text-slate-200">{activeNode.kind || 'concept'}</span>
            {confidence !== null && (
              <span className="rounded bg-emerald-400/15 px-2 py-1 text-emerald-200">Confidence {percent(confidence)}</span>
            )}
            {activeNode.stale && (
              <span className="rounded bg-amber-400/15 px-2 py-1 text-amber-200">Stale</span>
            )}
          </div>
          {activeNode.uncertainty?.rationale && (
            <p className="mt-2 text-[11px] leading-relaxed text-slate-300">{activeNode.uncertainty.rationale}</p>
          )}
          {evidence.length > 0 && (
            <div className="mt-2 space-y-1">
              {evidence.map((item) => (
                <div key={item.id} className="rounded border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-slate-300">
                  {item.text}
                </div>
              ))}
            </div>
          )}
          {activeNode.revisionImpact && (
            <div className="mt-2 rounded border border-amber-400/20 bg-amber-400/[0.06] px-2 py-1.5 text-[11px] text-amber-100">
              Revision impact: {activeNode.revisionImpact.rationale}
            </div>
          )}
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            <button
              onClick={() => onReviseNode('confirm_node', `Confirmed ${activeNode.label}.`)}
              className="rounded bg-emerald-500/20 px-2 py-1.5 text-[11px] font-semibold text-emerald-100 transition hover:bg-emerald-500/30"
            >
              Confirm
            </button>
            <button
              onClick={() => onReviseNode('reject_node', `Rejected ${activeNode.label}.`)}
              className="rounded bg-rose-500/20 px-2 py-1.5 text-[11px] font-semibold text-rose-100 transition hover:bg-rose-500/30"
            >
              Reject
            </button>
            <button
              onClick={() => {
                const note = annotationText.trim();
                if (!note) return;
                onReviseNode('annotate_node', note);
                setAnnotationText('');
              }}
              className="rounded bg-cyan-500/20 px-2 py-1.5 text-[11px] font-semibold text-cyan-100 transition hover:bg-cyan-500/30"
            >
              Annotate
            </button>
          </div>
          <input
            value={annotationText}
            onChange={(event) => setAnnotationText(event.target.value)}
            placeholder="Annotation note"
            className="mt-2 w-full rounded border border-white/10 bg-black/20 px-2 py-1.5 text-[11px] text-white placeholder:text-slate-500"
          />
        </section>
      )}

      {visibleIssues.length > 0 && (
        <section className="bg-slate-950/70 border border-amber-400/25 rounded-lg p-3 backdrop-blur-md">
          <div className="text-[10px] uppercase tracking-[0.22em] text-amber-300">Verifier Notes</div>
          <div className="mt-2 space-y-1.5">
            {visibleIssues.map((issue) => (
              <div key={`${issue.code}-${issue.operationId}`} className="text-[11px] leading-relaxed text-slate-300">
                <span className="font-semibold text-amber-200">{issue.severity}</span>: {issue.message}
              </div>
            ))}
          </div>
        </section>
      )}

      {suggestedQuestions.length > 0 && (
        <section className="bg-slate-950/70 border border-white/10 rounded-lg p-3 backdrop-blur-md">
          <div className="text-[10px] uppercase tracking-[0.22em] text-slate-400">Suggested Expansions</div>
          <div className="mt-2 space-y-1.5">
            {suggestedQuestions.slice(0, 3).map((question) => (
              <button
                key={question}
                onClick={() => onAskSuggestedQuestion(question)}
                className="w-full rounded bg-white/5 px-2 py-1.5 text-left text-[11px] text-slate-200 transition hover:bg-cyan-500/20"
              >
                {question}
              </button>
            ))}
          </div>
        </section>
      )}

      {explorationAnchors.length > 0 && (
        <section className="bg-slate-950/70 border border-white/10 rounded-lg p-3 backdrop-blur-md">
          <div className="text-[10px] uppercase tracking-[0.22em] text-slate-400">Exploration Anchors</div>
          <div className="mt-2 space-y-1.5">
            {explorationAnchors.slice(0, 3).map((anchor) => (
              <button
                key={anchor.node.id}
                onClick={() => onAskSuggestedQuestion(`Expand the node ${anchor.node.id} with evidence-grounded claims and relations.`)}
                className="w-full rounded bg-white/5 px-2 py-1.5 text-left text-[11px] text-slate-200 transition hover:bg-cyan-500/20"
              >
                <div className="truncate font-medium">{anchor.node.label}</div>
                <div className="mt-0.5 text-[10px] text-slate-400">
                  score {percent(anchor.score)} {anchor.reasons.length > 0 ? `- ${anchor.reasons.join(', ')}` : ''}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {recentVersions.length > 0 && (
        <section className="bg-slate-950/70 border border-white/10 rounded-lg p-3 backdrop-blur-md">
          <div className="text-[10px] uppercase tracking-[0.22em] text-slate-400">Versioned Re-entry</div>
          <div className="mt-2 space-y-1.5">
            {recentVersions.map((version) => (
              <button
                key={version.id}
                onClick={() => onRestoreVersion(version)}
                className="w-full rounded border border-white/5 bg-white/[0.04] px-2 py-1.5 text-left transition hover:border-cyan-400/40 hover:bg-cyan-500/10"
                title={version.query}
              >
                <div className="truncate text-[11px] font-medium text-slate-100">{version.query}</div>
                <div className="mt-0.5 text-[10px] text-slate-400">
                  {version.graph.nodes.length} nodes, {version.graph.links.length} edges, SCV {percent(version.metrics.overall)}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default StructurePanel;
