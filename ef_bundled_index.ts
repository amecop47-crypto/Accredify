// supabase/functions/_shared/auth.ts
import { createClient } from "jsr:@supabase/supabase-js@2";
var AuthError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "AuthError";
  }
};
async function verifySupabaseUser(req) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AuthError("Missing Bearer authorization header.");
  }
  const token = authHeader.slice(7).trim();
  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim();
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")?.trim();
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Server configuration error: SUPABASE_URL or SUPABASE_ANON_KEY missing.");
  }
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    },
    global: {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  });
  const {
    data: { user },
    error
  } = await supabase.auth.getUser(token);
  if (error || !user) {
    throw new AuthError(
      error ? `Invalid authentication token: ${error.message}` : "Unauthorized user session."
    );
  }
  return { userId: user.id };
}

// supabase/functions/_shared/llm.ts
var SchemaValidationError = class extends Error {
  details;
  constructor(message, details) {
    super(message);
    this.name = "SchemaValidationError";
    this.details = details;
  }
};
var LlmHttpError = class extends Error {
  status;
  constructor(message, status = 502) {
    super(message);
    this.name = "LlmHttpError";
    this.status = status;
  }
};
function stripJsonFences(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  return trimmed;
}
var DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
var GEMINI_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-4-hydrogen",
  "gemini-4-neon",
  DEFAULT_GEMINI_MODEL
];
var LEGACY_GEMINI_MODEL_ALIASES = {
  "gemini-2.5-flash": DEFAULT_GEMINI_MODEL,
  "gemini-2.5-pro": DEFAULT_GEMINI_MODEL,
  "gemini-2.0-flash": DEFAULT_GEMINI_MODEL,
  "gemini-1.5-flash": DEFAULT_GEMINI_MODEL,
  "gemini-1.5-pro": DEFAULT_GEMINI_MODEL
};
var TRANSIENT_GEMINI_STATUSES = /* @__PURE__ */ new Set([408, 429, 500, 502, 503, 504]);
var FAILOVER_GEMINI_STATUSES = /* @__PURE__ */ new Set([404, 408, 429, 500, 502, 503, 504]);
var EXCLUDED_DISCOVERY_MODEL_RE = /(embedding|aqa|imagen|veo|lyria|tts|audio|image|robotics|computer-use|live|gemma)/i;
function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function getEnvVar(name) {
  const denoEnv = globalThis.Deno?.env;
  if (denoEnv) {
    return denoEnv.get(name)?.trim();
  }
  return void 0;
}
function buildGeminiCandidateModels(requestedModel) {
  const trimmed = requestedModel.trim();
  const primary = LEGACY_GEMINI_MODEL_ALIASES[trimmed] || trimmed || DEFAULT_GEMINI_MODEL;
  const seen = /* @__PURE__ */ new Set();
  const ordered = [];
  for (const candidate of [primary, ...GEMINI_FALLBACK_MODELS]) {
    if (candidate && !seen.has(candidate)) {
      seen.add(candidate);
      ordered.push(candidate);
    }
  }
  return ordered;
}
function isFatalGeminiAuthOrKeyError(status, errText) {
  if (status === 401 || status === 403) return true;
  if (status === 400) {
    return /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|invalid api key/i.test(errText);
  }
  return false;
}
async function fetchWithTimeout(fetchFn, url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
async function callGeminiOnce(model, apiKey, systemPrompt, userPrompt, fetchFn, timeoutMs, images) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const parts = [{ text: userPrompt }];
  for (const img of images ?? []) {
    if (img?.base64) {
      parts.push({
        inlineData: {
          mimeType: img.mimeType || "image/jpeg",
          data: img.base64
        }
      });
    }
  }
  return fetchWithTimeout(
    fetchFn,
    endpoint,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }]
        },
        contents: [
          {
            role: "user",
            parts
          }
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json"
        }
      })
    },
    timeoutMs
  );
}
async function discoverLiveGeminiModels(apiKey, exclude, fetchFn) {
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetchWithTimeout(fetchFn, endpoint, { method: "GET" }, 8e3);
    if (!resp.ok) return [];
    const json = await resp.json();
    const candidates = (json.models ?? []).filter((m) => m.supportedGenerationMethods?.includes("generateContent")).map((m) => String(m.name || "").replace(/^models\//, "").trim()).filter(
      (id) => id.startsWith("gemini-") && !exclude.has(id) && !EXCLUDED_DISCOVERY_MODEL_RE.test(id)
    );
    candidates.sort((a, b) => {
      const rank = (id) => /(flash|hydrogen|neon)/i.test(id) ? 0 : /(argon|pro|carbon)/i.test(id) ? 1 : 2;
      return rank(a) - rank(b);
    });
    return candidates.slice(0, 3);
  } catch {
    return [];
  }
}
async function callGemini(model, systemPrompt, userPrompt, deps = {}, images) {
  const apiKey = (deps.apiKey ?? getEnvVar("GEMINI_API_KEY"))?.trim();
  if (!apiKey) {
    throw new LlmHttpError("GEMINI_API_KEY secret is not configured in Supabase Edge Functions.", 500);
  }
  const fetchFn = deps.fetchFn ?? fetch;
  const sleepFn = deps.sleepFn ?? defaultSleep;
  const timeoutMs = deps.timeoutMs ?? 35e3;
  const staticCandidates = buildGeminiCandidateModels(model);
  const triedModels = /* @__PURE__ */ new Set();
  const failures = [];
  const tryCandidate = async (candidate, retryOnTransient) => {
    triedModels.add(candidate);
    const maxAttempts = retryOnTransient ? 2 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      let response;
      try {
        response = await callGeminiOnce(
          candidate,
          apiKey,
          systemPrompt,
          userPrompt,
          fetchFn,
          timeoutMs,
          images
        );
      } catch (networkErr) {
        const msg = networkErr instanceof Error ? networkErr.message : "Network error calling Gemini API";
        failures.push({ model: candidate, status: 504, errText: msg });
        if (attempt === 0 && retryOnTransient) {
          await sleepFn(900);
          continue;
        }
        return null;
      }
      if (response.ok) {
        const data = await response.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text || typeof text !== "string") {
          failures.push({ model: candidate, status: 502, errText: "Gemini returned an empty response." });
          return null;
        }
        if (candidate !== staticCandidates[0]) {
          console.warn(`Gemini failover succeeded with ${candidate} (requested: ${model})`);
        }
        deps.onModelUsed?.(candidate);
        return text;
      }
      const errText = await response.text();
      if (isFatalGeminiAuthOrKeyError(response.status, errText)) {
        throw new LlmHttpError(`Gemini API error (${response.status}): ${errText}`, response.status);
      }
      failures.push({ model: candidate, status: response.status, errText });
      if (attempt === 0 && retryOnTransient && TRANSIENT_GEMINI_STATUSES.has(response.status)) {
        await sleepFn(900);
        continue;
      }
      if (FAILOVER_GEMINI_STATUSES.has(response.status) || response.status === 400) {
        return null;
      }
      throw new LlmHttpError(`Gemini API error (${response.status}): ${errText}`, response.status);
    }
    return null;
  };
  for (let i = 0; i < staticCandidates.length; i++) {
    const candidate = staticCandidates[i];
    const text = await tryCandidate(candidate, i === 0);
    if (text !== null) {
      return text;
    }
    if (i < staticCandidates.length - 1) {
      await sleepFn(200);
    }
  }
  const discovered = await discoverLiveGeminiModels(apiKey, triedModels, fetchFn);
  for (const candidate of discovered) {
    const text = await tryCandidate(candidate, false);
    if (text !== null) {
      return text;
    }
  }
  const lastFailure = failures[failures.length - 1];
  const lastStatus = lastFailure?.status ?? 503;
  const httpStatus = lastStatus === 429 || lastStatus === 503 || lastStatus === 504 ? lastStatus : 502;
  const attemptedList = Array.from(triedModels).join(" -> ");
  const prefix = lastStatus === 503 || lastStatus === 429 ? `Gemini is currently experiencing high demand across attempted models (${attemptedList}). Please wait 15-30 seconds and retry, or switch provider/model in Settings.` : `Gemini request failed across attempted models (${attemptedList}).`;
  throw new LlmHttpError(
    `${prefix} Last error (${lastStatus}): ${lastFailure?.errText || "Unknown error"}`,
    httpStatus
  );
}
async function callOpenAI(model, systemPrompt, userPrompt, images) {
  const apiKey = getEnvVar("OPENAI_API_KEY");
  if (!apiKey) {
    throw new LlmHttpError("OPENAI_API_KEY secret is not configured in Supabase Edge Functions.", 500);
  }
  const userContent = images && images.length > 0 ? [
    { type: "text", text: userPrompt },
    ...images.map((img) => ({
      type: "image_url",
      image_url: { url: `data:${img.mimeType || "image/jpeg"};base64,${img.base64}` }
    }))
  ] : userPrompt;
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent }
      ]
    })
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new LlmHttpError(`OpenAI API error (${response.status}): ${errText}`, response.status);
  }
  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text || typeof text !== "string") {
    throw new LlmHttpError("OpenAI returned an empty response.", 502);
  }
  return text;
}
async function callAnthropic(model, systemPrompt, userPrompt, images) {
  const apiKey = getEnvVar("ANTHROPIC_API_KEY");
  if (!apiKey) {
    throw new LlmHttpError("ANTHROPIC_API_KEY secret is not configured in Supabase Edge Functions.", 500);
  }
  const content = images && images.length > 0 ? [
    ...images.map((img) => ({
      type: "image",
      source: {
        type: "base64",
        media_type: img.mimeType || "image/jpeg",
        data: img.base64
      }
    })),
    { type: "text", text: userPrompt }
  ] : userPrompt;
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model,
      max_tokens: 8192,
      temperature: 0.2,
      system: `${systemPrompt}
Respond ONLY with valid JSON. Do not include markdown fences or commentary.`,
      messages: [{ role: "user", content }]
    })
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new LlmHttpError(`Anthropic API error (${response.status}): ${errText}`, response.status);
  }
  const data = await response.json();
  const text = data?.content?.[0]?.text;
  if (!text || typeof text !== "string") {
    throw new LlmHttpError("Anthropic returned an empty response.", 502);
  }
  return text;
}
async function invokeRawLlm(config, systemPrompt, userPrompt, geminiDeps, images) {
  switch (config.provider) {
    case "gemini":
      return callGemini(config.model || DEFAULT_GEMINI_MODEL, systemPrompt, userPrompt, geminiDeps, images);
    case "openai": {
      const model = config.model || "gpt-4o-mini";
      const text = await callOpenAI(model, systemPrompt, userPrompt, images);
      geminiDeps?.onModelUsed?.(model);
      return text;
    }
    case "anthropic": {
      const model = config.model || "claude-3-5-sonnet-latest";
      const text = await callAnthropic(model, systemPrompt, userPrompt, images);
      geminiDeps?.onModelUsed?.(model);
      return text;
    }
    default:
      throw new LlmHttpError(`Unsupported AI provider: ${String(config.provider)}`, 400);
  }
}
async function generateValidatedJson(config, systemPrompt, userPrompt, schema, geminiDeps, images) {
  let lastRaw = "";
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const effectiveUserPrompt = attempt === 0 ? userPrompt : `${userPrompt}

---
PREVIOUS OUTPUT FAILED JSON SCHEMA VALIDATION.
Previous output:
${lastRaw}

Validation errors:
${JSON.stringify(lastError)}

Fix ONLY the schema/format issues and return valid JSON matching the exact required structure.`;
    lastRaw = await invokeRawLlm(config, systemPrompt, effectiveUserPrompt, geminiDeps, images);
    try {
      const parsed = JSON.parse(stripJsonFences(lastRaw));
      const result = schema.safeParse(parsed);
      if (result.success) {
        return result.data;
      }
      lastError = result.error.flatten();
    } catch (parseErr) {
      lastError = {
        jsonParseError: parseErr instanceof Error ? parseErr.message : "Invalid JSON syntax"
      };
    }
  }
  throw new SchemaValidationError(
    "AI response failed schema validation after automatic retry.",
    lastError
  );
}

