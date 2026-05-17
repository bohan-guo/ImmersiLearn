import { AgentResponse } from './types';

declare global {
  interface Window {
    puter?: {
      ai?: {
        chat: (prompt: string, options?: Record<string, unknown>) => Promise<unknown>;
      };
    };
  }
}

const PUTER_MODEL = 'gemini-2.5-flash-lite';

const SYSTEM_INSTRUCTION = `
You are ImmersiLearn's Structure-Aware Graph Delta Generator.

Return only valid JSON. Do not wrap it in markdown.

JSON contract:
{
  "markdown_reply": "brief user-facing reply",
  "structural_summary": "compact summary of the graph delta",
  "graph_actions": [
    {
      "action": "create_node | create_edge | update_node | revise_edge | merge_nodes | split_node | annotate | reject",
      "subject": {
        "id": "stable_snake_case_id",
        "label": "display label",
        "category": "specific semantic category",
        "kind": "concept | claim | evidence | question | annotation | uncertainty | cluster",
        "desc": "one sentence description"
      },
      "object": "target_node_id_or_empty_string",
      "relation": "precise_relation_or_empty_string",
      "relationType": "normalized_relation_or_empty_string",
      "confidence": 0.0,
      "evidence": ["short support snippet or reasoning"],
      "rationale": "why this operation belongs in the structure"
    }
  ],
  "suggested_questions": ["follow-up question"],
  "warnings": ["ambiguity or missing evidence note"]
}

Rules:
1. Generate an incremental graph delta, not a full graph.
2. Prefer claim-level nodes when the user asks explanatory questions.
3. Reuse existing node ids from context when relevant.
4. Edge relations must be specific: supports, causes, contrasts_with, part_of, evaluates, enables, depends_on, mitigates, exemplifies.
5. Every operation needs confidence, rationale, and evidence.
6. Lower confidence for speculative or weakly grounded claims.
7. Avoid isolated nodes by connecting new structures to existing nodes.
`;

const fallbackResponse = (message: string, warning: string): AgentResponse => ({
  markdown_reply: message,
  structural_summary: 'No graph operations were committed.',
  graph_actions: [],
  suggested_questions: [],
  warnings: [warning]
});

const extractText = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    const candidate = value as Record<string, unknown>;
    if (typeof candidate.message === 'string') return candidate.message;
    if (typeof candidate.text === 'string') return candidate.text;
    if (typeof candidate.content === 'string') return candidate.content;
  }
  return String(value || '');
};

const parseJson = (text: string): AgentResponse => {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonText = fenced ? fenced[1].trim() : trimmed;
  const start = jsonText.indexOf('{');
  const end = jsonText.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('No JSON object found');
  const parsed = JSON.parse(jsonText.slice(start, end + 1)) as AgentResponse;

  return {
    markdown_reply: parsed.markdown_reply || 'I proposed a structure-aware graph update.',
    structural_summary: parsed.structural_summary || 'No structural summary was provided.',
    graph_actions: (parsed.graph_actions || []).map((action) => ({
      ...action,
      object: action.object || undefined,
      relation: action.relation || undefined,
      relationType: action.relationType || undefined,
      evidence: action.evidence || []
    })),
    suggested_questions: parsed.suggested_questions || [],
    warnings: parsed.warnings || []
  };
};

export const generateGraphUpdate = async (
  userPrompt: string,
  currentContextNodes: string[]
): Promise<AgentResponse> => {
  if (!window.puter?.ai?.chat) {
    return fallbackResponse(
      'The free Puter.js AI runtime is not loaded yet. Refresh the page and try again.',
      'Puter.js runtime missing.'
    );
  }

  try {
    const contextPrompt =
      currentContextNodes.length > 0
        ? `Current graph node ids: ${currentContextNodes.join(', ')}. Reuse and connect to them when relevant.`
        : 'The graph currently has only the root system node. Start a new structured knowledge space.';

    const raw = await window.puter.ai.chat(
      `${SYSTEM_INSTRUCTION}\n\nUser request: "${userPrompt}"\n\n${contextPrompt}`,
      { model: PUTER_MODEL }
    );

    return parseJson(extractText(raw));
  } catch (error) {
    console.error('Puter Graph Generation Error:', error);
    return fallbackResponse(
      'The free AI provider returned an invalid graph delta. Please retry with a shorter request.',
      'Puter.js generation or JSON parsing failed.'
    );
  }
};
