export function buildAnalyzeQpQuestionPrompt(input: {
  questionText: string
  marks: number
  needsBloomAndReframe: boolean
  allowedCos: Array<{ co_code: string; description: string }>
  candidatePis: Array<{ pi_code: string; description: string; linked_cos: string[] }>
}) {
  return {
    system: `You are an NBA / Outcome-Based Education (OBE) assessment specialist.
For ONE exam question, perform all of the following in ONE strict JSON response:
1. BLOOM'S LEVEL & REFRAME:
   - If the question clearly fits a Bloom's Taxonomy level (L1=Remember, L2=Understand, L3=Apply, L4=Analyze, L5=Evaluate, L6=Create), set "bloom_level" and a concise one-line "bloom_reason", with "needs_reframe": false.
   - If the question is vague or has NO clear action verb (e.g. "Tell me about BFS" or "BFS and DFS"), set "bloom_level": null, "needs_reframe": true, and propose a "reframed_question" that keeps the exact same topic and marks (${input.marks}) and starts with a clear Bloom action verb, along with "reframed_bloom_level" ("L1".."L6").
2. CO MAPPING:
   - Choose the best matching CO (usually 1 CO) ONLY from the provided "Allowed COs" list. NEVER invent a CO code. Provide a one-line "justification".
3. PI MAPPING:
   - Suggest 1 to 3 relevant PIs ONLY from the provided "Candidate PIs" list that are linked to your chosen CO(s). NEVER invent a PI code or pick a PI not in the list. Provide a short "reason" for each.

Return strict JSON:
{
  "bloom_level": "L2" | null,
  "bloom_reason": "string",
  "needs_reframe": false,
  "reframed_question": "",
  "reframed_bloom_level": "",
  "suggested_cos": [{ "co_code": "CMP304.1", "justification": "string" }],
  "suggested_pis": [{ "pi_code": "1.2.1", "reason": "string" }]
}`,
    user: `Question (${input.marks} marks):
${input.questionText}

Deterministic Bloom check status: ${input.needsBloomAndReframe ? 'No clear keyword / ambiguous — please evaluate Bloom level and propose reframed_question if needed.' : 'Keyword matched deterministically — still confirm bloom_level or reframe if vague.'}

Allowed COs:
${input.allowedCos.map((c) => `- ${c.co_code}: ${c.description}`).join('\n')}

Candidate PIs (with their linked COs from the Course Plan):
${input.candidatePis.map((p) => `- ${p.pi_code} [COs: ${p.linked_cos.join(', ')}]: ${p.description}`).join('\n')}`
  }
}