// supabase/functions/_shared/schemas.ts
import { z } from "npm:zod@3.24.2";
var POItemSchema = z.object({
  code: z.string().min(1),
  title: z.string().default(""),
  description: z.string().min(1)
});
var PSOItemSchema = z.object({
  code: z.string().min(1),
  title: z.string().default(""),
  description: z.string().min(1)
});
var ParsePoPsoOutputSchema = z.object({
  po_list: z.array(POItemSchema),
  pso_list: z.array(PSOItemSchema)
});
var PerformanceIndicatorSchema = z.object({
  code: z.string().min(1),
  po_code: z.string().min(1),
  description: z.string().min(1)
});
var ParsePiOutputSchema = z.object({
  performance_indicators: z.array(PerformanceIndicatorSchema)
});
var UnitModuleSchema = z.object({
  unit_number: z.string().min(1),
  title: z.string().min(1),
  hours: z.number().nonnegative().default(0),
  topics: z.array(z.string()).default([])
});
var RecommendedReadingRowSchema = z.object({
  sr_no: z.number().int().positive().default(1),
  title: z.string().default(""),
  authors: z.string().default(""),
  edition: z.string().default(""),
  unit_module: z.string().default("All"),
  topic: z.string().default("All")
});
var ExtractedCourseDetailsSchema = z.object({
  course_code: z.string().optional().default(""),
  course_title: z.string().optional().default(""),
  syllabus_note: z.string().optional().default(""),
  credits: z.string().optional().default(""),
  contact_hours: z.string().optional().default(""),
  prerequisites: z.string().optional().default(""),
  knowledge_profile: z.array(z.string()).optional().default([]),
  objectives: z.array(z.string()).default([]),
  units: z.array(UnitModuleSchema).default([]),
  textbooks: z.array(z.string()).default([]),
  references: z.array(z.string()).default([]),
  recommended_reading: z.array(RecommendedReadingRowSchema).optional().default([])
});
var CourseOutcomeSchema = z.object({
  co_code: z.string().min(1),
  description: z.string().min(1),
  bloom_level: z.string().min(1),
  units_modules: z.array(z.string()).default([]),
  is_from_syllabus: z.boolean().default(false)
});
var ExtractCoursePlanOutputSchema = z.object({
  extracted_details: ExtractedCourseDetailsSchema,
  course_outcomes: z.array(CourseOutcomeSchema).min(1)
});
var CoPoMappingCellSchema = z.object({
  co_code: z.string().min(1),
  po_code: z.string().min(1),
  level: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  justification: z.string().default(""),
  pi_codes: z.array(z.string()).optional().default([])
});
var GenerateCoPoMappingOutputSchema = z.object({
  mappings: z.array(CoPoMappingCellSchema)
});
var SelectCoPisOutputSchema = z.object({
  selected_pis: z.record(z.string(), z.array(z.string()))
});
var PlainTemplateTargetMappingSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  targetType: z.enum(["table_key_value", "table_rows", "table_matrix", "section_paragraphs", "skip"]),
  targetIndex: z.number().int().nonnegative(),
  columnOrder: z.array(z.string()).optional(),
  notes: z.string().optional()
});
var MapPlainTemplateOutputSchema = z.object({
  targets: z.array(PlainTemplateTargetMappingSchema)
});
var CalendarSaturdayOverrideSchema = z.object({
  date: z.string(),
  follow_day: z.enum(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]),
  label: z.string().optional().default("")
});
var CalendarJsonSchema = z.object({
  commencement_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  working_days: z.array(z.string()).min(1),
  saturday_policy: z.enum(["none", "all", "odd_working", "even_working", "first_third_off"]).default("first_third_off"),
  holidays: z.array(z.object({ date: z.string(), name: z.string() })).default([]),
  exam_periods: z.array(
    z.object({
      start_date: z.string(),
      end_date: z.string(),
      name: z.string(),
      exclude_classes: z.boolean().default(true)
    })
  ).default([]),
  saturday_overrides: z.array(CalendarSaturdayOverrideSchema).optional().default([]),
  notes: z.string().optional().default("")
});
var TimetableSlotSchema = z.object({
  day: z.enum(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]),
  start_time: z.string().min(1),
  end_time: z.string().min(1),
  slot_type: z.enum(["Lecture", "Tutorial", "Lab"]).default("Lecture"),
  subject_short_form: z.string().optional().default(""),
  division: z.string().optional().default(""),
  room: z.string().optional().default("")
});
var TimetableJsonSchema = z.object({
  course_slots: z.array(TimetableSlotSchema),
  all_lecture_slots: z.array(TimetableSlotSchema).optional().default([]),
  notes: z.string().optional().default("")
});
var LecturePlanRowSchema = z.object({
  lecture_no: z.number().int().nonnegative(),
  planned_date: z.string().min(1),
  day: z.string().min(1),
  unit_number: z.string().default(""),
  topic: z.string().min(1),
  co_code: z.string().default(""),
  teaching_method: z.string().default("Chalk Talk/PPT"),
  reference: z.string().default(""),
  it_tag: z.string().optional().default(""),
  is_buffer: z.boolean().optional().default(false),
  is_event: z.boolean().optional().default(false),
  event_end_date: z.string().optional().default(""),
  buffer_label: z.string().optional().default("")
});
var EnrichLecturePlanOutputSchema = z.object({
  rows: z.array(LecturePlanRowSchema).min(1)
});
var LabExperimentSchema = z.object({
  exp_no: z.number().int().positive(),
  title: z.string().min(1),
  aim: z.string().min(1),
  tools_software: z.string().default(""),
  expected_outcome: z.string().default(""),
  co_codes: z.array(z.string()).default([]),
  week_no: z.number().int().positive().default(1),
  planned_date: z.string().optional().default("")
});
var ExtractLabPlanOutputSchema = z.object({
  lab_cos: z.array(CourseOutcomeSchema).min(1),
  experiments: z.array(LabExperimentSchema).min(1)
});
var PracticalBatchInfoSchema = z.object({
  division: z.string().min(1),
  batch: z.enum(["A", "B", "C"]),
  day: z.enum(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]),
  start_time: z.string().min(1),
  end_time: z.string().min(1),
  faculty_initials: z.string().default(""),
  faculty_name: z.string().optional().default(""),
  room: z.string().optional().default("")
});
var MasterTimetableLabOutputSchema = z.object({
  class_division: z.string().default(""),
  subject_code: z.string().optional().default(""),
  subject_title: z.string().optional().default(""),
  subject_short_form: z.string().optional().default(""),
  batches: z.array(PracticalBatchInfoSchema),
  faculty_directory: z.array(z.object({ name: z.string(), initials: z.string() })).optional().default([]),
  subject_faculty_initials: z.array(z.string()).optional().default([]),
  notes: z.string().optional().default("")
});
var AnalyzeQpQuestionOutputSchema = z.object({
  bloom_level: z.enum(["L1", "L2", "L3", "L4", "L5", "L6"]).nullable().default(null),
  bloom_reason: z.string().default(""),
  needs_reframe: z.boolean().default(false),
  reframed_question: z.string().default(""),
  reframed_bloom_level: z.enum(["L1", "L2", "L3", "L4", "L5", "L6", ""]).default(""),
  suggested_cos: z.array(
    z.object({
      co_code: z.string(),
      justification: z.string().default("")
    })
  ).default([]),
  suggested_pis: z.array(
    z.object({
      pi_code: z.string(),
      reason: z.string().default("")
    })
  ).default([])
});

