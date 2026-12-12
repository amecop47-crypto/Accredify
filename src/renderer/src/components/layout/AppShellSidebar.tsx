import * as React from 'react'
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Command,
  FlaskConical,
  FolderKanban,
  LayoutGrid,
  Lock,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  X
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import type { CourseRecord, UserSettings } from '@shared/types'

export type WorkspaceTabKey = 'course_plan' | 'lecture_plan' | 'practical_plan'

interface AppShellSidebarProps {
  courses: CourseRecord[]
  selectedCourse: CourseRecord | null
  activeTab: WorkspaceTabKey
  settings: UserSettings
  displayName: string
  userEmail?: string | null
  userInitials: string
  collapsed: boolean
  mobileOpen: boolean
  onToggleCollapse: () => void
  onCloseMobile: () => void
  onGoPortfolio: () => void
  onSelectCourse: (courseId: string) => void
  onSelectTab: (tab: WorkspaceTabKey) => void
  onOpenCreateCourse: () => void
  onOpenSettings: () => void
  onOpenCommandPalette: () => void
  onSignOut: () => void
}

export function AppShellSidebar({
  courses,
  selectedCourse,
  activeTab,
  settings,
  displayName,
  userEmail,
  userInitials,
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onGoPortfolio,
  onSelectCourse,
  onSelectTab,
  onOpenCreateCourse,
  onOpenSettings,
  onOpenCommandPalette,
  onSignOut
}: AppShellSidebarProps) {
  const recentCourses = React.useMemo(() => courses.slice(0, 5), [courses])

  const lectureLocked = selectedCourse ? !selectedCourse.course_plan_done : false
  const practicalLocked = selectedCourse
    ? settings.practical_requires_course_plan && !selectedCourse.course_plan_done
    : false

  const navBody = (isMobileDrawer: boolean) => {
    const compact = !isMobileDrawer && collapsed

    return (
      <div className="flex h-full flex-col bg-navy-950 text-slate-200 select-none">
        {/* Brand Row */}
        <div
          className={cn(
            'flex h-14 shrink-0 items-center border-b border-white/[0.08] px-3',
            compact ? 'justify-center' : 'justify-between'
          )}
        >
          <button
            type="button"
            onClick={() => {
              onGoPortfolio()
              if (isMobileDrawer) onCloseMobile()
            }}
            className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-90"
            title="ACCREDIFY — NBA Course File Generator"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/15 bg-white/[0.06] text-white">
              <ShieldCheck className="h-4 w-4" />
            </div>
            {!compact && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[13px] font-semibold tracking-tight text-white">
                    ACCREDIFY
                  </span>
                  <span className="rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-wider text-slate-300">
                    NBA
                  </span>
                </div>
                <div className="truncate text-[10px] font-medium text-slate-400">
                  NBA Course File Generator
                </div>
              </div>
            )}
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            !compact && (
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Collapse sidebar"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {/* Quick Command Search */}
        <div className="px-2.5 pt-3 pb-1">
          {compact ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onOpenCommandPalette}
                  className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                  aria-label="Quick Switcher"
                >
                  <Search className="h-4 w-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Quick Switch (Ctrl+K)</TooltipContent>
            </Tooltip>
          ) : (
            <button
              type="button"
              onClick={() => {
                onOpenCommandPalette()
                if (isMobileDrawer) onCloseMobile()
              }}
              className="flex h-8 w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs text-slate-400 transition-colors hover:border-white/20 hover:bg-white/[0.08] hover:text-slate-200"
            >
              <span className="flex items-center gap-2">
                <Search className="h-3.5 w-3.5" />
                <span>Quick switch...</span>
              </span>
              <kbd className="inline-flex items-center gap-0.5 rounded border border-white/10 bg-navy-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                <Command className="h-2.5 w-2.5" />K
              </kbd>
            </button>
          )}
        </div>

        {/* Scrollable Navigation Regions */}
        <div className="flex-1 space-y-5 overflow-y-auto px-2.5 py-3">
          {/* Primary Workspace Links */}
          <div className="space-y-1">
            {!compact && (
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Workspace
              </div>
            )}

            <SidebarItem
              compact={compact}
              active={!selectedCourse}
              icon={<LayoutGrid className="h-4 w-4" />}
              label="Course Portfolio"
              badge={!compact ? String(courses.length) : undefined}
              onClick={() => {
                onGoPortfolio()
                if (isMobileDrawer) onCloseMobile()
              }}
            />

            <SidebarItem
              compact={compact}
              active={false}
              icon={<Plus className="h-4 w-4" />}
              label="New Course File"
              onClick={() => {
                onOpenCreateCourse()
                if (isMobileDrawer) onCloseMobile()
              }}
            />
          </div>

          {/* Active Course Section Outline */}
          {selectedCourse && (
            <div className="space-y-1">
              {!compact && (
                <div className="flex items-center justify-between px-2 pb-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Active Course Modules
                  </span>
                  <span className="font-mono text-[10px] font-semibold text-slate-300">
                    {selectedCourse.course_code}
                  </span>
                </div>
              )}

              <SidebarItem
                compact={compact}
                active={activeTab === 'course_plan'}
                icon={<BookOpen className="h-4 w-4" />}
                label="1. Course Plan"
                done={selectedCourse.course_plan_done}
                onClick={() => {
                  onSelectTab('course_plan')
                  if (isMobileDrawer) onCloseMobile()
                }}
              />

              <SidebarItem
                compact={compact}
                active={activeTab === 'lecture_plan'}
                disabled={lectureLocked}
                icon={lectureLocked ? <Lock className="h-3.5 w-3.5" /> : <CalendarDays className="h-4 w-4" />}
                label="2. Lecture Plan"
                done={selectedCourse.lecture_plan_done}
                tooltipNote={
                  lectureLocked ? 'Complete Course Plan first to unlock Lecture Plan' : undefined
                }
                onClick={() => {
                  if (!lectureLocked) {
                    onSelectTab('lecture_plan')
                    if (isMobileDrawer) onCloseMobile()
                  }
                }}
              />

              <SidebarItem
                compact={compact}
                active={activeTab === 'practical_plan'}
                disabled={practicalLocked}
                icon={
                  practicalLocked ? (
                    <Lock className="h-3.5 w-3.5" />
                  ) : (
                    <FlaskConical className="h-4 w-4" />
                  )
                }
                label="3. Practical / Lab"
                done={selectedCourse.practical_plan_done}
                tooltipNote={
                  practicalLocked ? 'Requires Course Plan completion (Settings)' : undefined
                }
                onClick={() => {
                  if (!practicalLocked) {
                    onSelectTab('practical_plan')
                    if (isMobileDrawer) onCloseMobile()
                  }
                }}
              />
            </div>
          )}

          {/* Recent Courses Switcher */}
          {!compact && recentCourses.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Recent Courses
              </div>
              {recentCourses.map((c) => {
                const isSelected = selectedCourse?.id === c.id
                const doneCount =
                  Number(c.course_plan_done) +
                  Number(c.lecture_plan_done) +
                  Number(c.practical_plan_done)
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelectCourse(c.id)
                      if (isMobileDrawer) onCloseMobile()
                    }}
                    className={cn(
                      'group flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors',
                      isSelected
                        ? 'bg-white/[0.09] font-medium text-white ring-1 ring-white/15'
                        : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FolderKanban
                        className={cn(
                          'h-3.5 w-3.5 shrink-0',
                          isSelected ? 'text-white' : 'text-slate-500 group-hover:text-slate-300'
                        )}
                      />
                      <span className="truncate">{c.course_code}</span>
                    </div>
                    <span className="tabular-nums shrink-0 text-[10px] text-slate-500">
                      {doneCount}/3
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Bottom Preferences & Account Rail */}
        <div className="shrink-0 space-y-1.5 border-t border-white/[0.08] p-2.5">
          {compact && !isMobileDrawer && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                  aria-label="Expand sidebar"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Expand sidebar</TooltipContent>
            </Tooltip>
          )}

          <SidebarItem
            compact={compact}
            active={false}
            icon={<Settings className="h-4 w-4" />}
            label="Settings"
            onClick={() => {
              onOpenSettings()
              if (isMobileDrawer) onCloseMobile()
            }}
          />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-white/[0.08]',
                  compact ? 'justify-center' : 'justify-between'
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.08] text-xs font-semibold text-white">
                    {userInitials}
                  </div>
                  {!compact && (
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">{displayName}</div>
                      <div className="truncate text-[10px] text-slate-400">Faculty Coordinator</div>
                    </div>
                  )}
                </div>
                {!compact && <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-56">
              <DropdownMenuLabel className="space-y-0.5">
                <div className="truncate text-xs font-semibold text-slate-900">{displayName}</div>
                {userEmail && (
                  <div className="truncate text-[11px] font-normal text-slate-500">{userEmail}</div>
                )}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onOpenSettings}>
                <Settings className="h-3.5 w-3.5 text-slate-500" />
                <span>Application Settings</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={onSignOut}
                className="text-red-600 focus:bg-red-50 focus:text-red-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign out</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    )
  }

  return (
    <TooltipProvider delayDuration={200}>
      {/* Desktop Fixed Rail */}
      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 border-r border-slate-800/80 transition-[width] duration-200 lg:block',
          collapsed ? 'w-[68px]' : 'w-[248px]'
        )}
      >
        {navBody(false)}
      </aside>

      {/* Mobile / Narrow Snap Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy-950/60 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full w-[264px] border-r border-slate-800 shadow-2xl">
            {navBody(true)}
          </aside>
        </div>
      )}
    </TooltipProvider>
  )
}

interface SidebarItemProps {
  compact: boolean
  active: boolean
  disabled?: boolean
  icon: React.ReactNode
  label: string
  badge?: string
  done?: boolean
  tooltipNote?: string
  onClick: () => void
}

function SidebarItem({
  compact,
  active,
  disabled,
  icon,
  label,
  badge,
  done,
  tooltipNote,
  onClick
}: SidebarItemProps) {
  const button = (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors',
        compact ? 'justify-center' : 'justify-between gap-2',
        active
          ? 'bg-white/[0.11] text-white ring-1 ring-white/15'
          : disabled
            ? 'cursor-not-allowed text-slate-600'
            : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="shrink-0">{icon}</span>
        {!compact && <span className="truncate">{label}</span>}
      </span>
      {!compact && (
        <span className="flex shrink-0 items-center gap-1">
          {done && (
            <CheckCircle2
              className={cn('h-3.5 w-3.5', active ? 'text-emerald-400' : 'text-emerald-500/80')}
            />
          )}
          {badge !== undefined && (
            <span
              className={cn(
                'tabular-nums rounded px-1.5 py-0.5 text-[10px] font-semibold',
                active ? 'bg-white/15 text-white' : 'bg-white/[0.07] text-slate-300'
              )}
            >
              {badge}
            </span>
          )}
          {active && !done && badge === undefined && <ChevronRight className="h-3.5 w-3.5" />}
        </span>
      )}
    </button>
  )

  if (compact || tooltipNote) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="right">{tooltipNote || label}</TooltipContent>
      </Tooltip>
    )
  }

  return button
}
