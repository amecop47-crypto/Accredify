import type { SupabaseClient } from '@supabase/supabase-js'
import type { QuestionPaperState } from '@/components/phase2/QuestionPaperGenerator'

export interface SavedQpVersion {
  id: string
  courseKey: string
  version: number
  createdAt: string
  docCode: string
  instructions: string
  state: QuestionPaperState
  qpStoragePath?: string
  valStoragePath?: string
}

const STORAGE_PREFIX = 'accredify_qp_versions_v1_'

export function buildQpCourseKey(courseId: string | undefined, subjectCode: string): string {
  const raw = (courseId || subjectCode || 'default').trim()
  return raw.replace(/[^A-Za-z0-9_-]+/g, '_')
}

export function loadSavedQpVersions(courseKey: string): SavedQpVersion[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${courseKey}`)
    if (!raw) return []
    const parsed = JSON.parse(raw) as SavedQpVersion[]
    if (!Array.isArray(parsed)) return []
    return parsed.sort((a, b) => b.version - a.version)
  } catch {
    return []
  }
}

function persistSavedQpVersions(courseKey: string, versions: SavedQpVersion[]): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${courseKey}`, JSON.stringify(versions))
  } catch {
    // Ignore storage quota errors
  }
}

export async function saveNewQpVersion(params: {
  supabase: SupabaseClient
  courseKey: string
  state: QuestionPaperState
  docCode: string
  instructions: string
  qpBytes: Uint8Array
  valBytes: Uint8Array
}): Promise<SavedQpVersion[]> {
  const { supabase, courseKey, state, docCode, instructions, qpBytes, valBytes } = params
  const existing = loadSavedQpVersions(courseKey)
  const nextVersion = (existing[0]?.version ?? 0) + 1
  const id = `${courseKey}_v${nextVersion}_${Date.now()}`

  let qpStoragePath: string | undefined
  let valStoragePath: string | undefined

  try {
    const {
      data: { user }
    } = await supabase.auth.getUser()
    if (user?.id) {
      const basePath = `${user.id}/${courseKey}/isa${state.paperDetails.isaNumber}`
      const qpPath = `${basePath}_question_paper_v${nextVersion}.docx`
      const valPath = `${basePath}_validation_v${nextVersion}.docx`

      const [qpUp, valUp] = await Promise.all([
        supabase.storage.from('generated').upload(qpPath, qpBytes, {
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          upsert: true
        }),
        supabase.storage.from('generated').upload(valPath, valBytes, {
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          upsert: true
        })
      ])
      if (!qpUp.error) qpStoragePath = qpPath
      if (!valUp.error) valStoragePath = valPath
    }
  } catch {
    // Cloud storage upload is best-effort; local version list always persists
  }

  const newEntry: SavedQpVersion = {
    id,
    courseKey,
    version: nextVersion,
    createdAt: new Date().toISOString(),
    docCode,
    instructions,
    state,
    qpStoragePath,
    valStoragePath
  }

  const updated = [newEntry, ...existing]
  persistSavedQpVersions(courseKey, updated)
  return updated
}

export async function deleteSavedQpVersion(params: {
  supabase: SupabaseClient
  courseKey: string
  versionEntry: SavedQpVersion
}): Promise<SavedQpVersion[]> {
  const { supabase, courseKey, versionEntry } = params
  const pathsToRemove = [versionEntry.qpStoragePath, versionEntry.valStoragePath].filter(
    (p): p is string => Boolean(p)
  )
  if (pathsToRemove.length > 0) {
    try {
      await supabase.storage.from('generated').remove(pathsToRemove)
    } catch {
      // Ignore best-effort cloud cleanup errors
    }
  }

  const updated = loadSavedQpVersions(courseKey).filter((v) => v.id !== versionEntry.id)
  persistSavedQpVersions(courseKey, updated)
  return updated
}