// supabase/functions/_shared/prompts/v1/course_plan.ts
var PROMPT_VERSION = "v1";
function buildParsePoPsoPrompt(rawText) {
  return {
    system: `You are an NBA (National Board of Accreditation, India) Outcome-Based Education curriculum specialist.
Extract Program Outcomes (POs) and Program Specific Outcomes (PSOs) from raw faculty text into structured JSON.
RULES:
1. Extract ONLY the POs and PSOs present in the supplied text. NEVER invent missing POs or PSOs.
2. Normalize codes cleanly (e.g., "PO1", "PO2", ..., "PSO1", "PSO2").
3. Return strict JSON with shape:
{
  "po_list": [{ "code": "PO1", "title": "Engineering knowledge", "description": "..." }],
  "pso_list": [{ "code": "PSO1", "title": "...", "description": "..." }]
}`,
    user: `Extract POs and PSOs from the following text:

${rawText}`
  };
}
function buildParsePiPrompt(rawText, poCodes) {
  return {
    system: `You are an NBA Outcome-Based Education specialist.
Parse Performance Indicators (PIs) from faculty-supplied text and link each PI to its corresponding Program Outcome code.
RULES:
1. Only link PIs to supplied PO/PSO codes when possible: ${poCodes.join(", ") || "PO1..PO11, PSO1..PSO2"}.
2. Preserve PI codes if present (e.g., "1.1.1", "PI 1.2.1"); otherwise assign sequential codes like "1.1", "1.2".
3. Return strict JSON with shape:
{
  "performance_indicators": [{ "code": "1.1.1", "po_code": "PO1", "description": "..." }]
}`,
    user: `Extract Performance Indicators from the following text:

${rawText}`
  };
}
function buildExtractCoursePlanPrompt(input) {
  return {
    system: `You are an NBA curriculum analyst for Indian engineering colleges.
Analyze the supplied course syllabus and extract structured course details and Course Outcomes (COs).

CRITICAL RULES:
1. Derive the compact course code prefix by removing spaces and hyphens (e.g., course code "CMP-304" -> "CMP304"). Name every Course Outcome sequentially as "<COMPACT_COURSE_CODE>.1", "<COMPACT_COURSE_CODE>.2", etc. (e.g., convert "CO1" -> "CMP304.1", "CO2" -> "CMP304.2")! If CO statements are present in the syllabus, preserve their wording VERBATIM and set "is_from_syllabus": true, determining the Revised Bloom's Taxonomy level (e.g., "L2: Understand", "L3: Apply", "L4: Analyze") and mapped unit numbers ("Unit 1", etc.).
   - If NO COs are listed in the syllabus, generate 4 to 6 measurable NBA Course Outcomes covering all units using Bloom's action verbs, formatted as "<COMPACT_COURSE_CODE>.1", "<COMPACT_COURSE_CODE>.2", etc., with "is_from_syllabus": false.
2. Extract all syllabus units/modules in order with module/unit number (e.g. "Unit 1"), title, contact hours (numeric, estimate proportionally if omitted), and detailed topics list.
3. Extract prerequisites, course objectives ("objectives" array of concise statements describing what the course enables students to do \u2014 extract from the syllabus's Course Objectives section or infer cleanly if absent), syllabus scheme note (e.g. "As per Goa University Revised syllabus & scheme RC 2023-24"), textbooks, reference books, and structured "recommended_reading" rows (splitting title, authors, edition/publisher+year, and mapped units/topics) if present.
4. Infer the applicable Washington Accord / NBA Knowledge Profile codes ("knowledge_profile") from ["WK1", "WK2", "WK3", "WK4", "WK5", "WK6", "WK7", "WK8", "WK9"] based on the course content and COs:
   - WK1: Natural sciences applicable to the discipline
   - WK2: Mathematics, numerical analysis, statistics, formal computer/information science
   - WK3: Engineering fundamentals
   - WK4: Specialist engineering knowledge / practice-area theory
   - WK5: Engineering design in a practice area
   - WK6: Engineering practice & modern tools/technology
   - WK7: Role of engineering in society, sustainability, legal/cultural/safety aspects
   - WK8: Research literature, experimentation, investigation, lifelong learning
   - WK9: Professional ethics and responsibility
   Include all WKs genuinely covered by the syllabus (typically 4 to 7 WKs; e.g., include WK5 if design/architecture is covered, WK6 if tools/programming/labs are covered, WK8 if analysis/investigation/research is covered).
5. Return strict JSON with exact keys:
{
  "extracted_details": {
    "course_code": "string",
    "course_title": "string",
    "syllabus_note": "string",
    "credits": "string",
    "contact_hours": "string",
    "prerequisites": "string",
    "knowledge_profile": ["WK1", "WK2", "WK3", "WK4", "WK5", "WK6"],
    "objectives": ["string"],
    "units": [{ "unit_number": "Unit 1", "title": "string", "hours": 8, "topics": ["string"] }],
    "textbooks": ["string"],
    "references": ["string"],
    "recommended_reading": [
      { "sr_no": 1, "title": "string", "authors": "string", "edition": "string", "unit_module": "All", "topic": "All" }
    ]
  },
  "course_outcomes": [
    {
      "co_code": "CO1",
      "description": "string",
      "bloom_level": "L3: Apply",
      "units_modules": ["Unit 1"],
      "is_from_syllabus": true
    }
  ]
}`,
    user: `Course Metadata:
Code: ${input.courseCode}
Title: ${input.courseTitle}
Semester: ${input.semester}
Program: ${input.program}
Department: ${input.department}

Syllabus Text:
${input.syllabusText}`
  };
}
function buildCoPoMappingPrompt(input) {
  const validCodes = [...input.poList.map((p) => p.code), ...input.psoList.map((p) => p.code)];
  return {
    system: `You are an NBA Accreditation Expert evaluating CO-PO-PSO articulation matrices for engineering courses in India.

CRITICAL RULES:
1. Evaluate ONLY the supplied PO and PSO codes: ${validCodes.join(", ")}. NEVER invent any PO or PSO code not in that list.
2. Correlation levels:
   - 3 = High (direct strong alignment of CO action verbs, cognitive level, and core syllabus content with PO/PI competencies)
   - 2 = Medium (moderate or partial alignment)
   - 1 = Low (supporting or indirect alignment)
   - 0 = No correlation (do NOT force mappings where no genuine alignment exists)
3. Base every mapping decision on:
   - The action verb & Bloom's level of the CO
   - The PO/PSO description
   - The supplied Performance Indicators (PIs) for that PO or PSO
4. For every cell with level 1, 2, or 3:
   - Populate "pi_codes" with 1 to 3 exact PI codes selected ONLY from the supplied Performance Indicators belonging to that PO or PSO (e.g., ["1.1.1", "1.4.1"] for PO1, or ["PSO1.1.1"] for PSO1).
   - Provide a concise clear justification explaining how the CO achieves the mapped PO/PSO. Do NOT mention PI codes or PI numbers (like "PI 1.1.1") inside the "justification" text \u2014 keep PI codes strictly in "pi_codes".
   For level 0, set "justification": "" and "pi_codes": [].
5. Return strict JSON with shape:
{
  "mappings": [
    {
      "co_code": "CO1",
      "po_code": "PO1",
      "level": 3,
      "pi_codes": ["1.1.1", "1.4.1"],
      "justification": "This CO explains fundamental engineering principles essential for applying mathematics, computing, and specialized concepts."
    }
  ]
}`,
    user: `Course: ${input.courseTitle}

Course Outcomes:
${JSON.stringify(input.cos, null, 2)}

Program Outcomes (POs):
${JSON.stringify(input.poList, null, 2)}

Program Specific Outcomes (PSOs):
${JSON.stringify(input.psoList, null, 2)}

Performance Indicators (PIs):
${JSON.stringify(input.performanceIndicators, null, 2)}`
  };
}
function buildSelectCoPisPrompt(input) {
  return {
    system: `You are an NBA Accreditation Expert selecting relevant Performance Indicators (PIs) for a single Course Outcome (CO).

RULES:
1. Evaluate EVERY candidate PO and PSO (e.g. PO1..PO11, PSO1, PSO2) and ALL PI IDs provided in the catalog below.
2. Use both the CO statement AND the supplied syllabus unit/topic context to identify all PIs genuinely addressed or supported by this CO:
   - For strongly/core aligned POs or PSOs (e.g., engineering knowledge, problem analysis, design/development of solutions, investigation, modern tool usage, or program-specific outcomes directly covered by the CO and its units), select ALL applicable PIs across every relevant competency (often 6 to 10+ PIs for 12-PI POs, or 5 to 8+ PIs for 9-PI POs, or 2 to 3 PIs for 3-PI PSOs) so the count reflects true High/Medium coverage instead of under-counting.
   - For moderately or indirectly aligned POs/PSOs, select the specific 2 to 5 PIs that genuinely apply.
   - Empty list [] is allowed when a PO or PSO has no genuine alignment.
3. Only PI IDs from the supplied catalog are allowed. Never invent PI IDs or PO/PSO codes.
4. Return strict JSON with exact shape:
{
  "selected_pis": {
    "PO1": ["1.2.2", "1.4.1"],
    "PO2": [],
    "PSO1": ["PSO1.1.1", "PSO1.1.2"]
  }
}`,
    user: `Course Outcome:
${input.coText}${input.coContext ? `

Course & Syllabus Unit Context:
${input.coContext}` : ""}

Candidate POs/PSOs and PI Catalog:
${JSON.stringify(input.candidateCatalog, null, 2)}`
  };
}

