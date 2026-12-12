import * as React from 'react'
import { ChevronRight, Loader2, Menu, RefreshCw, Settings, Wifi, WifiOff } from 'lucide-react'
import { isEnvConfigured, useSupabaseClient } from '@/lib/supabase'
import { SupabaseAuthProvider, useAuth } from '@/lib/auth-context'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import type { AutosaveStatus } from '@/hooks/useAutosave'
import { ToastProvider, useToast } from '@/components/ui/toast'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { HomeScreen } from '@/components/layout/HomeScreen'
import { Phase1Screen } from '@/components/layout/Phase1Screen'
import { Phase2Screen } from '@/components/layout/Phase2Screen'
import { Phase3Screen } from '@/components/layout/Phase3Screen'
import { AppShellSidebar, type WorkspaceTabKey } from '@/components/layout/AppShellSidebar'
import { CommandSwitcherModal } from '@/components/layout/CommandSwitcherModal'
import { EnvSetupScreen } from '@/components/auth/EnvSetupScreen'
import { LoginScreen } from '@/components/auth/LoginScreen'
import { Dashboard } from '@/components/dashboard/Dashboard'
import { CreateCourseDialog, type NewCourseFormValues } from '@/components/dashboard/CreateCourseDialog'
import { CourseWorkspace } from '@/components/workspace/CourseWorkspace'
import { SettingsDialog } from '@/components/settings/SettingsDialog'
import { buildDefaultOutcomesSeed } from '@shared/nba-outcomes-preset'
import type { CourseRecord, UserSettings } from '@shared/types'

const DEFAULT_SETTINGS: UserSettings = {
  ai_provider: 'gemini',
  ai_model: 'gemini-3.8-flash',
  practical_requires_course_plan: false,
  matrix_average_mode: 'mapped_only'
}

