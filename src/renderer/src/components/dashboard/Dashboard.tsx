import * as React from 'react'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Copy,
  FileCheck2,
  FileText,
  FolderKanban,
  Layers,
  LayoutGrid,
  List,
  Lock,
  Plus,
  Search,
  Trash2,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { CreateCourseDialog, type NewCourseFormValues } from './CreateCourseDialog'
import { StatCard } from './StatCard'
import type { CourseRecord } from '@shared/types'

interface DashboardProps {
  courses: CourseRecord[]
  loading: boolean
  onRefresh: () => Promise<void>
  onCreateCourse: (values: NewCourseFormValues) => Promise<void>
  onOpenCreateModal?: () => void
  onOpenCourse: (course: CourseRecord) => void
  onDuplicateCourse: (course: CourseRecord) => Promise<void>
  onDeleteCourse: (course: CourseRecord) => Promise<void>
}

type StatusFilter = 'ALL' | 'COMPLETED' | 'IN_PROGRESS' | 'DRAFT'
type ViewMode = 'grid' | 'table'

function getCourseProgress(course: CourseRecord) {
  const doneCount =
    Number(course.course_plan_done) +
    Number(course.lecture_plan_done) +
    Number(course.practical_plan_done)
  const progressPct = Math.round((doneCount / 3) * 100)
  const bucket: Exclude<StatusFilter, 'ALL'> =
    doneCount === 3 ? 'COMPLETED' : doneCount > 0 ? 'IN_PROGRESS' : 'DRAFT'
  return { doneCount, progressPct, bucket }
}

