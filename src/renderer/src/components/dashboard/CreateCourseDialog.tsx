import * as React from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'

export interface NewCourseFormValues {
  course_code: string
  course_title: string
  subject_short_form: string
  class_division: string
  semester: string
  academic_year: string
  program: string
  department: string
}

interface CreateCourseDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (values: NewCourseFormValues) => Promise<void>
}

const SEMESTERS = [
  'Sem I',
  'Sem II',
  'Sem III',
  'Sem IV',
  'Sem V',
  'Sem VI',
  'Sem VII',
  'Sem VIII'
]

function getDefaultAcademicYear(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  if (month >= 6) {
    return `${year}-${String(year + 1).slice(-2)}`
  }
  return `${year - 1}-${String(year).slice(-2)}`
}

export function CreateCourseDialog({ open, onOpenChange, onSubmit }: CreateCourseDialogProps) {
  const [form, setForm] = React.useState<NewCourseFormValues>({
    course_code: '',
    course_title: '',
    subject_short_form: '',
    class_division: '',
    semester: 'Sem V',
    academic_year: getDefaultAcademicYear(),
    program: '',
    department: 'Computer Engineering'
  })
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (
      !form.course_code.trim() ||
      !form.course_title.trim() ||
      !form.subject_short_form.trim() ||
      !form.class_division.trim()
    ) {
      setError(
        'Course/Subject Code, Subject Name, Subject Abbreviation, and Target Class / Division are all required.'
      )
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const cleanDivision = form.class_division.trim()
      await onSubmit({
        course_code: form.course_code.trim(),
        course_title: form.course_title.trim(),
        subject_short_form: form.subject_short_form.trim().toUpperCase(),
        class_division: cleanDivision,
        semester: form.semester,
        academic_year: form.academic_year.trim(),
        program: form.program.trim() || cleanDivision,
        department: form.department.trim()
      })
      setForm({
        course_code: '',
        course_title: '',
        subject_short_form: '',
        class_division: '',
        semester: 'Sem V',
        academic_year: getDefaultAcademicYear(),
        program: '',
        department: 'Computer Engineering'
      })
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create course.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Create New Course</DialogTitle>
          <DialogDescription>
            Initialize a separate NBA course file workspace per subject and class division (e.g.,
            TE COMP 1 vs TE COMP 2).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="course_code" className="text-xs font-semibold text-slate-700">
                Course / Subject Code *
              </Label>
              <Input
                id="course_code"
                placeholder="e.g., CMP-304"
                value={form.course_code}
                onChange={(e) => setForm((p) => ({ ...p, course_code: e.target.value }))}
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="subject_short_form" className="text-xs font-semibold text-slate-700">
                Subject Abbreviation (Timetable) *
              </Label>
              <Input
                id="subject_short_form"
                placeholder="e.g., AI, MLDS"
                value={form.subject_short_form}
                onChange={(e) => setForm((p) => ({ ...p, subject_short_form: e.target.value }))}
                className="font-mono uppercase"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="course_title" className="text-xs font-semibold text-slate-700">
              Subject Name / Course Title *
            </Label>
            <Input
              id="course_title"
              placeholder="e.g., Artificial Intelligence"
              value={form.course_title}
              onChange={(e) => setForm((p) => ({ ...p, course_title: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="class_division" className="text-xs font-semibold text-slate-700">
                Target Class / Division *
              </Label>
              <Input
                id="class_division"
                placeholder="e.g., TE COMP 1, TE COMP 2, ME DS 2"
                value={form.class_division}
                onChange={(e) => setForm((p) => ({ ...p, class_division: e.target.value }))}
              />
              <p className="text-[11px] text-slate-400">
                COMP 1 &amp; COMP 2 use separate classrooms &amp; separate lecture plans.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="academic_year" className="text-xs font-semibold text-slate-700">
                Academic Year *
              </Label>
              <Input
                id="academic_year"
                placeholder="e.g., 2026-27"
                value={form.academic_year}
                onChange={(e) => setForm((p) => ({ ...p, academic_year: e.target.value }))}
                className="tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Semester</Label>
              <Select
                value={form.semester}
                onValueChange={(value) => setForm((p) => ({ ...p, semester: value }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SEMESTERS.map((sem) => (
                    <SelectItem key={sem} value={sem}>
                      {sem}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="program" className="text-xs font-semibold text-slate-700">
                Program Label
              </Label>
              <Input
                id="program"
                placeholder="e.g., B.E. Comp"
                value={form.program}
                onChange={(e) => setForm((p) => ({ ...p, program: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="department" className="text-xs font-semibold text-slate-700">
                Department
              </Label>
              <Input
                id="department"
                placeholder="Computer Engineering"
                value={form.department}
                onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
              />
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Course'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
