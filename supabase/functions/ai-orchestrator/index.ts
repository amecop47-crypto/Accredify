import { AuthError, verifySupabaseUser } from '../_shared/auth.ts'
import {
  generateValidatedJson,
  LlmHttpError,
  SchemaValidationError,
  type LlmConfig
} from '../_shared/llm.ts'
import {
  AnalyzeQpQuestionOutputSchema,
  CalendarJsonSchema,
  EnrichLecturePlanOutputSchema,
  ExtractCoursePlanOutputSchema,
  ExtractLabPlanOutputSchema,
  GenerateCoPoMappingOutputSchema,
  MapPlainTemplateOutputSchema,
  MasterTimetableLabOutputSchema,
  ParsePiOutputSchema,
  ParsePoPsoOutputSchema,
  SelectCoPisOutputSchema,
  TimetableJsonSchema
} from '../_shared/schemas.ts'
import {
  buildCoPoMappingPrompt,
  buildExtractCoursePlanPrompt,
  buildParsePiPrompt,
  buildParsePoPsoPrompt,
  buildSelectCoPisPrompt,
  PROMPT_VERSION
} from '../_shared/prompts/v1/course_plan.ts'
import { buildMapPlainTemplatePrompt } from '../_shared/prompts/v1/template_mapping.ts'
import {
  buildEnrichLecturePlanPrompt,
  buildParseCalendarPrompt,
  buildParseTimetablePrompt
} from '../_shared/prompts/v1/lecture_plan.ts'
import {
  buildExtractLabPlanPrompt,
  buildLabCoPoMappingPrompt,
  buildParseMasterTimetablePrompt
} from '../_shared/prompts/v1/practical_plan.ts'
import { buildAnalyzeQpQuestionPrompt } from '../_shared/prompts/v1/question_paper.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405)
  }

  try {
    const { userId } = await verifySupabaseUser(req)
    const body = await req.json()
    const task = String(body?.task || '')
    const payload = body?.payload ?? {}
    const llmConfig: LlmConfig = {
      provider: body?.llm?.provider || 'gemini',
      model: body?.llm?.model || 'gemini-3.8-flash'
    }

    let result: unknown

    switch (task) {
      case 'parse_po_pso': {
        const prompt = buildParsePoPsoPrompt(String(payload.rawText || ''))
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          ParsePoPsoOutputSchema
        )
        break
      }

      case 'parse_performance_indicators': {
        const poCodes = Array.isArray(payload.poCodes) ? payload.poCodes.map(String) : []
        const prompt = buildParsePiPrompt(String(payload.rawText || ''), poCodes)
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          ParsePiOutputSchema
        )
        break
      }

      case 'extract_course_plan': {
        const prompt = buildExtractCoursePlanPrompt({
          syllabusText: String(payload.syllabusText || ''),
          courseCode: String(payload.courseCode || ''),
          courseTitle: String(payload.courseTitle || ''),
          semester: String(payload.semester || ''),
          program: String(payload.program || ''),
          department: String(payload.department || '')
        })
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          ExtractCoursePlanOutputSchema
        )
        break
      }

      case 'generate_co_po_mapping': {
        const poList = Array.isArray(payload.poList) ? payload.poList : []
        const psoList = Array.isArray(payload.psoList) ? payload.psoList : []
        const cos = Array.isArray(payload.cos) ? payload.cos : []
        const validPoCodes = new Set([
          ...poList.map((p: { code: string }) => p.code),
          ...psoList.map((p: { code: string }) => p.code)
        ])
        const validCoCodes = new Set(cos.map((c: { co_code: string }) => c.co_code))

        const prompt = buildCoPoMappingPrompt({
          courseTitle: String(payload.courseTitle || ''),
          cos,
          poList,
          psoList,
          performanceIndicators: Array.isArray(payload.performanceIndicators)
            ? payload.performanceIndicators
            : []
        })

        const validated = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          GenerateCoPoMappingOutputSchema
        )

        // Enforce strict invariant: never return invented PO/PSO or CO codes
        result = {
          mappings: validated.mappings.filter(
            (m) => validPoCodes.has(m.po_code) && validCoCodes.has(m.co_code)
          )
        }
        break
      }

      case 'select_co_pis': {
        const prompt = buildSelectCoPisPrompt({
          coText: String(payload.coText || ''),
          coContext: payload.coContext ? String(payload.coContext) : undefined,
          candidateCatalog: Array.isArray(payload.candidateCatalog)
            ? payload.candidateCatalog
            : []
        })
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          SelectCoPisOutputSchema
        )
        break
      }

      case 'map_plain_template': {
        const docType = payload.documentType as 'course_plan' | 'lecture_plan' | 'practical_plan'
        const prompt = buildMapPlainTemplatePrompt(docType, payload.structure)
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          MapPlainTemplateOutputSchema
        )
        break
      }

      case 'parse_calendar': {
        const prompt = buildParseCalendarPrompt(
          String(payload.rawText || ''),
          String(payload.targetClass || '')
        )
        const images = Array.isArray(payload.images) ? payload.images : undefined
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          CalendarJsonSchema,
          undefined,
          images
        )
        break
      }

      case 'parse_timetable': {
        const prompt = buildParseTimetablePrompt({
          rawText: String(payload.rawText || ''),
          courseCode: String(payload.courseCode || ''),
          courseTitle: String(payload.courseTitle || ''),
          subjectShortForm: String(payload.subjectShortForm || ''),
          divisionLabel: String(payload.divisionLabel || ''),
          programLabel: String(payload.programLabel || '')
        })
        const images = Array.isArray(payload.images) ? payload.images : undefined
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          TimetableJsonSchema,
          undefined,
          images
        )
        break
      }

      case 'enrich_lecture_plan': {
        const prompt = buildEnrichLecturePlanPrompt(payload)
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          EnrichLecturePlanOutputSchema
        )
        break
      }

      case 'extract_lab_plan': {
        const prompt = buildExtractLabPlanPrompt({
          labSyllabusText: String(payload.labSyllabusText || ''),
          courseCode: String(payload.courseCode || ''),
          courseTitle: String(payload.courseTitle || ''),
          totalWeeks: Number(payload.totalWeeks || 12)
        })
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          ExtractLabPlanOutputSchema
        )
        break
      }

      case 'parse_master_timetable': {
        const prompt = buildParseMasterTimetablePrompt({
          rawText: String(payload.rawText || ''),
          courseCode: String(payload.courseCode || ''),
          courseTitle: String(payload.courseTitle || ''),
          subjectShortForm: String(payload.subjectShortForm || ''),
          targetDivision: String(payload.targetDivision || ''),
          selectedFacultyInitials: Array.isArray(payload.selectedFacultyInitials)
            ? payload.selectedFacultyInitials.map((x: unknown) => String(x || '').trim()).filter(Boolean)
            : undefined
        })
        const images = Array.isArray(payload.images) ? payload.images : undefined
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          MasterTimetableLabOutputSchema,
          undefined,
          images
        )
        break
      }

      case 'generate_lab_co_po_mapping': {
        const poList = Array.isArray(payload.poList) ? payload.poList : []
        const psoList = Array.isArray(payload.psoList) ? payload.psoList : []
        const labCos = Array.isArray(payload.labCos) ? payload.labCos : []
        const validPoCodes = new Set([
          ...poList.map((p: { code: string }) => p.code),
          ...psoList.map((p: { code: string }) => p.code)
        ])
        const validCoCodes = new Set(labCos.map((c: { co_code: string }) => c.co_code))

        const prompt = buildLabCoPoMappingPrompt({
          courseTitle: String(payload.courseTitle || ''),
          labCos,
          poList,
          psoList,
          performanceIndicators: Array.isArray(payload.performanceIndicators)
            ? payload.performanceIndicators
            : []
        })

        const validated = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          GenerateCoPoMappingOutputSchema
        )

        result = {
          mappings: validated.mappings.filter(
            (m) => validPoCodes.has(m.po_code) && validCoCodes.has(m.co_code)
          )
        }
        break
      }

      case 'analyze_qp_question': {
        const prompt = buildAnalyzeQpQuestionPrompt({
          questionText: String(payload.questionText || ''),
          marks: Number(payload.marks || 0),
          needsBloomAndReframe: Boolean(payload.needsBloomAndReframe),
          allowedCos: Array.isArray(payload.allowedCos) ? payload.allowedCos : [],
          candidatePis: Array.isArray(payload.candidatePis) ? payload.candidatePis : []
        })
        result = await generateValidatedJson(
          llmConfig,
          prompt.system,
          prompt.user,
          AnalyzeQpQuestionOutputSchema
        )
        break
      }

      default:
        return jsonResponse({ error: `Unknown AI task: ${task}` }, 400)
    }

    return jsonResponse({
      ok: true,
      promptVersion: PROMPT_VERSION,
      userId,
      data: result
    })
  } catch (err) {
    if (err instanceof AuthError) {
      return jsonResponse({ error: err.message }, 401)
    }
    if (err instanceof SchemaValidationError) {
      return jsonResponse(
        { error: err.message, validationErrors: err.details },
        422
      )
    }
    if (err instanceof LlmHttpError) {
      return jsonResponse({ error: err.message }, err.status)
    }
    console.error('ai-orchestrator error:', err)
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected Edge Function failure' },
      500
    )
  }
})