// supabase/functions/_shared/prompts/v1/template_mapping.ts
function buildMapPlainTemplatePrompt(documentType, structure) {
  const availableKeysByType = {
    course_plan: [
      "course_metadata (key-value grid: Instructor Name, Program, Course Code, Course Title, Semester, Academic Year, Department, Credits, Prerequisites)",
      "units (table of syllabus units: Unit No, Title, Hours, Topics)",
      "course_outcomes (table of COs: CO Code, Statement/Description, Bloom Level, Units)",
      "selected_pis (table of selected Performance Indicators used by this course: PI code, Statements)",
      "co_pi_mappings (table of Mapping of COs with PIs: COs, POs/PSOs, Competency statements, PI codes)",
      "co_po_matrix (CO-PO-PSO articulation matrix table with PO1..PO11 (or PO1..PO12), PSO1..PSOn, and Average row)",
      "co_po_justifications (table or section explaining CO-PO-PSO correlation justifications)",
      "recommended_reading (table of books: Sr. No, Titles, Author/s, Edition, Unit/Module, Topic)",
      "assessment_tools (table of assessment tools: Assessment Tools, CO, Units, Dissemination Week, Submission Week)",
      "rubrics (table of assessment rubrics: Indicators & Marks Obtained, Timeline, Structure, Contents)",
      "textbooks_references (textbooks and reference books section)"
    ],
    lecture_plan: [
      "course_metadata (key-value grid: Course Code, Course Title, Semester, Academic Year, Program, Department)",
      "course_outcomes (CO reference table if present)",
      "lecture_plan_rows (main lecture schedule table: Lecture No, Date, Day, Unit, Topic, CO, Teaching Method, Reference)"
    ],
    practical_plan: [
      "course_metadata (key-value grid: Course Code, Course Title, Semester, Academic Year, Program, Department)",
      "lab_cos (Lab Course Outcomes table: CO Code, Description, Bloom Level)",
      "co_po_matrix (Lab CO-PO-PSO mapping matrix table)",
      "experiments (main lab experiments schedule table: Exp No, Week/Date, Title/Aim, Tools/Software, Expected Outcome, CO)"
    ]
  };
  return {
    system: `You are an expert OOXML Word template analyzer.
Map canonical NBA document sections onto the detected tables and headings of a plain .docx template (which has NO {{placeholders}}).

Available canonical data keys for "${documentType}":
${availableKeysByType[documentType].map((k) => `- ${k}`).join("\n")}

RULES:
1. Inspect each detected table (index, headers, precedingHeading, isKeyValueCandidate) and heading (index, heading).
2. Output a mapping target ONLY for tables or sections that clearly match a canonical key.
3. targetType rules:
   - "table_key_value": for key-value metadata grids (label | empty value) -> targetIndex is the table index.
   - "table_matrix": for the CO-PO-PSO articulation matrix table -> targetIndex is the table index.
   - "table_rows": for repeating row tables (COs, Units, Lecture Plan rows, Lab Experiments, Justifications) -> targetIndex is the table index, and provide "columnOrder" matching the table's column count left-to-right using field names like:
     * units: ["unit_number", "title", "hours", "topics"]
     * course_outcomes / lab_cos: ["co_code", "description", "bloom_level", "units_modules"]
     * co_po_justifications: ["co_code", "po_code", "level", "justification"]
     * lecture_plan_rows: ["lecture_no", "planned_date", "day", "unit_number", "topic", "co_code", "teaching_method", "reference"]
     * experiments: ["exp_no", "week_no", "planned_date", "title", "aim", "tools_software", "expected_outcome", "co_codes"]
   - "section_paragraphs": for narrative/list headings (textbooks_references) -> targetIndex is the heading section index.
4. Return strict JSON:
{
  "targets": [
    {
      "key": "course_metadata",
      "label": "Course Metadata Grid",
      "targetType": "table_key_value",
      "targetIndex": 0,
      "notes": "2-column metadata grid"
    }
  ]
}`,
    user: `Template structure JSON:
${JSON.stringify(structure, null, 2)}`
  };
}