export function Dashboard({
  courses,
  loading,
  onCreateCourse,
  onOpenCreateModal,
  onOpenCourse,
  onDuplicateCourse,
  onDeleteCourse
}: DashboardProps) {
  const [search, setSearch] = React.useState('')
  const [semesterFilter, setSemesterFilter] = React.useState('ALL')
  const [yearFilter, setYearFilter] = React.useState('ALL')
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('ALL')
  const [viewMode, setViewMode] = React.useState<ViewMode>('grid')
  const [internalCreateOpen, setInternalCreateOpen] = React.useState(false)
  const [deleteTarget, setDeleteTarget] = React.useState<CourseRecord | null>(null)
  const [busyId, setBusyId] = React.useState<string | null>(null)

  const openCreate = () => {
    if (onOpenCreateModal) onOpenCreateModal()
    else setInternalCreateOpen(true)
  }

  const distinctSemesters = React.useMemo(
    () => Array.from(new Set(courses.map((c) => c.semester).filter(Boolean))).sort(),
    [courses]
  )

  const distinctYears = React.useMemo(
    () => Array.from(new Set(courses.map((c) => c.academic_year).filter(Boolean))).sort().reverse(),
    [courses]
  )

  const stats = React.useMemo(() => {
    let completedCourses = 0
    let inProgressCourses = 0
    let draftCourses = 0
    let docsReady = 0
    for (const c of courses) {
      const { doneCount, bucket } = getCourseProgress(c)
      docsReady += doneCount
      if (bucket === 'COMPLETED') completedCourses++
      else if (bucket === 'IN_PROGRESS') inProgressCourses++
      else draftCourses++
    }
    return {
      totalCourses: courses.length,
      completedCourses,
      inProgressCourses,
      draftCourses,
      docsReady
    }
  }, [courses])

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return courses.filter((c) => {
      const { bucket } = getCourseProgress(c)
      if (statusFilter !== 'ALL' && bucket !== statusFilter) return false
      if (semesterFilter !== 'ALL' && c.semester !== semesterFilter) return false
      if (yearFilter !== 'ALL' && c.academic_year !== yearFilter) return false
      if (!q) return true
      return (
        c.course_code.toLowerCase().includes(q) ||
        c.course_title.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q) ||
        c.program.toLowerCase().includes(q)
      )
    })
  }, [courses, search, semesterFilter, yearFilter, statusFilter])

  const hasActiveFilters =
    search.trim() !== '' ||
    semesterFilter !== 'ALL' ||
    yearFilter !== 'ALL' ||
    statusFilter !== 'ALL'

  const handleDuplicate = async (course: CourseRecord) => {
    setBusyId(course.id)
    try {
      await onDuplicateCourse(course)
    } finally {
      setBusyId(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setBusyId(deleteTarget.id)
    try {
      await onDeleteCourse(deleteTarget)
      setDeleteTarget(null)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1360px] space-y-6 p-4 sm:p-6">
      {/* Portfolio Heading */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-slate-900">
            Course Files
          </h1>
          <p className="mt-1 text-[13px] text-slate-500">
            Manage NBA accreditation documentation across course plans, lecture schedules, and lab
            assessments.
          </p>
        </div>
        <Button onClick={openCreate} size="default">
          <Plus className="h-4 w-4" />
          New Course
        </Button>
      </div>

      {/* KPI Summary Strip */}
      {!loading && courses.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Total Courses"
            value={stats.totalCourses}
            icon={<BookOpen className="h-5 w-5" />}
            tone="royal"
          />
          <StatCard
            label="Complete Packages"
            value={stats.completedCourses}
            icon={<FileCheck2 className="h-5 w-5" />}
            tone="emerald"
          />
          <StatCard
            label="In Progress"
            value={stats.inProgressCourses}
            icon={<FolderKanban className="h-5 w-5" />}
            tone="amber"
          />
          <StatCard
            label="Documents Ready"
            value={stats.docsReady}
            suffix={`/ ${stats.totalCourses * 3}`}
            icon={<Layers className="h-5 w-5" />}
            tone="slate"
          />
        </div>
      )}

      {/* Search, Filter Pills & View Switcher Bar */}
      <div className="space-y-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-card">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by course code, title, program, or department..."
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-40">
            <Select value={semesterFilter} onValueChange={setSemesterFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All Semesters" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Semesters</SelectItem>
                {distinctSemesters.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-full sm:w-44">
            <Select value={yearFilter} onValueChange={setYearFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All Years" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Academic Years</SelectItem>
                {distinctYears.map((y) => (
                  <SelectItem key={y} value={y}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Grid / Table Toggle */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              title="Card Grid View"
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-all',
                viewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              title="Dense Table View"
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-all',
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              )}
            >
              <List className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Table</span>
            </button>
          </div>
        </div>

        {/* Status Filter Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'ALL', label: 'All Courses', count: stats.totalCourses },
                { key: 'COMPLETED', label: 'Complete', count: stats.completedCourses },
                { key: 'IN_PROGRESS', label: 'In Progress', count: stats.inProgressCourses },
                { key: 'DRAFT', label: 'Drafts', count: stats.draftCourses }
              ] as const
            ).map((pill) => {
              const active = statusFilter === pill.key
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setStatusFilter(pill.key)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  )}
                >
                  <span>{pill.label}</span>
                  <span
                    className={cn(
                      'tabular-nums rounded px-1 py-0.2 text-[10px] font-semibold',
                      active ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-500'
                    )}
                  >
                    {pill.count}
                  </span>
                </button>
              )
            })}
          </div>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="gap-1 text-xs text-slate-500 hover:text-slate-900"
              onClick={() => {
                setSearch('')
                setSemesterFilter('ALL')
                setYearFilter('ALL')
                setStatusFilter('ALL')
              }}
            >
              <X className="h-3 w-3" />
              Reset filters
            </Button>
          )}
        </div>
      </div>

      {/* Course Portfolio Content */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="border-dashed py-14 text-center">
          <CardContent className="flex flex-col items-center gap-3 pt-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-700">
              <FileText className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-slate-900">
                {courses.length === 0 ? 'No courses created yet' : 'No matching courses found'}
              </h3>
              <p className="max-w-md text-[13px] text-slate-500">
                {courses.length === 0
                  ? 'Create your first course to generate the NBA Course Plan, Lecture Plan, and Practical/Lab Plan documents.'
                  : 'Try clearing your search query or changing the status, semester, or academic year filters.'}
              </p>
            </div>
            {courses.length === 0 && (
              <Button onClick={openCreate} className="mt-2">
                <Plus className="h-4 w-4" />
                Create First Course
              </Button>
            )}
          </CardContent>
        </Card>
      ) : viewMode === 'table' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Program / Dept</th>
                  <th className="px-4 py-3">Term</th>
                  <th className="px-4 py-3">Readiness</th>
                  <th className="px-4 py-3">Modules</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((course) => {
                  const { doneCount, progressPct } = getCourseProgress(course)
                  return (
                    <tr
                      key={course.id}
                      onClick={() => onOpenCourse(course)}
                      className="group cursor-pointer transition-colors hover:bg-slate-50/90"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <Badge variant="royal" className="font-mono text-xs font-semibold">
                            {course.course_code}
                          </Badge>
                          <span className="font-medium text-slate-900 group-hover:text-primary">
                            {course.course_title}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {[course.program, course.department].filter(Boolean).join(' • ') || '—'}
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {course.semester} • {course.academic_year}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex w-32 items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={cn(
                                'h-full rounded-full transition-all',
                                doneCount === 3 ? 'bg-emerald-500' : 'bg-primary'
                              )}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          <span className="tabular-nums text-[11px] font-semibold text-slate-700">
                            {doneCount}/3
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <Badge variant={course.course_plan_done ? 'success' : 'outline'}>
                            CP
                          </Badge>
                          <Badge variant={course.lecture_plan_done ? 'success' : 'outline'}>
                            LP
                          </Badge>
                          <Badge variant={course.practical_plan_done ? 'success' : 'outline'}>
                            Lab
                          </Badge>
                        </div>
                      </td>
                      <td
                        className="px-4 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="xs"
                            variant="ghost"
                            className="font-semibold text-slate-800 hover:bg-slate-100 hover:text-slate-950"
                            onClick={() => onOpenCourse(course)}
                          >
                            Open
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-slate-500 hover:text-slate-900"
                            title="Duplicate course"
                            disabled={busyId === course.id}
                            onClick={() => handleDuplicate(course)}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-slate-400 hover:bg-red-50 hover:text-destructive"
                            title="Delete course"
                            disabled={busyId === course.id}
                            onClick={() => setDeleteTarget(course)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((course) => {
            const { doneCount, progressPct } = getCourseProgress(course)
            const accentStripeClass =
              doneCount === 3
                ? 'bg-emerald-600'
                : doneCount > 0
                  ? 'bg-primary'
                  : 'bg-slate-200'

            return (
              <Card
                key={course.id}
                onClick={() => onOpenCourse(course)}
                className="group relative flex cursor-pointer flex-col justify-between overflow-hidden transition-all duration-150 hover:border-slate-300 hover:shadow-card-hover"
              >
                <div className={`h-[2px] w-full ${accentStripeClass}`} />

                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant="royal" className="font-mono text-xs font-semibold">
                      {course.course_code}
                    </Badge>
                    <span className="tabular-nums text-xs font-medium text-slate-500">
                      {course.semester} • {course.academic_year}
                    </span>
                  </div>
                  <CardTitle className="mt-2.5 line-clamp-2 text-[15px] font-semibold leading-snug text-slate-900 transition-colors group-hover:text-primary">
                    {course.course_title}
                  </CardTitle>
                  <p className="text-xs text-slate-500">
                    {[course.program, course.department].filter(Boolean).join(' • ') ||
                      'Engineering Department'}
                  </p>
                </CardHeader>

                <CardContent className="space-y-3 pb-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>NBA Readiness</span>
                      <span className="tabular-nums font-semibold text-slate-800">
                        {doneCount}/3 Done
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all duration-300',
                          doneCount === 3 ? 'bg-emerald-500' : 'bg-primary'
                        )}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={course.course_plan_done ? 'success' : 'outline'}>
                      {course.course_plan_done && <CheckCircle2 className="h-3 w-3" />}
                      Course Plan
                    </Badge>
                    <Badge variant={course.lecture_plan_done ? 'success' : 'outline'}>
                      {course.lecture_plan_done ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : !course.course_plan_done ? (
                        <Lock className="h-3 w-3 opacity-60" />
                      ) : null}
                      Lecture Plan
                    </Badge>
                    <Badge variant={course.practical_plan_done ? 'success' : 'outline'}>
                      {course.practical_plan_done && <CheckCircle2 className="h-3 w-3" />}
                      Lab Plan
                    </Badge>
                  </div>
                </CardContent>

                <CardFooter
                  className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-2.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 gap-1.5 px-2 text-xs font-semibold text-slate-800 hover:bg-slate-200/70 hover:text-slate-950"
                    onClick={() => onOpenCourse(course)}
                  >
                    Open Workspace
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </Button>
                  <div className="flex items-center gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-slate-500 hover:text-slate-900"
                      title="Duplicate course"
                      disabled={busyId === course.id}
                      onClick={() => handleDuplicate(course)}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Delete course"
                      disabled={busyId === course.id}
                      onClick={() => setDeleteTarget(course)}
                      className="h-7 w-7 text-slate-400 hover:bg-red-50 hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      )}

      {!onOpenCreateModal && (
        <CreateCourseDialog
          open={internalCreateOpen}
          onOpenChange={setInternalCreateOpen}
          onSubmit={onCreateCourse}
        />
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        destructive
        busy={!!busyId}
        title="Delete Course File?"
        description={`This permanently removes ${deleteTarget?.course_code ?? ''} (${deleteTarget?.course_title ?? ''}) along with all saved syllabus inputs, CO–PO mappings, and generated versions. This action cannot be undone.`}
        confirmLabel={busyId ? 'Deleting...' : 'Delete Course'}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  )
}