function AuthenticatedShell() {
  const supabase = useSupabaseClient()
  const { user, userId, displayName, signOut } = useAuth()
  const { isOnline } = useNetworkStatus()
  const { toast } = useToast()

  const [courses, setCourses] = React.useState<CourseRecord[]>([])
  const [loadingCourses, setLoadingCourses] = React.useState(true)
  const [activeSection, setActiveSection] = React.useState<'home' | 'phase1' | 'phase2' | 'phase3'>(
    'home'
  )
  const [phase1View, setPhase1View] = React.useState<'hub' | 'portfolio' | 'workspace'>('hub')
  const [selectedCourseId, setSelectedCourseId] = React.useState<string | null>(null)
  const [workspaceTab, setWorkspaceTab] = React.useState<WorkspaceTabKey>('course_plan')
  const [workspaceSaveStatus, setWorkspaceSaveStatus] = React.useState<AutosaveStatus>('idle')
  const [settings, setSettings] = React.useState<UserSettings>(DEFAULT_SETTINGS)
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  const [createOpen, setCreateOpen] = React.useState(false)
  const [commandOpen, setCommandOpen] = React.useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false)
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false)

  const selectedCourse = React.useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? courses[0] ?? null,
    [courses, selectedCourseId]
  )

  const handleOpenCourse = React.useCallback((courseId: string) => {
    setSelectedCourseId(courseId)
    setActiveSection('phase1')
    setPhase1View('workspace')
    setWorkspaceTab('course_plan')
    setWorkspaceSaveStatus('idle')
  }, [])

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCommandOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const loadData = React.useCallback(async () => {
    setLoadingCourses(true)
    try {
      const [coursesRes, settingsRes] = await Promise.all([
        supabase.from('courses').select('*').order('updated_at', { ascending: false }),
        supabase.from('user_settings').select('*').maybeSingle()
      ])

      if (coursesRes.error) throw coursesRes.error
      setCourses((coursesRes.data as CourseRecord[]) ?? [])

      if (settingsRes.error) {
        console.warn('Could not load user_settings:', settingsRes.error.message)
      } else if (settingsRes.data) {
        setSettings(settingsRes.data as UserSettings)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load courses from Supabase'
      toast({
        variant: 'error',
        title: 'Database Connection Error',
        description: message,
        actionLabel: 'Retry',
        onAction: () => void loadData()
      })
    } finally {
      setLoadingCourses(false)
    }
  }, [supabase, toast])

  React.useEffect(() => {
    void loadData()
  }, [loadData])

  const handleCreateCourse = async (values: NewCourseFormValues) => {
    if (!userId) throw new Error('Not signed in.')
    const cleanDivision = values.class_division.trim()
    const cleanShortForm = values.subject_short_form.trim().toUpperCase()
    const programField =
      values.program && values.program !== cleanDivision
        ? `${values.program} (${cleanDivision})`
        : cleanDivision

    const { data, error } = await supabase
      .from('courses')
      .insert({
        user_id: userId,
        course_code: values.course_code,
        course_title: values.course_title,
        semester: values.semester,
        academic_year: values.academic_year,
        program: programField,
        department: values.department,
        status: 'draft'
      })
      .select('*')
      .single()

    if (error) throw new Error(error.message)
    const created = data as CourseRecord

    const outcomeDefaults = buildDefaultOutcomesSeed()
    await Promise.all([
      supabase.from('course_inputs').upsert({
        course_id: created.id,
        extracted_details: {
          course_code: values.course_code,
          course_title: values.course_title,
          subject_short_form: cleanShortForm,
          class_division: cleanDivision,
          program_label: [programField, values.semester ? `[${values.semester}]` : '']
            .filter(Boolean)
            .join(' '),
          units: [],
          textbooks: [],
          references: []
        },
        po_list: outcomeDefaults.poList,
        pso_list: outcomeDefaults.psoList,
        performance_indicators: outcomeDefaults.piList
      }),
      supabase.from('lecture_inputs').upsert({
        course_id: created.id,
        timetable_json: {
          course_slots: [],
          all_lecture_slots: [],
          subject_short_form: cleanShortForm,
          target_class_division: cleanDivision,
          notes: ''
        }
      }),
      supabase.from('lab_inputs').upsert({ course_id: created.id })
    ])

    setCourses((prev) => [created, ...prev])
    setSelectedCourseId(created.id)
    toast({
      variant: 'success',
      title: 'Course Created',
      description: `${created.course_code} — ${created.course_title}`
    })
  }

  const handleDuplicateCourse = async (source: CourseRecord) => {
    if (!userId) return
    try {
      const { data: newCourseData, error: insertError } = await supabase
        .from('courses')
        .insert({
          user_id: userId,
          course_code: source.course_code,
          course_title: `${source.course_title} (Copy)`,
          semester: source.semester,
          academic_year: source.academic_year,
          program: source.program,
          department: source.department,
          status: 'draft',
          course_plan_done: false,
          lecture_plan_done: false,
          practical_plan_done: false,
          course_plan_template_id: source.course_plan_template_id,
          lecture_plan_template_id: source.lecture_plan_template_id,
          practical_plan_template_id: source.practical_plan_template_id
        })
        .select('*')
        .single()

      if (insertError) throw insertError
      const duplicated = newCourseData as CourseRecord

      const [ciRes, coRes, mapRes, lecRes, labRes] = await Promise.all([
        supabase.from('course_inputs').select('*').eq('course_id', source.id).maybeSingle(),
        supabase.from('course_outcomes').select('*').eq('course_id', source.id),
        supabase.from('co_po_mapping').select('*').eq('course_id', source.id),
        supabase.from('lecture_inputs').select('*').eq('course_id', source.id).maybeSingle(),
        supabase.from('lab_inputs').select('*').eq('course_id', source.id).maybeSingle()
      ])

      const cloneTasks: PromiseLike<unknown>[] = []

      if (ciRes.data) {
        cloneTasks.push(
          supabase.from('course_inputs').upsert({
            course_id: duplicated.id,
            syllabus_text: ciRes.data.syllabus_text,
            syllabus_file_path: ciRes.data.syllabus_file_path,
            extracted_details: ciRes.data.extracted_details,
            po_list: ciRes.data.po_list,
            pso_list: ciRes.data.pso_list,
            performance_indicators: ciRes.data.performance_indicators
          })
        )
      }

      if (coRes.data && coRes.data.length > 0) {
        cloneTasks.push(
          supabase.from('course_outcomes').insert(
            coRes.data.map((co) => ({
              course_id: duplicated.id,
              co_code: co.co_code,
              description: co.description,
              bloom_level: co.bloom_level,
              units_modules: co.units_modules,
              is_from_syllabus: co.is_from_syllabus,
              sort_order: co.sort_order
            }))
          )
        )
      }

      if (mapRes.data && mapRes.data.length > 0) {
        cloneTasks.push(
          supabase.from('co_po_mapping').insert(
            mapRes.data.map((m) => ({
              course_id: duplicated.id,
              co_code: m.co_code,
              po_code: m.po_code,
              level: m.level,
              justification: m.justification
            }))
          )
        )
      }

      if (lecRes.data) {
        cloneTasks.push(
          supabase.from('lecture_inputs').upsert({
            course_id: duplicated.id,
            academic_calendar_file_path: lecRes.data.academic_calendar_file_path,
            calendar_json: lecRes.data.calendar_json,
            timetable_file_path: lecRes.data.timetable_file_path,
            timetable_json: lecRes.data.timetable_json,
            schedule_config: lecRes.data.schedule_config,
            plan_rows_json: []
          })
        )
      }

      if (labRes.data) {
        cloneTasks.push(
          supabase.from('lab_inputs').upsert({
            course_id: duplicated.id,
            lab_syllabus_text: labRes.data.lab_syllabus_text,
            lab_syllabus_file_path: labRes.data.lab_syllabus_file_path,
            lab_cos: labRes.data.lab_cos,
            lab_co_po_mapping: labRes.data.lab_co_po_mapping,
            experiments: labRes.data.experiments
          })
        )
      }

      await Promise.all(cloneTasks)
      setCourses((prev) => [duplicated, ...prev])
      toast({
        variant: 'success',
        title: 'Course Duplicated',
        description: `Created ${duplicated.course_title}`
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Failed to Duplicate Course',
        description: err instanceof Error ? err.message : 'Unknown error'
      })
    }
  }

  const handleDeleteCourse = async (course: CourseRecord) => {
    try {
      if (userId) {
        const prefix = `${userId}/${course.id}`
        for (const bucket of ['uploads', 'templates', 'generated'] as const) {
          const { data: files } = await supabase.storage.from(bucket).list(prefix, { limit: 100 })
          if (files && files.length > 0) {
            await supabase.storage
              .from(bucket)
              .remove(files.map((f) => `${prefix}/${f.name}`))
          }
        }
      }

      const { error } = await supabase.from('courses').delete().eq('id', course.id)
      if (error) throw error

      setCourses((prev) => prev.filter((c) => c.id !== course.id))
      if (selectedCourseId === course.id) {
        setSelectedCourseId(null)
      }
      toast({
        variant: 'success',
        title: 'Course Deleted',
        description: `${course.course_code} has been removed.`
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Delete Failed',
        description: err instanceof Error ? err.message : 'Could not delete course.'
      })
    }
  }

  const handleSaveSettings = async (next: UserSettings) => {
    if (!userId) return
    const { error } = await supabase.from('user_settings').upsert({
      user_id: userId,
      ai_provider: next.ai_provider,
      ai_model: next.ai_model,
      practical_requires_course_plan: next.practical_requires_course_plan,
      matrix_average_mode: next.matrix_average_mode
    })

    if (error) {
      toast({
        variant: 'error',
        title: 'Failed to Save Settings',
        description: error.message
      })
      throw error
    }

    setSettings(next)
    toast({
      variant: 'success',
      title: 'Settings Saved',
      description: `Using ${next.ai_provider} (${next.ai_model})`
    })
  }

  const userInitials = React.useMemo(() => {
    const parts = (displayName || 'Faculty')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
    if (parts.length === 0) return 'FA'
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  }, [displayName])

  return (
    <div className="flex min-h-screen bg-background">
      <AppShellSidebar
        courses={courses}
        selectedCourse={selectedCourse}
        activeTab={workspaceTab}
        settings={settings}
        displayName={displayName}
        userEmail={user?.email}
        userInitials={userInitials}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileNavOpen}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        onCloseMobile={() => setMobileNavOpen(false)}
        onGoPortfolio={() => {
          setActiveSection('phase1')
          setPhase1View('portfolio')
        }}
        onSelectCourse={handleOpenCourse}
        onSelectTab={(tab) => {
          setActiveSection('phase1')
          setPhase1View('workspace')
          setWorkspaceTab(tab)
        }}
        onOpenCreateCourse={() => setCreateOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenCommandPalette={() => setCommandOpen(true)}
        onSignOut={() => void signOut()}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Global Context Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200/90 bg-white/95 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </Button>

            <nav className="flex min-w-0 items-center gap-1.5 text-xs" aria-label="Primary navigation">
              <button
                type="button"
                onClick={() => setActiveSection('home')}
                className={
                  activeSection === 'home'
                    ? 'rounded-md bg-primary/10 px-2.5 py-1 font-semibold text-primary'
                    : 'rounded-md px-2.5 py-1 font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900'
                }
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveSection('phase1')
                  setPhase1View('hub')
                }}
                className={
                  activeSection === 'phase1'
                    ? 'rounded-md bg-primary/10 px-2.5 py-1 font-semibold text-primary'
                    : 'rounded-md px-2.5 py-1 font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900'
                }
              >
                Phase 1
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('phase2')}
                className={
                  activeSection === 'phase2'
                    ? 'rounded-md bg-primary/10 px-2.5 py-1 font-semibold text-primary'
                    : 'rounded-md px-2.5 py-1 font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900'
                }
              >
                Phase 2
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('phase3')}
                className={
                  activeSection === 'phase3'
                    ? 'rounded-md bg-primary/10 px-2.5 py-1 font-semibold text-primary'
                    : 'rounded-md px-2.5 py-1 font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900'
                }
              >
                Phase 3
              </button>
              {activeSection === 'phase1' && phase1View === 'workspace' && selectedCourse && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                    {selectedCourse.course_code}
                  </span>
                  <span className="hidden truncate font-medium text-slate-800 sm:inline">
                    {selectedCourse.course_title}
                  </span>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {selectedCourse && workspaceSaveStatus === 'saving' && (
              <Badge variant="outline" className="hidden gap-1.5 bg-slate-50 text-[11px] sm:inline-flex">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
                Saving
              </Badge>
            )}

            <Badge
              variant={isOnline ? 'outline' : 'destructive'}
              className={
                isOnline
                  ? 'gap-1.5 border-slate-200 bg-white px-2.5 font-medium text-slate-700'
                  : 'gap-1.5 font-medium'
              }
            >
              {isOnline ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                  Connected
                </>
              ) : (
                <>
                  <WifiOff className="h-3 w-3" />
                  Offline
                </>
              )}
            </Badge>

            {!selectedCourse && (
              <Button
                variant="ghost"
                size="icon"
                title="Refresh courses"
                onClick={() => void loadData()}
                disabled={loadingCourses}
              >
                <RefreshCw className={`h-4 w-4 ${loadingCourses ? 'animate-spin' : ''}`} />
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={() => setSettingsOpen(true)}
              className="h-8 text-xs"
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Settings</span>
            </Button>
          </div>
        </header>

        {!isOnline && (
          <div className="border-b border-amber-300 bg-amber-50 px-6 py-2 text-xs font-medium text-amber-900">
            Offline detected: AI generation, cloud auto-save, and storage uploads require an active
            internet connection.
          </div>
        )}

        <main className="flex-1">
          {activeSection === 'home' ? (
            <HomeScreen
              onSelectPhase1={() => {
                setActiveSection('phase1')
                setPhase1View('hub')
              }}
              onSelectPhase2={() => setActiveSection('phase2')}
              onSelectPhase3={() => setActiveSection('phase3')}
            />
          ) : activeSection === 'phase2' ? (
            <Phase2Screen
              courses={courses}
              activeCourse={selectedCourse}
              settings={settings}
            />
          ) : activeSection === 'phase3' ? (
            <Phase3Screen courses={courses} activeCourse={selectedCourse} />
          ) : phase1View === 'workspace' && selectedCourse ? (
            <CourseWorkspace
              course={selectedCourse}
              settings={settings}
              activeTab={workspaceTab}
              onTabChange={setWorkspaceTab}
              onAutosaveStatusChange={setWorkspaceSaveStatus}
              onBack={() => setPhase1View('hub')}
              onCourseUpdated={(updated) =>
                setCourses((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
              }
            />
          ) : phase1View === 'portfolio' ? (
            <Dashboard
              courses={courses}
              loading={loadingCourses}
              onRefresh={loadData}
              onCreateCourse={handleCreateCourse}
              onOpenCreateModal={() => setCreateOpen(true)}
              onOpenCourse={(course) => handleOpenCourse(course.id)}
              onDuplicateCourse={handleDuplicateCourse}
              onDeleteCourse={handleDeleteCourse}
            />
          ) : (
            <Phase1Screen
              courses={courses}
              activeCourse={selectedCourse}
              settings={settings}
              onSelectCourse={(id) => setSelectedCourseId(id)}
              onOpenGenerator={(tab) => {
                if (!selectedCourse) return
                setSelectedCourseId(selectedCourse.id)
                setWorkspaceTab(tab)
                setPhase1View('workspace')
              }}
              onOpenCoursePortfolio={() => setPhase1View('portfolio')}
              onOpenCreateCourse={() => setCreateOpen(true)}
            />
          )}
        </main>
      </div>

      <CreateCourseDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSubmit={handleCreateCourse}
      />

      <CommandSwitcherModal
        open={commandOpen}
        onOpenChange={setCommandOpen}
        courses={courses}
        onSelectCourse={handleOpenCourse}
        onGoPortfolio={() => {
          setActiveSection('phase1')
          setPhase1View('portfolio')
        }}
        onCreateCourse={() => setCreateOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        settings={settings}
        onSave={handleSaveSettings}
      />
    </div>
  )
}

function AuthGate() {
  const { isLoaded, isSignedIn } = useAuth()
  const { isOnline } = useNetworkStatus()

  if (!isLoaded) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Restoring secure Supabase session...</p>
      </div>
    )
  }

  if (!isSignedIn) {
    return <LoginScreen isOnline={isOnline} />
  }

  return <AuthenticatedShell />
}

export default function App() {
  if (!isEnvConfigured()) {
    return <EnvSetupScreen />
  }

  return (
    <ToastProvider>
      <SupabaseAuthProvider>
        <AuthGate />
      </SupabaseAuthProvider>
    </ToastProvider>
  )
}
