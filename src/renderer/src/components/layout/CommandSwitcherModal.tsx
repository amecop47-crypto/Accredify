import * as React from 'react'
import { FolderKanban, LayoutGrid, Plus, Search, Settings } from 'lucide-react'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type { CourseRecord } from '@shared/types'

interface CommandSwitcherModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  courses: CourseRecord[]
  onSelectCourse: (courseId: string) => void
  onGoPortfolio: () => void
  onCreateCourse: () => void
  onOpenSettings: () => void
}

export function CommandSwitcherModal({
  open,
  onOpenChange,
  courses,
  onSelectCourse,
  onGoPortfolio,
  onCreateCourse,
  onOpenSettings
}: CommandSwitcherModalProps) {
  const [query, setQuery] = React.useState('')

  React.useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return courses
    return courses.filter(
      (c) =>
        c.course_code.toLowerCase().includes(q) ||
        c.course_title.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q) ||
        c.semester.toLowerCase().includes(q)
    )
  }, [courses, query])

  const closeAnd = (fn: () => void) => {
    onOpenChange(false)
    fn()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-[540px]">
        <div className="flex items-center border-b border-slate-100 px-3.5 py-2.5">
          <Search className="mr-2.5 h-4 w-4 shrink-0 text-slate-400" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a course by code, title, semester, or action..."
            className="h-8 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
          />
        </div>

        <div className="max-h-[340px] space-y-3 overflow-y-auto p-2.5">
          <div className="space-y-0.5">
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Quick Actions
            </div>
            <button
              type="button"
              onClick={() => closeAnd(onGoPortfolio)}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <LayoutGrid className="h-4 w-4 text-primary" />
              <span>View Course Portfolio</span>
            </button>
            <button
              type="button"
              onClick={() => closeAnd(onCreateCourse)}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-4 w-4 text-primary" />
              <span>Create New Course File</span>
            </button>
            <button
              type="button"
              onClick={() => closeAnd(onOpenSettings)}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Settings className="h-4 w-4 text-slate-500" />
              <span>Open Application Settings</span>
            </button>
          </div>

          <div className="space-y-0.5">
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Courses ({filtered.length})
            </div>
            {filtered.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-xs text-slate-400">
                No matching courses found.
              </div>
            ) : (
              filtered.map((course) => (
                <button
                  key={course.id}
                  type="button"
                  onClick={() => closeAnd(() => onSelectCourse(course.id))}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-slate-100"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FolderKanban className="h-4 w-4 shrink-0 text-slate-600" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900">
                        <span className="mr-1.5 font-mono text-slate-700">{course.course_code}</span>
                        {course.course_title}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {course.semester} • {course.academic_year}
                        {course.department ? ` • ${course.department}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className="tabular-nums shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    {Number(course.course_plan_done) +
                      Number(course.lecture_plan_done) +
                      Number(course.practical_plan_done)}
                    /3
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
