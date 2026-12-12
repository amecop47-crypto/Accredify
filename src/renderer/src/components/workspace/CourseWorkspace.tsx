import { useState, type Dispatch, type SetStateAction } from 'react'
import { ArrowLeft, CheckCircle2, Lock, BookOpen, CalendarDays, FlaskConical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { CoursePlanTab } from './CoursePlanTab'
import { LecturePlanTab } from './LecturePlanTab'
import { PracticalPlanTab } from './PracticalPlanTab'
import type { WorkspaceTabKey } from '@/components/layout/AppShellSidebar'
import type { AutosaveStatus } from '@/hooks/useAutosave'
import type { CourseRecord, UserSettings } from '@shared/types'

interface CourseWorkspaceProps {
  course: CourseRecord
  settings: UserSettings
  activeTab?: WorkspaceTabKey
  onTabChange?: (next: WorkspaceTabKey) => void
  onAutosaveStatusChange?: Dispatch<SetStateAction<AutosaveStatus>>
  onBack: () => void
  onCourseUpdated: (updated: CourseRecord) => void
}

export function CourseWorkspace({
  course,
  settings,
  activeTab: controlledTab,
  onTabChange,
  onAutosaveStatusChange,
  onBack,
  onCourseUpdated
}: CourseWorkspaceProps) {
  const [internalTab, setInternalTab] = useState<WorkspaceTabKey>('course_plan')
  const [saveStatus, setSaveStatus] = useState<AutosaveStatus>('idle')

  const activeTab = controlledTab ?? internalTab
  const setActiveTab = (next: WorkspaceTabKey) => {
    setInternalTab(next)
    onTabChange?.(next)
  }

  const handleSaveStatusChange = (status: AutosaveStatus) => {
    setSaveStatus(status)
    onAutosaveStatusChange?.(status)
  }

  const lectureLocked = !course.course_plan_done
  const practicalLocked = settings.practical_requires_course_plan && !course.course_plan_done

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-5 px-4 py-5 sm:px-6">
      {/* Workspace Command Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/95 bg-white px-5 py-4 shadow-card">
        <div className="flex flex-wrap items-center gap-3.5">
          <Button variant="outline" size="sm" onClick={onBack} className="h-8 gap-1.5 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" />
            All Courses
          </Button>
          <div className="hidden h-8 w-px bg-slate-200 sm:block" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="royal" className="font-mono text-xs font-semibold">
                {course.course_code}
              </Badge>
              <h1 className="text-lg font-semibold leading-tight tracking-tight text-slate-900">
                {course.course_title}
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {[course.semester, course.academic_year, course.program, course.department]
                .filter(Boolean)
                .join('  •  ')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {saveStatus === 'saving' && (
            <Badge variant="outline" className="gap-1.5 bg-slate-50 text-[11px] font-medium text-slate-600">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
              Saving draft...
            </Badge>
          )}
          {saveStatus === 'saved' && (
            <Badge
              variant="outline"
              className="gap-1.5 border-emerald-200 bg-emerald-50/70 text-[11px] font-medium text-emerald-700"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Draft saved
            </Badge>
          )}
          {saveStatus === 'error' && (
            <Badge variant="destructive" className="text-[11px] font-medium">
              Auto-save failed
            </Badge>
          )}
          <div className="hidden h-5 w-px bg-slate-200 sm:block" />
          <Badge variant={course.course_plan_done ? 'success' : 'outline'}>
            {course.course_plan_done && <CheckCircle2 className="h-3 w-3" />}
            Course Plan
          </Badge>
          <Badge variant={course.lecture_plan_done ? 'success' : 'outline'}>
            {course.lecture_plan_done && <CheckCircle2 className="h-3 w-3" />}
            Lecture Plan
          </Badge>
          <Badge variant={course.practical_plan_done ? 'success' : 'outline'}>
            {course.practical_plan_done && <CheckCircle2 className="h-3 w-3" />}
            Practical Plan
          </Badge>
        </div>
      </div>

      <TooltipProvider>
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as WorkspaceTabKey)}
          className="w-full"
        >
          <TabsList className="grid w-full max-w-[760px] grid-cols-3">
            <TabsTrigger value="course_plan" className="gap-2">
              <BookOpen className="h-4 w-4" />
              <span className="truncate">1. Course Plan</span>
              {course.course_plan_done && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
            </TabsTrigger>

            {lectureLocked ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <TabsTrigger
                      value="lecture_plan"
                      disabled
                      className="w-full cursor-not-allowed opacity-60"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span className="truncate">2. Lecture Plan</span>
                    </TabsTrigger>
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  Complete and generate the Course Plan (Tab 1) first to unlock the Lecture Plan.
                </TooltipContent>
              </Tooltip>
            ) : (
              <TabsTrigger value="lecture_plan" className="gap-2">
                <CalendarDays className="h-4 w-4" />
                <span className="truncate">2. Lecture Plan</span>
                {course.lecture_plan_done && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
              </TabsTrigger>
            )}

            {practicalLocked ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <TabsTrigger
                      value="practical_plan"
                      disabled
                      className="w-full cursor-not-allowed opacity-60"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span className="truncate">3. Practical/Lab Plan</span>
                    </TabsTrigger>
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  Your settings require completing Tab 1 (Course Plan) before Practical/Lab Plan.
                </TooltipContent>
              </Tooltip>
            ) : (
              <TabsTrigger value="practical_plan" className="gap-2">
                <FlaskConical className="h-4 w-4" />
                <span className="truncate">3. Practical/Lab Plan</span>
                {course.practical_plan_done && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="course_plan">
            <CoursePlanTab
              course={course}
              settings={settings}
              onCourseUpdated={onCourseUpdated}
              onAutosaveStatusChange={handleSaveStatusChange}
            />
          </TabsContent>

          <TabsContent value="lecture_plan">
            <LecturePlanTab
              course={course}
              settings={settings}
              onCourseUpdated={onCourseUpdated}
              onAutosaveStatusChange={handleSaveStatusChange}
            />
          </TabsContent>

          <TabsContent value="practical_plan">
            <PracticalPlanTab
              course={course}
              settings={settings}
              onCourseUpdated={onCourseUpdated}
              onAutosaveStatusChange={handleSaveStatusChange}
            />
          </TabsContent>
        </Tabs>
      </TooltipProvider>
    </div>
  )
}
