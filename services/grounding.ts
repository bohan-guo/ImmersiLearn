import { EvidenceRef } from './types';
import { normalizeRelation } from './ontology';

const STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'has',
  'in',
  'into',
  'is',
  'it',
  'its',
  'of',
  'on',
  'or',
  'that',
  'the',
  'their',
  'this',
  'to',
  'with'
]);

const RELATION_CUES: Record<string, string[]> = {
  supports: ['support', 'supports', 'evidence', 'shows', 'demonstrates', 'indicates', 'confirms'],
  contradicts: ['contradict', 'contradicts', 'conflict', 'refute', 'refutes', 'however', 'but'],
  causes: ['cause', 'causes', 'leads', 'drives', 'results', 'because', 'therefore'],
  correlates_with: ['correlate', 'correlates', 'associated', 'association', 'linked', 'related'],
  contrasts_with: ['contrast', 'contrasts', 'whereas', 'unlike', 'different', 'compared'],
  part_of: ['part', 'component', 'contains', 'includes', 'within'],
  is_a: ['type', 'kind', 'category', 'subtype', 'instance'],
  depends_on: ['depends', 'requires', 'needs', 'relies'],
  prerequisite_of: ['before', 'prerequisite', 'precedes', 'requires', 'foundation'],
  evaluates: ['evaluate', 'evaluates', 'assess', 'measure', 'metric'],
  improves: ['improve', 'improves', 'increase', 'enhance', 'better'],
  mitigates: ['mitigate', 'mitigates', 'reduce', 'reduces', 'prevent', 'avoid'],
  exemplifies: ['example', 'instance', 'such as', 'including'],
  asked_about: ['question', 'asks', 'asked'],
  annotates: ['note', 'annotation', 'comment'],
  revised_by: ['revise', 'revised', 'edit', 'changed'],
  generated_from: ['generated', 'derived', 'from', 'source']
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

const tokenize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && !STOPWORDS.has(token));

const unique = <T,>(items: T[]) => [...new Set(items)];

export const scoreEvidenceAlignment = (
  claimText: string,
  evidenceText: string,
  relation?: string
) => {
  const claimTokens = unique(tokenize(claimText));
  const evidenceTokens = new Set(tokenize(evidenceText));
  const matchedTokens = claimTokens.filter((token) => evidenceTokens.has(token));
  const tokenOverlap = claimTokens.length > 0 ? matchedTokens.length / claimTokens.length : 0;

  const normalizedRelation = normalizeRelation(relation || '');
  const cues = normalizedRelation ? RELATION_CUES[normalizedRelation] || [] : [];
  const lowerEvidence = evidenceText.toLowerCase();
  const matchedCues = cues.filter((cue) => lowerEvidence.includes(cue));
  const relationCue = cues.length > 0 ? Math.min(1, matchedCues.length / Math.min(2, cues.length)) : 0.35;

  const tokenCount = tokenize(evidenceText).length;
  const lengthSignal =
    tokenCount < 4 ? 0.15 : tokenCount < 10 ? 0.45 : tokenCount < 36 ? 0.9 : 0.72;

  const supportScore = clamp01(0.56 * tokenOverlap + 0.24 * relationCue + 0.2 * lengthSignal);

  return {
    supportScore,
    tokenOverlap,
    relationCue,
    lengthSignal,
    matchedTokens: matchedTokens.slice(0, 12),
    matchedCues: matchedCues.slice(0, 6)
  };
};

export const alignEvidenceSnippets = (
  items: string[] | undefined,
  actionId: string,
  claimText: string,
  relation?: string
): EvidenceRef[] =>
  (items || [])
    .filter(Boolean)
    .slice(0, 4)
    .map((text, index) => {
      const alignment = scoreEvidenceAlignment(claimText, text, relation);
      return {
        id: `${actionId}_ev_${index + 1}`,
        text,
        supportScore: alignment.supportScore,
        retrievedAt: Date.now(),
        alignment: {
          tokenOverlap: alignment.tokenOverlap,
          relationCue: alignment.relationCue,
          lengthSignal: alignment.lengthSignal,
          matchedTokens: alignment.matchedTokens,
          matchedCues: alignment.matchedCues
        }
      };
    });
