# ImmersiLearn Research Upgrade Guide

This version positions ImmersiLearn as a structure-aware human-AI knowledge exploration system rather than a pure 3D visualization demo.

## Core Technical Claim

ImmersiLearn models LLM-supported knowledge work as the construction, verification, revision, and re-entry of an evolving Structure-Aware Knowledge Exploration Graph.

## Implemented Mechanisms

### 1. Structure-Aware Graph Delta Generation

Each AI response is treated as a graph-state proposal:

```text
q_t, G_t, H_t -> Delta G_t
```

The delta contains typed operations such as `create_node`, `create_edge`, `update_node`, `revise_edge`, `annotate`, and `reject`.

### 2. Relation Ontology

`services/ontology.ts` defines an ontology for semantic, epistemic, and interaction relations:

```text
supports, contradicts, causes, correlates_with, contrasts_with,
part_of, is_a, depends_on, prerequisite_of, evaluates, improves,
mitigates, exemplifies, asked_about, annotates, revised_by, generated_from
```

The verifier checks relation validity, node-kind compatibility, contradictory relations, evidence requirements, and hierarchical cycle risk.

### 3. Structural Consistency Verification

`services/structureEngine.ts` implements SCV over graph deltas. It scores:

```text
schema validity
entity novelty
relation plausibility
ontology compatibility
graph connectivity
evidence support
hierarchical acyclicity
redundancy
conflict risk
```

Fatal errors reject graph operations before they enter the knowledge state.

### 4. Revision-Aware Structural Propagation

`services/revisionEngine.ts` implements affected-subgraph propagation. User operations such as confirm, reject, and annotate update the selected node and mark dependent structures as stale:

```text
Delta G = { v_j in G_t | d(v_i, v_j) <= k and dep(v_i, v_j) > theta }
```

Affected nodes and edges receive `revisionImpact`, confidence decay, ambiguity increase, and stale markings.

### 5. Graph-Operation Interaction Protocol

`components/StructurePanel.tsx` exposes node-grounded operations:

```text
confirm_node(v)
reject_node(v)
annotate_node(v)
```

`App.tsx` commits these operations into the versioned graph state and creates re-entry snapshots.

### 6. Evaluation Export

`services/evaluationExport.ts` exports evaluation-ready summaries:

```text
node count
edge count
semantic / epistemic / interaction node counts
stale node and edge counts
user revision count
AI operation count
confirmed / contested node counts
average confidence
evidence-bearing node count
version count
```

### 7. Current Upgrade Layer

`services/grounding.ts` adds deterministic evidence-alignment scoring. It combines
claim-evidence token overlap, relation-specific cue matching, and evidence-length
signals. This supports the conservative claim that ImmersiLearn scores
model-proposed evidence reproducibly, while full retrieval-grounded source spans
remain future work.

The interaction protocol now includes relation-level revision. Selecting an edge opens
the Relation Inspector, where users can revise semantics such as:

```text
causes -> correlates_with
supports -> contradicts
part_of -> depends_on
```

Relation edits enter the same revision-aware propagation pipeline as node edits,
marking dependent structures stale and reducing confidence for affected subgraphs.

The 3D layout is more stable for multi-turn exploration. New nodes receive
deterministic positions near their structural anchor, existing coordinates are
preserved across graph-state transitions, and topology-aware reheating replaces
full-scene scattering.

## Recommended Paper Framing

Avoid framing the paper as:

```text
We build an AR knowledge visualization system.
```

Use:

```text
We propose a structure-aware human-AI collaboration framework in which LLM-supported knowledge exploration is modeled as the construction, verification, revision, and re-entry of an evidence-aware knowledge exploration graph.
```

## Suggested Contributions

1. A typed, evidence-aware, uncertainty-aware Knowledge Exploration Graph that jointly models semantic, epistemic, and interaction structures.
2. A Structure-Aware Graph Delta pipeline that constrains LLM output as graph-state operations and verifies them through schema, ontology, evidence, redundancy, contradiction, and acyclicity checks.
3. A graph-operation-based interaction protocol where users confirm, reject, annotate, revise, and re-enter knowledge states, with revision propagation to affected subgraphs.

## Remaining Research Risk

Evidence is still model-proposed rather than retrieval-grounded. For a stronger CIKM submission, add a retrieval stage:

```text
query -> retrieve top-k source spans -> generate claims conditioned on spans -> bind each claim to evidence -> verify claim-evidence alignment
```

This would support stronger claims around factual grounding, hallucination mitigation, and trustworthy knowledge management.
