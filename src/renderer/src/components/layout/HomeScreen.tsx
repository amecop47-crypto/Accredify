import { ArrowRight, BarChart3, FileQuestion, FileSpreadsheet, ShieldCheck } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'

interface HomeScreenProps {
  onSelectPhase1: () => void
  onSelectPhase2: () => void
  onSelectPhase3: () => void
}

export function HomeScreen({ onSelectPhase1, onSelectPhase2, onSelectPhase3 }: HomeScreenProps) {
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 px-4 py-10 sm:px-6">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-sm">
          <ShieldCheck className="h-3.5 w-3.5 text-primary" />
          NBA Course File & Attainment Suite
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Select Workflow Phase
        </h1>
        <p className="text-sm text-slate-600">
          Choose Phase 1 for Course/Lecture/Practical Plans, Phase 2 for Question Paper &amp;
          Validation, or Phase 3 for overall CO–PO attainment.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <Card
          role="button"
          tabIndex={0}
          onClick={onSelectPhase1}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onSelectPhase1()
            }
          }}
          className="group cursor-pointer border-slate-200/95 bg-white transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <CardHeader className="space-y-3 pb-4">
            <div className="flex items-center justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <FileSpreadsheet className="h-6 w-6" />
              </div>
              <Badge variant="royal" className="text-[11px]">
                Pre-Semester &amp; Planning
              </Badge>
            </div>
            <CardTitle className="text-xl text-slate-900">Phase 1</CardTitle>
            <CardDescription className="text-sm leading-relaxed text-slate-600">
              Generate NBA-compliant Course Plans, Lecture Plans, and Practical Plans for your
              courses.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-slate-100 pt-4 text-xs font-semibold text-primary">
            <span>Open Course, Lecture &amp; Practical Generators</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </CardContent>
        </Card>

        <Card
          role="button"
          tabIndex={0}
          onClick={onSelectPhase2}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onSelectPhase2()
            }
          }}
          className="group cursor-pointer border-slate-200/95 bg-white transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <CardHeader className="space-y-3 pb-4">
            <div className="flex items-center justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-700">
                <FileQuestion className="h-6 w-6" />
              </div>
              <Badge variant="outline" className="text-[11px]">
                Assessment Prep
              </Badge>
            </div>
            <CardTitle className="text-xl text-slate-900">Phase 2</CardTitle>
            <CardDescription className="text-sm leading-relaxed text-slate-600">
              Question Paper &amp; Validation workflows including Question Paper Generation.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-slate-100 pt-4 text-xs font-semibold text-indigo-700">
            <span>Open Question Paper &amp; Validation</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </CardContent>
        </Card>

        <Card
          role="button"
          tabIndex={0}
          onClick={onSelectPhase3}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onSelectPhase3()
            }
          }}
          className="group cursor-pointer border-slate-200/95 bg-white transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <CardHeader className="space-y-3 pb-4">
            <div className="flex items-center justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700">
                <BarChart3 className="h-6 w-6" />
              </div>
              <Badge variant="outline" className="text-[11px]">
                Post-Semester Attainment
              </Badge>
            </div>
            <CardTitle className="text-xl text-slate-900">Phase 3</CardTitle>
            <CardDescription className="text-sm leading-relaxed text-slate-600">
              Upload your overall CO–PO attainment sheet (.xlsx) to unlock the attainment dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between border-t border-slate-100 pt-4 text-xs font-semibold text-emerald-700">
            <span>Open CO–PO Attainment Upload</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
