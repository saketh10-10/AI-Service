import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { ServiceRequest } from '../types'

interface SubmissionsViewProps {
  requests: ServiceRequest[]
  isLoading: boolean
  error: string | null
  onBack: () => void
  onRemoveRequest: (requestId: string) => Promise<void>
}

export function SubmissionsView({
  requests,
  isLoading,
  error,
  onBack,
  onRemoveRequest,
}: SubmissionsViewProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)

  return (
    <div className="animate-enter rounded-lg border border-zinc-800/90 bg-[#0E0E11] p-6">
      <div className="flex items-center justify-between border-b border-zinc-800/80 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Submissions ({requests.length})
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Uploaded GST records queued for processing and CA review. You can
            remove a submission if you change your mind.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-600 cursor-pointer"
        >
          Back to services
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-md border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="py-12 text-center text-sm text-zinc-400">
          Loading submissions from the backend…
        </div>
      ) : requests.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-sm font-medium text-zinc-300">
            No submissions yet
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Select a GST service to upload your documents.
          </p>
        </div>
      ) : (
        <div className="mt-4 divide-y divide-zinc-800/80 rounded-md border border-zinc-800 bg-zinc-950/60">
          {requests.map((req) => {
            const isConfirming = confirmingId === req.id

            return (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-medium text-white">
                      {req.id}
                    </span>
                    <span className="inline-flex items-center rounded-sm bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-[#D2FF00]">
                      Received
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {new Date(req.createdAt).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium text-zinc-200">
                    {req.serviceName} · {req.filingPeriod}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-500 truncate">
                    {req.documents.length} file(s):{' '}
                    {req.documents.map((d) => d.name).join(', ')}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isConfirming ? (
                    <>
                      <button
                        type="button"
                        disabled={removingId === req.id}
                        onClick={async () => {
                          setRemovingId(req.id)
                          try {
                            await onRemoveRequest(req.id)
                            setConfirmingId(null)
                          } catch {
                            // The parent displays the backend error.
                          } finally {
                            setRemovingId(null)
                          }
                        }}
                        className="rounded-md border border-rose-500/40 bg-rose-950/50 px-3 py-1.5 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-900/60 disabled:opacity-50 cursor-pointer"
                      >
                        {removingId === req.id ? 'Removing…' : 'Confirm remove'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingId(null)}
                        className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-600 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingId(req.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