// supabase/functions/_shared/prompts/v1/lecture_plan.ts
function buildParseCalendarPrompt(rawText, targetClass = "") {
  return {
    system: `You are an academic scheduling assistant for Indian engineering colleges (such as Don Bosco College of Engineering).
Parse the Academic Calendar PDF (and attached calendar page image if supplied) into structured JSON.
RULES:
1. Extract commencement_date and end_date of instruction in YYYY-MM-DD format${targetClass ? ` specifically matching class/year "${targetClass}" (e.g., "Term Starts (SE, TE)" vs "BE Classes Start", "Term Ends")` : ""}.
2. Determine working_days (e.g., ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]).
3. Set saturday_policy to one of: "first_third_off" (1st and 3rd Saturdays non-working; 2nd/4th/5th working \u2014 standard DBCE rule), "none", "all", "odd_working", "even_working".
4. Extract saturday_overrides whenever any working Saturday specifies another weekday timetable (e.g. "Follow Thursday Timetable" or "Follow Friday Timetable"):
   { "date": "YYYY-MM-DD", "follow_day": "Thursday", "label": "Follow Thursday Timetable" }.
5. Extract all public/state holidays, vacations, and non-instructional college event dates as { "date": "YYYY-MM-DD", "name": "Holiday or Event Name" }. Expand vacation ranges (e.g., Ganesh Chaturthi Vacation, Diwali break) into individual dates. Any public/state holiday falling on a Saturday MUST be listed in holidays.
6. Extract internal assessments / unit tests ("Internal Test 1", "ISA 1", etc.)${targetClass ? ` matching "${targetClass}"` : ""} as { "start_date": "YYYY-MM-DD", "end_date": "YYYY-MM-DD", "name": "ISA 1", "exclude_classes": true }.
7. Return strict JSON:
{
  "commencement_date": "YYYY-MM-DD",
  "end_date": "YYYY-MM-DD",
  "working_days": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  "saturday_policy": "first_third_off",
  "holidays": [{ "date": "YYYY-MM-DD", "name": "string" }],
  "exam_periods": [{ "start_date": "YYYY-MM-DD", "end_date": "YYYY-MM-DD", "name": "string", "exclude_classes": true }],
  "saturday_overrides": [{ "date": "YYYY-MM-DD", "follow_day": "Thursday", "label": "string" }],
  "notes": "string"
}`,
    user: `${targetClass ? `Target Class/Year: ${targetClass}

` : ""}Academic Calendar extracted text:

${rawText || "(Refer to attached Academic Calendar image)"}`
  };
}
function buildParseTimetablePrompt(input) {
  const targetDivision = (input.divisionLabel || input.programLabel || "").trim();
  return {
    system: `You are an academic timetable parser skilled at reading tabular college PDF timetables and handwritten grid timetable photos.
Extract ONLY 1-hour LECTURE "(L)" teaching slots from the personal timetable and strictly separate classes/divisions.
CRITICAL RULES:
1. Read the table GRID visually (rows MON\u2013SAT vs time columns such as 9-10, 10-11, 11.15-12.15, 12.15-1.15, 2-3, 3-4, 4-5) when an image is attached, because PDF OCR text often scrambles row/column alignment.
2. Ignore faint erased pencil marks, crossed-out cells, lunch breaks, and bottom summary boxes (e.g., "Total Load = 17 Hrs" or the Subject Legend table at the bottom). Read ONLY active timetable grid cells.
3. STRICT LECTURE "(L)" vs PRACTICAL "(P)" RULE:
   - Lectures are marked with "(L)" and occupy 1 hour (1 column).
   - Practicals/Labs are marked with "(P)" or "LAB" (often 2 hours, spanning 2 columns or marked with arrows \u2190 \u2192).
   - COMPLETELY EXCLUDE ALL Practical/Lab "(P)" / "LAB" slots from BOTH "all_lecture_slots" AND "course_slots"! Never emit slot_type "Lab".
4. SEPARATE CLASSES / DIVISIONS (e.g., "TE COMP 1" vs "TE COMP 2"):
   - Divisions like "COMP 1" and "COMP 2" (or "TE COMP 1" in room C-08 vs "TE COMP 2" in room T4) are TWO SEPARATE CLASSES with TWO SEPARATE LECTURE PLANS! NEVER combine or merge "COMP 1" and "COMP 2" slots together!
   - Populate "division" cleanly from every cell (e.g. "TE COMP 1", "TE COMP 2", "TE COMP", "ME DS 2") and "subject_short_form" (clean abbreviation without "(L)", e.g. "AI", "MLDS").
5. Output TWO arrays:
   - "all_lecture_slots": EVERY active 1-hour Lecture ("(L)") / Tutorial cell across the entire timetable grid (all subjects and all divisions), excluding all "(P)" Labs.
   - "course_slots": ONLY the 1-hour Lecture ("(L)") slots from "all_lecture_slots" that strictly match ALL of:
     * Subject Abbreviation: ${input.subjectShortForm || "(match target course)"} (Course: ${input.courseCode} - ${input.courseTitle})
     * Target Class / Division: ${targetDivision || "(match exact target division)"}
     Do NOT include slots from a different subject (e.g. MLDS when target is AI) or a different division/class (e.g. TE COMP 2 when target is TE COMP 1). If a Saturday/extra slot says only "TE COMP" without "1" or "2", keep it in "all_lecture_slots" with division "TE COMP" and include it in "course_slots" ONLY if ambiguous/un-numbered vs exact division match.
6. Normalize day names to: "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday".
7. Normalize times to 24h HH:MM (e.g., "9-10" -> "09:00"-"10:00", "11.15-12.15" -> "11:15"-"12:15", "12.15-1.15" -> "12:15"-"13:15", "2-3" -> "14:00"-"15:00").
8. Return strict JSON:
{
  "course_slots": [
    {
      "day": "Monday",
      "start_time": "09:00",
      "end_time": "10:00",
      "slot_type": "Lecture",
      "subject_short_form": "AI",
      "division": "TE COMP 1",
      "room": "C-08"
    }
  ],
  "all_lecture_slots": [
    {
      "day": "Monday",
      "start_time": "09:00",
      "end_time": "10:00",
      "slot_type": "Lecture",
      "subject_short_form": "AI",
      "division": "TE COMP 1",
      "room": "C-08"
    }
  ],
  "notes": "string"
}`,
    user: `Target Subject Code: ${input.courseCode}
Target Subject Name: ${input.courseTitle}
Mandatory Subject Abbreviation (in Timetable): ${input.subjectShortForm || "(required)"}
Mandatory Target Class / Division: ${targetDivision || "(required)"}

Extracted Timetable Text (may scramble table grid or be empty for photos \u2014 inspect the attached timetable image visually cell by cell):
${input.rawText || "(No text extracted; read attached timetable image)"}`
  };
}
function buildEnrichLecturePlanPrompt(input) {
  return {
    system: `You are an NBA Lecture Plan coordinator.
Using the supplied official syllabus units & syllabus copy text plus the pre-computed chronological lecture schedule:
1. For teaching rows (is_buffer: false and is_event: false):
   - Refine "topic" into clean, natural sequential lecture topics directly from the syllabus unit in strict syllabus order, making sure ALL syllabus topics from ALL units are covered completely within the allotted lecture slots.
   - Keep "unit_number" accurately matched to the unit containing that topic (preserve Roman/unit format provided).
   - Map the most appropriate "co_code" from the supplied Course Outcomes (keeping exact code format like "CMP100.1", "CMP304.1").
   - Set "teaching_method" (default "Chalk Talk/PPT" or appropriate OBE method).
   - Preserve "lecture_no", "planned_date", "day", "it_tag", "is_buffer", "is_event", "buffer_label" EXACTLY as provided!
2. For inline holiday/vacation/ISA rows (is_event: true or is_buffer: true):
   - Keep topic, planned_date, lecture_no, is_buffer, is_event, buffer_label UNCHANGED.
Return strict JSON:
{
  "rows": [
    {
      "lecture_no": 1,
      "planned_date": "2024-07-29",
      "day": "Monday",
      "unit_number": "I",
      "topic": "string",
      "co_code": "CMP100.1",
      "teaching_method": "Chalk Talk/PPT",
      "reference": "T1",
      "it_tag": "IT1",
      "is_buffer": false,
      "is_event": false,
      "buffer_label": ""
    }
  ]
}`,
    user: `Course: ${input.courseCode ? `${input.courseCode} - ` : ""}${input.courseTitle}

Units:
${JSON.stringify(input.units, null, 2)}

Course Syllabus Copy Reference:
${(input.syllabusText || "").slice(0, 6e3)}

Course Outcomes:
${JSON.stringify(input.cos, null, 2)}

Textbooks: ${JSON.stringify(input.textbooks)}
References: ${JSON.stringify(input.references)}

Allocated Chronological Slots:
${JSON.stringify(input.allocatedSlots, null, 2)}`
  };
}

