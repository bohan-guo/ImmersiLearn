# ImmersiLearn

ImmersiLearn is a structure-aware human-AI knowledge exploration prototype. It treats each LLM response as a proposed graph-state transition rather than as a final textual answer.

## Technical Core

The updated code implements four research-facing mechanisms:

1. **SAGD: Structure-Aware Graph Delta Generation**
   The LLM is constrained to output typed graph operations such as `create_node`, `create_edge`, `update_node`, `revise_edge`, `annotate`, and `reject`.

2. **SKEG: Structure-Aware Knowledge Exploration Graph**
   The graph explicitly models semantic, epistemic, and interaction layers. Nodes and edges carry type, provenance, evidence, uncertainty, user annotations, visit state, and version metadata.

3. **SCV: Structural Consistency Verification**
   Proposed graph deltas are scored for schema validity, entity novelty, relation plausibility, graph connectivity, evidence support, redundancy, and conflict risk before being committed.

4. **Revision-aware Re-entry**
   The system stores versioned graph states and operation logs. It also includes affected-subgraph computation and exploration-anchor recommendation for revision propagation and continuation.

## Run Locally

Prerequisites: Node.js

```bash
npm install
npm run dev
```

The current demo path calls `puter.ai.chat()` directly in the browser through Puter.js, so no API key is required for graph generation.

## Key Files

- `services/types.ts`: multi-layer knowledge state model.
- `services/ontology.ts`: relation ontology and compatibility checks.
- `services/geminiService.ts`: Puter.js-based free graph-delta generator.
- `services/structureEngine.ts`: graph delta verification, application, metrics, versioning, and re-entry retrieval.
- `services/revisionEngine.ts`: affected-subgraph computation, user revision propagation, and exploration-anchor recommendation.
- `services/evaluationExport.ts`: evaluation-ready summaries for experiments.
- `components/StructurePanel.tsx`: SCV metrics, node-grounded inspector, suggested expansions, anchors, and versioned re-entry UI.
- `components/Graph3D.tsx`: spatial rendering with semantic, epistemic, interaction, uncertainty, and visit-state visual encodings.
- `RESEARCH_UPGRADE_GUIDE.md`: method-section framing and remaining research risks.
