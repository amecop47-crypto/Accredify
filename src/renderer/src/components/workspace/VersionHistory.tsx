import * as React from 'react'
import { Download, History, Loader2, Trash2 } from 'lucide-react'
import { useSupabaseClient } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/components/ui/toast'
import type { DocumentRecord, DocumentType } from '@shared/types'

interface VersionHistoryProps {
  courseId: string
  courseCode: string
  documentType: DocumentType
  versions: DocumentRecord[]
  onVersionDeleted?: (versionId: string) => void
}

export function VersionHistory({
  courseCode,
  documentType,
  versions,
  onVersionDeleted
}: VersionHistoryProps) {
  const supabase = useSupabaseClient()
  const { toast } = useToast()
  const { confirm, ConfirmModal } = useConfirmDialog()
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null)
  const [deletingId, setDeletingId] = React.useState<string | null>(null)

  const handleDownloadVersion = async (doc: DocumentRecord) => {
    setDownloadingId(doc.id)
    try {
      const { data, error } = await supabase.storage.from('generated').download(doc.file_path)
      if (error || !data) throw error || new Error('Could not download file from storage.')

      const bytes = new Uint8Array(await data.arrayBuffer())
      const defaultName = `${courseCode}_${documentType}_v${doc.version}.docx`
      const saveRes = await window.electronApi.saveDocxDialog(defaultName, bytes)
      if (saveRes.saved) {
        toast({
          variant: 'success',
          title: `Downloaded v${doc.version}`,
          description: saveRes.filePath
        })
      }
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Download Failed',
        description: err instanceof Error ? err.message : 'Unknown storage download error'
      })
    } finally {
      setDownloadingId(null)
    }
  }

  const handleDeleteVersion = async (doc: DocumentRecord) => {
    const ok = await confirm({
      title: `Delete Version v${doc.version}?`,
      description: `This permanently deletes the saved .docx file for v${doc.version} from cloud storage and removes it from version history to free memory.`,
      confirmLabel: 'Delete Version',
      destructive: true
    })
    if (!ok) return

    setDeletingId(doc.id)
    try {
      if (doc.file_path) {
        const { error: storageErr } = await supabase.storage
          .from('generated')
          .remove([doc.file_path])
        if (storageErr && !/not found/i.test(storageErr.message)) {
          throw storageErr
        }
      }

      const { error: dbErr } = await supabase.from('documents').delete().eq('id', doc.id)
      if (dbErr) throw dbErr

      onVersionDeleted?.(doc.id)
      toast({
        variant: 'success',
        title: `Deleted v${doc.version}`,
        description: 'Removed saved document from storage and version history.'
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Delete Failed',
        description: err instanceof Error ? err.message : 'Could not delete version.'
      })
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <Card>
      <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-3.5">
        <CardTitle className="flex items-center gap-2 text-sm text-slate-900">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/10 text-primary">
            <History className="h-3.5 w-3.5" />
          </div>
          Generated Version History ({versions.length})
        </CardTitle>
        <CardDescription className="text-xs">
          Download any previously generated .docx version stored privately in your Supabase vault.
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-4">
        {versions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 py-5 text-center text-xs text-slate-500">
            No generated documents saved yet for this section.
          </div>
        ) : (
          <div className="space-y-2">
            {versions.map((v, idx) => (
              <div
                key={v.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs transition-colors hover:bg-slate-50"
              >
                <div className="flex items-center gap-2.5">
                  <Badge variant={idx === 0 ? 'success' : 'secondary'} className="font-mono">
                    v{v.version}
                  </Badge>
                  {idx === 0 && (
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                      Latest
                    </span>
                  )}
                  <span className="tabular-nums text-slate-500">
                    {new Date(v.created_at).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={downloadingId === v.id || deletingId === v.id}
                    onClick={() => void handleDownloadVersion(v)}
                  >
                    {downloadingId === v.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    Download
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    title={`Delete v${v.version}`}
                    className="h-7 w-7 text-slate-400 hover:bg-red-50 hover:text-destructive"
                    disabled={deletingId === v.id || downloadingId === v.id}
                    onClick={() => void handleDeleteVersion(v)}
                  >
                    {deletingId === v.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
      {ConfirmModal}
    </Card>
  )
}
