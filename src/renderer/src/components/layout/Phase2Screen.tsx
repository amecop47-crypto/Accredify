import * as React from 'react'
import { ArrowLeft, ArrowRight, FileQuestion } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { QuestionPaperGenerator } from '@/components/phase2/QuestionPaperGenerator'
import type { CourseRecord, UserSettings } from '@shared/types'

type Phase2SubPage = 'hub' | 'question_paper_generation'

export interface Phase2ScreenProps {
  courses: CourseRecord[]
  activeCourse: CourseRecord | null
  settings: UserSettings
}

export function Phase2Screen({ courses, activeCourse, settings }: Phase2ScreenProps) {
  const [activeSubPage, setActiveSubPage] = React.useState<Phase2SubPage>('hub')

  if (activeSubPage === 'question_paper_generation') {
    return (
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/95 bg-white px-5 py-4 shadow-card">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setActiveSubPage('hub')}
              className="h-8 gap-1.5 text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Question Paper &amp; Validation
            </Button>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                1. Question Paper Generation
              </h1>
            </div>
          </div>
          <Badge variant="outline" className="text-[11px]">
            Phase 2
          </Badge>
        </div>

        <QuestionPaperGenerator
          courses={courses}
          activeCourse={activeCourse}
          settings={settings}
        />
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="rounded-xl border border-slate-200/95 bg-white px-5 py-4 shadow-card">
        <h1 className="text-xl font-bold tracking-tight text-slate-900">
          Question Paper &amp; Validation
        </h1>
        <p className="mt-0.5 text-xs text-slate-600">
          Phase 2 tools for question paper preparation and validation.
        </p>
      </div>

      {/* Grid leaves room for additional section cards to be added later */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        <Card
          role="button"
          tabIndex={0}
          onClick={() => setActiveSubPage('question_paper_generation')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setActiveSubPage('question_paper_generation')
            }
          }}
          className="group cursor-pointer border-slate-200/95 bg-white transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <CardHeader className="space-y-3 pb-4">
            <div className="flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <FileQuestion className="h-5 w-5" />
              </div>
              <Badge variant="outline" className="text-[11px]">
                Section 1
              </Badge>
            </div>
            <CardTitle className="text-base text-slate-900">
              1. Question Paper Generation
            </CardTitle>
            <CardDescription className="text-xs leading-relaxed text-slate-600">
              Create and structure question papers aligned with Course Outcomes and Bloom&apos;s
              levels.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs font-semibold text-primary">
            <span>Open Question Paper Generation</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