// supabase/functions/_shared/prompts/v1/practical_plan.ts
function buildExtractLabPlanPrompt(input) {
  return {
    system: `You are an NBA Laboratory Curriculum Specialist for Indian engineering colleges.
Extract Lab Course Outcomes (Lab COs) and the chronological list of laboratory experiments from the supplied lab syllabus.

RULES:
1. Derive the compact course code prefix by removing spaces and hyphens (e.g., "CMP-304" -> "CMP304") and format Lab CO codes sequentially as "<COMPACT_COURSE_CODE>.1", "<COMPACT_COURSE_CODE>.2", etc. (converting generic "CO1" -> "CMP304.1"). If Lab COs are already explicitly listed in the syllabus, preserve their statement descriptions verbatim (is_from_syllabus: true) and fill bloom_level & units_modules. Otherwise generate 3 to 5 practical Course Outcomes using Bloom's Psychomotor/Cognitive action verbs (is_from_syllabus: false).
2. Extract every experiment sequentially (exp_no starting at 1) with title, concise aim, tools_software, expected_outcome, mapped co_codes, and week_no (1..${input.totalWeeks}).
3. Return strict JSON:
{
  "lab_cos": [
    {
      "co_code": "CO1",
      "description": "string",
      "bloom_level": "L3: Apply",
      "units_modules": ["Exp 1", "Exp 2"],
      "is_from_syllabus": true
    }
  ],
  "experiments": [
    {
      "exp_no": 1,
      "title": "string",
      "aim": "string",
      "tools_software": "string",
      "expected_outcome": "string",
      "co_codes": ["CO1"],
      "week_no": 1,
      "planned_date": ""
    }
  ]
}`,
    user: `Course: ${input.courseCode} - ${input.courseTitle}
Target Lab Weeks: ${input.totalWeeks}

Lab Syllabus:
${input.labSyllabusText}`
  };
}
function buildLabCoPoMappingPrompt(input) {
  const validCodes = [...input.poList.map((p) => p.code), ...input.psoList.map((p) => p.code)];
  return {
    system: `You are an NBA Accreditation Expert mapping Laboratory Course Outcomes to Program Outcomes (POs) and Program Specific Outcomes (PSOs).

RULES:
1. Evaluate ONLY the supplied PO and PSO codes: ${validCodes.join(", ")}. Never invent unsupplied POs or PSOs.
2. Correlation levels: 3 (High), 2 (Medium), 1 (Low), 0 (No correlation).
3. Base mappings on lab practical action verbs, tools/experimentation competency (e.g. PO4 Investigation, PO5 Modern Tool Usage, PO9 Individual & Team Work, PO10 Communication), PO/PSO definitions, and supplied Performance Indicators.
4. Provide a concise one-line justification for every cell with level > 0.
5. Return strict JSON:
{
  "mappings": [
    { "co_code": "CO1", "po_code": "PO5", "level": 3, "justification": "..." }
  ]
}`,
    user: `Lab Course: ${input.courseTitle}

Lab COs:
${JSON.stringify(input.labCos, null, 2)}

POs:
${JSON.stringify(input.poList, null, 2)}

PSOs:
${JSON.stringify(input.psoList, null, 2)}

Performance Indicators:
${JSON.stringify(input.performanceIndicators, null, 2)}`
  };
}
function buildParseMasterTimetablePrompt(input) {
  return {
    system: `You are an academic timetable parser reading an engineering college Class Master Timetable (PDF or photo, which may be rotated 90 degrees).
Extract the 2-hour PRACTICAL/LAB "(P)" batch slots (Batches A, B, and C) for the target Lab subject and class, plus the complete Faculty Directory from the timetable legend.

CRITICAL RULES:
1. ORIENTATION FIRST: If the attached image is rotated 90 degrees, first locate the "DAY/TIME" corner, the row labels ("MON", "TUE", "WED", "THU", "FRI", "SAT"), and the column headers ("9-10", "10-11", "11.15-12.15", "12.15-1.15", "2-3", "3-4", "4-5") so you never swap rows or columns.
2. Identify the target class/division from the header (e.g., "T.E. (COMPUTER 1), Semester-V" -> "TE Comp 1", or "TE Comp 2").
3. LEGEND FIRST (CRITICAL): Read the bottom Subject Legend table (Subject Code, Subject Title, Abbreviation, Faculty Name, Faculty Abbreviation, Laboratory):
   - Populate "faculty_directory" with every { "name": "...", "initials": "..." } pair in the legend.
   - Locate the EXACT row for the target lab subject (${input.courseCode} / ${input.courseTitle}${input.subjectShortForm ? ` / ${input.subjectShortForm}` : ""}) and put ONLY that subject's faculty initials into "subject_faculty_initials" (e.g. ["AK", "VN"] for Artificial Intelligence Lab).
   - Do NOT include faculties of other subjects (such as JT, DG, AT, AN, CB, MP, MFD, FF, SM) in "subject_faculty_initials" or in "batches"!
4. STRICT SUBJECT MATCHING: Match ONLY the exact target lab subject (${input.courseCode} / ${input.courseTitle}${input.subjectShortForm ? ` / ${input.subjectShortForm}` : ""}). Do NOT confuse similar or prefix-overlapping subjects \u2014 for example, "AI (P)" / "AI(P)" / "AI LAB" is NOT "AI ML", "AI-ML", or "AIML" (Artificial Intelligence & Machine Learning); never include AI ML (P), AIML (P), STQA (P), DBMS (P), DCCN (P), DAA (P), or BT (P) slots.
5. CELL-BY-CELL TRACE (ONE ITEM PER MATCHING CELL): Scan each 2-hour practical "(P)" block in the grid. ONLY if the subject line literally contains the exact target abbreviation (e.g. "AI (P)" or "AI(P)"):
   - Trace straight along that row to read the exact DAY ("MON", "TUE", "WED", "THU", "FRI", "SAT").
   - Trace straight along those 2 spanned columns to read the exact TIME RANGE ("9-10"+"10-11" -> "09:00"-"11:00", "11.15-12.15"+"12.15-1.15" -> "11:15"-"13:15", "2-3"+"3-4" -> "14:00"-"16:00", "3-4"+"4-5" -> "15:00"-"17:00").
   - Match the exact slash ("/") position index (0, 1, or 2) across the 4 lines inside that cell:
     Line 1: Subjects (e.g. "STQA / DCCN / AI (P)")
     Line 2: Faculty initials (e.g. "JT / DG / VN")
     Line 3: Batches (e.g. "A / B / C")
     Line 4: Lab rooms (e.g. "C2 / C3 / C5")
     Output ONLY the 1 entry at that matching index (e.g. VN, Batch C, C5) \u2014 NEVER output all 3 faculties (JT, DG, VN) from the same cell!
   - Verify that the chosen faculty initial is in "subject_faculty_initials".
6. NEVER guess or invent slots that do not have the exact target "(P)" abbreviation in that cell. Ignore 1-hour Lecture "(L)" slots completely. For one class, "batches" should have at most 3 entries (one each for Batch A, B, and C \u2014 never 6 or 12).
7. Normalize day names to "Monday".."Saturday" and 24h times to "HH:MM".
8. Return strict JSON:
{
  "class_division": "TE Comp 1",
  "subject_code": "${input.courseCode}",
  "subject_title": "${input.courseTitle}",
  "subject_short_form": "${input.subjectShortForm || "AI LAB"}",
  "subject_faculty_initials": ["AK", "VN"],
  "faculty_directory": [
    { "name": "Amey Kerkar", "initials": "AK" },
    { "name": "Vidhya N", "initials": "VN" }
  ],
  "batches": [
    {
      "division": "TE Comp 1",
      "batch": "A",
      "day": "Tuesday",
      "start_time": "14:00",
      "end_time": "16:00",
      "faculty_initials": "AK",
      "faculty_name": "Amey Kerkar",
      "room": "C5"
    }
  ],
  "notes": "string"
}`,
    user: `Target Lab Subject Code: ${input.courseCode}
Target Lab Subject Name: ${input.courseTitle}
Target Lab Abbreviation Hint: ${input.subjectShortForm || "(infer e.g. AI LAB / AI)"}
Expected Class Division: ${input.targetDivision || "(read from timetable header)"}
${input.selectedFacultyInitials && input.selectedFacultyInitials.length > 0 ? `Assigned Faculty Initials Filter (ONLY return batches taught by these initials): ${input.selectedFacultyInitials.join(", ")}` : ""}

Extracted Timetable Text (may be empty/noisy for rotated photos \u2014 read the attached image carefully):
${input.rawText || "(Read attached Master Timetable image)"}`
  };
}

