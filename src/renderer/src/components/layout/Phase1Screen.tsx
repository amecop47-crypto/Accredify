import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  FlaskConical,
  FolderKanban,
  Lock,
  Plus
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import type { WorkspaceTabKey } from './AppShellSidebar'
import type { CourseRecord, UserSettings } from '@shared/types'

interface Phase1ScreenProps {
  courses: CourseRecord[]
  activeCourse: CourseRecord | null
  settings: UserSettings
  onSelectCourse: (courseId: string) => void
  onOpenGenerator: (tab: WorkspaceTabKey) => void
  onOpenCoursePortfolio: () => void
  onOpenCreateCourse: () => void
}

export function Phase1Screen({
  courses,
  activeCourse,
  settings,
  onSelectCourse,
  onOpenGenerator,
  onOpenCoursePortfolio,
  onOpenCreateCourse
}: Phase1ScreenProps) {
  const lectureLocked = activeCourse ? !activeCourse.course_plan_done : true
  const practicalLocked = activeCourse
    ? settings.practical_requires_course_plan && !activeCourse.course_plan_done
    : true

  const cards: Array<{
    tab: WorkspaceTabKey
    title: string
    description: string
    icon: typeof BookOpen
    done: boolean
    locked: boolean
    lockReason: string
  }> = [
    {
      tab: 'course_plan',
      title: 'Course Plan Generator',
      description:
        'Extract syllabus, Course Outcomes, PIs, and compute the WK-based CO–PO–PSO matrix.',
      icon: BookOpen,
      done: Boolean(activeCourse?.course_plan_done),
      locked: !activeCourse,
      lockReason: 'Create or select a course first to open Course Plan Generator.'
    },
    {
      tab: 'lecture_plan',
      title: 'Lecture Plan Generator',
      description:
        'Schedule unit-wise lectures using the Academic Calendar and personal timetable.',
      icon: CalendarDays,
      done: Boolean(activeCourse?.lecture_plan_done),
      locked: lectureLocked,
      lockReason: activeCourse
        ? 'Complete and generate the Course Plan first to unlock the Lecture Plan.'
        : 'Create or select a course and complete Course Plan first.'
    },
    {
      tab: 'practical_plan',
      title: 'Practical Plan Generator',
      description:
        'Generate the unified TE Comp 1 & TE Comp 2 Practical Plan with batch-wise lab schedules.',
      icon: FlaskConical,
      done: Boolean(activeCourse?.practical_plan_done),
      locked: practicalLocked,
      lockReason: activeCourse
        ? 'Your settings require completing the Course Plan before Practical/Lab Plan.'
        : 'Create or select a course first to open Practical Plan Generator.'
    }
  ]

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-8 sm:px-6">
      {/* Header + Active Course Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/95 bg-white px-5 py-4 shadow-card">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Phase 1 — Course File Generators
          </h1>
          <p className="mt-0.5 text-xs text-slate-600">
            Select a course and open Course Plan, Lecture Plan, or Practical Plan Generator.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {courses.length > 0 && (
            <select
              value={activeCourse?.id || ''}
              onChange={(e) => onSelectCourse(e.target.value)}
              className="h-9 max-w-[300px] rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900"
              aria-label="Active course"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.course_code} — {c.course_title}
                </option>
              ))}
            </select>
          )}
          <Button type="button" variant="outline" size="sm" onClick={onOpenCoursePortfolio}>
            <FolderKanban className="h-3.5 w-3.5" />
            Manage Courses
          </Button>
          <Button type="button" size="sm" onClick={onOpenCreateCourse}>
            <Plus className="h-3.5 w-3.5" />
            New Course
          </Button>
        </div>
      </div>

      {/* Three Options at Once */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {cards.map((item) => {
          const Icon = item.icon
          return (
            <Card
              key={item.tab}
              role={item.locked ? undefined : 'button'}
              tabIndex={item.locked ? -1 : 0}
              onClick={() => {
                if (!item.locked) onOpenGenerator(item.tab)
              }}
              onKeyDown={(e) => {
                if (!item.locked && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault()
                  onOpenGenerator(item.tab)
                }
              }}
              className={
                item.locked
                  ? 'border-slate-200 bg-slate-50/80 opacity-70'
                  : 'group cursor-pointer border-slate-200/95 bg-white transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
              }
            >
              <CardHeader className="space-y-3 pb-4">
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    {item.locked ? <Lock className="h-5 w-5 text-slate-500" /> : <Icon className="h-5 w-5" />}
                  </div>
                  {item.done ? (
                    <Badge variant="success" className="gap-1 text-[11px]">
                      <CheckCircle2 className="h-3 w-3" />
                      Completed
                    </Badge>
                  ) : item.locked ? (
                    <Badge variant="outline" className="gap-1 text-[11px] text-slate-500">
                      <Lock className="h-3 w-3" />
                      Locked
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[11px]">
                      Ready
                    </Badge>
                  )}
                </div>
                <CardTitle className="text-base text-slate-900">{item.title}</CardTitle>
                <CardDescription className="text-xs leading-relaxed text-slate-600">
                  {item.locked ? item.lockReason : item.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs font-semibold text-primary">
                <span>{item.locked ? 'Locked' : `Open ${item.title}`}</span>
                {!item.locked && (
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
