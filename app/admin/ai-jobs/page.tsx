import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { assertAdmin } from '@/lib/admin/allowlist'
import JobActionButton from './_components/job-action-button'

const PAGE_SIZE = 50

const STATUS_OPTIONS = ['', 'queued', 'processing', 'done', 'failed'] as const
const KIND_OPTIONS = ['', 'description', 'caption', 'post_image'] as const

type SearchParams = Promise<{ status?: string; kind?: string; page?: string }>

export default async function AdminAiJobsPage({ searchParams }: { searchParams: SearchParams }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  assertAdmin(user)

  const params = await searchParams
  const statusFilter = params.status ?? ''
  const kindFilter = params.kind ?? ''
  const page = Math.max(1, parseInt(params.page ?? '1', 10))
  const from = (page - 1) * PAGE_SIZE
  const to = from + PAGE_SIZE - 1

  const service = createServiceClient()

  let query = service
    .from('ai_jobs')
    .select(
      'id, kind, status, attempts, error, created_at, started_at, finished_at, restaurant_id, dish_id',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(from, to)

  if (statusFilter) query = query.eq('status', statusFilter as 'queued' | 'processing' | 'done' | 'failed')
  if (kindFilter) query = query.eq('kind', kindFilter as 'description' | 'caption' | 'post_image')

  const { data: jobs, count } = await query

  const totalPages = Math.ceil((count ?? 0) / PAGE_SIZE)

  function buildUrl(overrides: Record<string, string>) {
    const p = new URLSearchParams()
    if (statusFilter) p.set('status', statusFilter)
    if (kindFilter) p.set('kind', kindFilter)
    if (page > 1) p.set('page', String(page))
    for (const [k, v] of Object.entries(overrides)) {
      if (v) p.set(k, v)
      else p.delete(k)
    }
    const qs = p.toString()
    return `/admin/ai-jobs${qs ? `?${qs}` : ''}`
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-gray-900">AI Jobs</h1>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2">
          <label className="text-sm text-gray-600">Status:</label>
          <div className="flex gap-1">
            {STATUS_OPTIONS.map((s) => (
              <Link
                key={s || 'all'}
                href={buildUrl({ status: s, page: '' })}
                className={`px-3 py-1 rounded text-sm border transition-colors ${
                  statusFilter === s
                    ? 'bg-gray-900 text-white border-gray-900'
                    : 'bg-white text-gray-700 border-gray-300 hover:border-gray-500'
                }`}
              >
                {s || 'Todos'}
              </Link>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm text-gray-600">Tipo:</label>
          <div className="flex gap-1">
            {KIND_OPTIONS.map((k) => (
              <Link
                key={k || 'all'}
                href={buildUrl({ kind: k, page: '' })}
                className={`px-3 py-1 rounded text-sm border transition-colors ${
                  kindFilter === k
                    ? 'bg-gray-900 text-white border-gray-900'
                    : 'bg-white text-gray-700 border-gray-300 hover:border-gray-500'
                }`}
              >
                {k || 'Todos'}
              </Link>
            ))}
          </div>
        </div>
        <span className="text-sm text-gray-500 ml-auto">
          {count ?? 0} jobs · página {page}/{Math.max(1, totalPages)}
        </span>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-gray-600">ID</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Tipo</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Status</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Tentativas</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Erro</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Criado em</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {(jobs ?? []).map((job) => (
              <tr key={job.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3 font-mono text-xs text-gray-500">{job.id.slice(0, 8)}…</td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-xs font-medium">
                    {job.kind}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={job.status} />
                </td>
                <td className="px-4 py-3 text-gray-700 text-center">{job.attempts}</td>
                <td className="px-4 py-3 max-w-xs">
                  {job.error ? (
                    <span className="text-red-600 text-xs truncate block" title={job.error}>
                      {job.error}
                    </span>
                  ) : (
                    <span className="text-gray-400">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">
                  {new Intl.DateTimeFormat('pt-BR', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                    timeZone: 'America/Sao_Paulo',
                  }).format(new Date(job.created_at))}
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-2">
                    <JobActionButton jobId={job.id} action="reenqueue" label="Re-enfileirar" />
                    {job.status !== 'failed' && (
                      <JobActionButton jobId={job.id} action="markFailed" label="Falhou" />
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {(jobs ?? []).length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-gray-400">
                  Nenhum job encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex gap-2 justify-end">
          {page > 1 && (
            <Link
              href={buildUrl({ page: String(page - 1) })}
              className="px-4 py-2 rounded border border-gray-300 text-sm hover:bg-gray-100 transition-colors"
            >
              ← Anterior
            </Link>
          )}
          {page < totalPages && (
            <Link
              href={buildUrl({ page: String(page + 1) })}
              className="px-4 py-2 rounded border border-gray-300 text-sm hover:bg-gray-100 transition-colors"
            >
              Próxima →
            </Link>
          )}
        </div>
      )}
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    queued: 'bg-yellow-100 text-yellow-800',
    processing: 'bg-blue-100 text-blue-800',
    done: 'bg-green-100 text-green-800',
    failed: 'bg-red-100 text-red-800',
  }
  return (
    <span
      className={`px-2 py-0.5 rounded text-xs font-medium ${styles[status] ?? 'bg-gray-100 text-gray-700'}`}
    >
      {status}
    </span>
  )
}