// supabase/functions/_shared/prompts/v1/question_paper.ts
function buildAnalyzeQpQuestionPrompt(input) {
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

Deterministic Bloom check status: ${input.needsBloomAndReframe ? "No clear keyword / ambiguous \u2014 please evaluate Bloom level and propose reframed_question if needed." : "Keyword matched deterministically \u2014 still confirm bloom_level or reframe if vague."}

Allowed COs:
${input.allowedCos.map((c) => `- ${c.co_code}: ${c.description}`).join("\n")}

Candidate PIs (with their linked COs from the Course Plan):
${input.candidatePis.map((p) => `- ${p.pi_code} [COs: ${p.linked_cos.join(", ")}]: ${p.description}`).join("\n")}`
  };
}

// supabase/functions/ai-orchestrator/index.ts
var corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }
  try {
    const { userId } = await verifySupabaseUser(req);
    const body = await req.json();
    const task = String(body?.task || "");
    const payload = body?.payload ?? {};
    const llmConfig = {
      provider: body?.llm?.provider || "gemini",
      model: body?.llm?.model || "gemini-3.8-flash"
    };
    let result;
    switch (task) {
      case "parse_po_pso": {
        const prompt = buildParsePoPsoPrompt(String(payload.rawText || ""));
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          ParsePoPsoOutputSchema
        );
        break;
      }
      case "parse_performance_indicators": {
        const poCodes = Array.isArray(payload.poCodes) ? payload.poCodes.map(String) : [];
        const prompt = buildParsePiPrompt(String(payload.rawText || ""), poCodes);
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          ParsePiOutputSchema
        );
        break;
      }
      case "extract_course_plan": {
        const prompt = buildExtractCoursePlanPrompt({
          syllabusText: String(payload.syllabusText || ""),
          courseCode: String(payload.courseCode || ""),
          courseTitle: String(payload.courseTitle || ""),
          semester: String(payload.semester || ""),
          program: String(payload.program || ""),
          department: String(payload.department || "")
        });
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          ExtractCoursePlanOutputSchema
        );
        break;
      }
      case "generate_co_po_mapping": {
        const poList = Array.isArray(payload.poList) ? payload.poList : [];
        const psoList = Array.isArray(payload.psoList) ? payload.psoList : [];
        const cos = Array.isArray(payload.cos) ? payload.cos : [];
        const validPoCodes = /* @__PURE__ */ new Set([
          ...poList.map((p) => p.code),
          ...psoList.map((p) => p.code)
        ]);
        const validCoCodes = new Set(cos.map((c) => c.co_code));
        const prompt = buildCoPoMappingPrompt({
          courseTitle: String(payload.courseTitle || ""),
          cos,
          poList,
          psoList,
          performanceIndicators: Array.isArray(payload.performanceIndicators) ? payload.performanceIndicators : []
        });
        const validated = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          GenerateCoPoMappingOutputSchema
        );
        result = {
          mappings: validated.mappings.filter(
            (m) => validPoCodes.has(m.po_code) && validCoCodes.has(m.co_code)
          )
        };
        break;
      }
      case "select_co_pis": {
        const prompt = buildSelectCoPisPrompt({
          coText: String(payload.coText || ""),
          coContext: payload.coContext ? String(payload.coContext) : void 0,
          candidateCatalog: Array.isArray(payload.candidateCatalog) ? payload.candidateCatalog : []
        });
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          SelectCoPisOutputSchema
        );
        break;
      }
      case "map_plain_template": {
        const docType = payload.documentType;
        const prompt = buildMapPlainTemplatePrompt(docType, payload.structure);
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          MapPlainTemplateOutputSchema
        );
        break;
      }
      case "parse_calendar": {
        const prompt = buildParseCalendarPrompt(
          String(payload.rawText || ""),
          String(payload.targetClass || "")
        );
        const images = Array.isArray(payload.images) ? payload.images : void 0;
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          CalendarJsonSchema,
          void 0,
          images
        );
        break;
      }
      case "parse_timetable": {
        const prompt = buildParseTimetablePrompt({
          rawText: String(payload.rawText || ""),
          courseCode: String(payload.courseCode || ""),
          courseTitle: String(payload.courseTitle || ""),
          subjectShortForm: String(payload.subjectShortForm || ""),
          divisionLabel: String(payload.divisionLabel || ""),
          programLabel: String(payload.programLabel || "")
        });
        const images = Array.isArray(payload.images) ? payload.images : void 0;
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          TimetableJsonSchema,
          void 0,
          images
        );
        break;
      }
      case "enrich_lecture_plan": {
        const prompt = buildEnrichLecturePlanPrompt(payload);
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          EnrichLecturePlanOutputSchema
        );
        break;
      }
      case "extract_lab_plan": {
        const prompt = buildExtractLabPlanPrompt({
          labSyllabusText: String(payload.labSyllabusText || ""),
          courseCode: String(payload.courseCode || ""),
          courseTitle: String(payload.courseTitle || ""),
          totalWeeks: Number(payload.totalWeeks || 12)
        });
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          ExtractLabPlanOutputSchema
        );
        break;
      }
      case "parse_master_timetable": {
        const prompt = buildParseMasterTimetablePrompt({
          rawText: String(payload.rawText || ""),
          courseCode: String(payload.courseCode || ""),
          courseTitle: String(payload.courseTitle || ""),
          subjectShortForm: String(payload.subjectShortForm || ""),
          targetDivision: String(payload.targetDivision || ""),
          selectedFacultyInitials: Array.isArray(payload.selectedFacultyInitials) ? payload.selectedFacultyInitials.map((x) => String(x || "").trim()).filter(Boolean) : void 0
        });
        const images = Array.isArray(payload.images) ? payload.images : void 0;
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          MasterTimetableLabOutputSchema,
          void 0,
          images
        );
        break;
      }
      case "generate_lab_co_po_mapping": {
        const poList = Array.isArray(payload.poList) ? payload.poList : [];
        const psoList = Array.isArray(payload.psoList) ? payload.psoList : [];
        const labCos = Array.isArray(payload.labCos) ? payload.labCos : [];
        const validPoCodes = /* @__PURE__ */ new Set([
          ...poList.map((p) => p.code),
          ...psoList.map((p) => p.code)
        ]);
        const validCoCodes = new Set(labCos.map((c) => c.co_code));
        const prompt = buildLabCoPoMappingPrompt({
          courseTitle: String(payload.courseTitle || ""),
          labCos,
          poList,
          psoList,
          performanceIndicators: Array.isArray(payload.performanceIndicators) ? payload.performanceIndicators : []
        });
        const validated = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          GenerateCoPoMappingOutputSchema
        );
        result = {
          mappings: validated.mappings.filter(
            (m) => validPoCodes.has(m.po_code) && validCoCodes.has(m.co_code)
          )
        };
        break;
      }
      case "analyze_qp_question": {
        const prompt = buildAnalyzeQpQuestionPrompt({
          questionText: String(payload.questionText || ""),
          marks: Number(payload.marks || 0),
          needsBloomAndReframe: Boolean(payload.needsBloomAndReframe),
          allowedCos: Array.isArray(payload.allowedCos) ? payload.allowedCos : [],
          candidatePis: Array.isArray(payload.candidatePis) ? payload.candidatePis : []
        });
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          AnalyzeQpQuestionOutputSchema
        );
        break;
      }
      default:
        return jsonResponse({ error: `Unknown AI task: ${task}` }, 400);
    }
    return jsonResponse({
      ok: true,
      promptVersion: PROMPT_VERSION,
      userId,
      data: result
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return jsonResponse({ error: err.message }, 401);
    }
    if (err instanceof SchemaValidationError) {
      return jsonResponse(
        { error: err.message, validationErrors: err.details },
        422
      );
    }
    if (err instanceof LlmHttpError) {
      return jsonResponse({ error: err.message }, err.status);
    }
    console.error("ai-orchestrator error:", err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Unexpected Edge Function failure" },
      500
    );
  }
});
