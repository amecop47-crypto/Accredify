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
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import type { AiProvider, MatrixAverageMode, UserSettings } from '@shared/types'

interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  settings: UserSettings
  onSave: (next: UserSettings) => Promise<void>
}

const MODEL_PRESETS: Record<AiProvider, string[]> = {
  gemini: [
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-4-hydrogen',
    'gemini-3.1-pro-preview'
  ],
  openai: ['gpt-4o-mini', 'gpt-4o'],
  anthropic: ['claude-3-5-sonnet-latest', 'claude-3-7-sonnet-latest']
}

export function SettingsDialog({ open, onOpenChange, settings, onSave }: SettingsDialogProps) {
  const [draft, setDraft] = React.useState<UserSettings>(settings)
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    if (open) {
      setDraft(settings)
    }
  }, [open, settings])

  const handleProviderChange = (provider: AiProvider) => {
    const defaultModel = MODEL_PRESETS[provider][0]
    setDraft((prev) => ({
      ...prev,
      ai_provider: provider,
      ai_model: defaultModel
    }))
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await onSave(draft)
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle>Application Settings</DialogTitle>
          <DialogDescription>
            Configure AI provider/model preferences, tab access rules, and NBA matrix calculations.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="text-[13px] font-semibold text-slate-900">AI Generation Provider</div>
            <p className="text-xs leading-relaxed text-slate-500">
              All AI calls execute securely via Supabase Edge Functions. API secrets remain in
              Supabase Secrets and are never bundled into the client app.
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-slate-700">Provider</Label>
                <Select
                  value={draft.ai_provider}
                  onValueChange={(v) => handleProviderChange(v as AiProvider)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gemini">Google Gemini (Default)</SelectItem>
                    <SelectItem value="openai">OpenAI</SelectItem>
                    <SelectItem value="anthropic">Anthropic Claude</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-slate-700">Preset Model</Label>
                <Select
                  value={
                    MODEL_PRESETS[draft.ai_provider].includes(draft.ai_model)
                      ? draft.ai_model
                      : '__custom__'
                  }
                  onValueChange={(v) => {
                    if (v !== '__custom__') {
                      setDraft((p) => ({ ...p, ai_model: v }))
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MODEL_PRESETS[draft.ai_provider].map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                    <SelectItem value="__custom__">Custom model ID...</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ai_model_input" className="text-xs font-medium text-slate-700">
                Model Identifier
              </Label>
              <Input
                id="ai_model_input"
                value={draft.ai_model}
                onChange={(e) => setDraft((p) => ({ ...p, ai_model: e.target.value }))}
                placeholder="e.g., gemini-3.8-flash"
                className="font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
            <div className="space-y-0.5">
              <Label className="text-[13px] font-semibold text-slate-900">
                Require Course Plan before Practical/Lab Plan
              </Label>
              <p className="text-xs text-slate-500">
                Default off: Tab 3 (Practical/Lab Plan) stays enabled independently of Tab 1 and Tab 2.
              </p>
            </div>
            <Switch
              checked={draft.practical_requires_course_plan}
              onCheckedChange={(checked) =>
                setDraft((p) => ({ ...p, practical_requires_course_plan: checked }))
              }
            />
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
            <Label className="text-[13px] font-semibold text-slate-900">
              CO–PO–PSO Matrix Column Average Rule
            </Label>
            <Select
              value={draft.matrix_average_mode}
              onValueChange={(v) =>
                setDraft((p) => ({ ...p, matrix_average_mode: v as MatrixAverageMode }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="mapped_only">
                  Mapped COs only (average of levels 1–3; excludes blank)
                </SelectItem>
                <SelectItem value="all_cos">
                  All COs (treats blank/unmapped as 0 in denominator)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save Settings'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
