'use client'
import { useState, useEffect, useRef, use } from 'react'
import Link from 'next/link'

type JobStatus = 'queued' | 'processing' | 'done' | 'failed'

type SiblingData = {
  id: string
  kind: string
  status: JobStatus
  captions: string[] | null
  finished_at: string | null
  error: string | null
} | null

type PollResponse = {
  status: JobStatus
  result_url: string | null
  captions: string[] | null
  sibling: SiblingData
}

type PageState =
  | { tag: 'idle' }
  | { tag: 'enqueuing' }
  | { tag: 'polling'; jobId: string; data: PollResponse | null }
  | { tag: 'done'; imageUrl: string; captions: string[] | null; captionsFailed: boolean }
  | { tag: 'failed'; message: string }

function isTerminal(state: PageState): boolean {
  return state.tag === 'done' || state.tag === 'failed'
}

function shouldStopPolling(data: PollResponse): boolean {
  if (data.status === 'failed') return true
  if (data.status !== 'done') return false
  if (!data.sibling) return true
  return data.sibling.status === 'done' || data.sibling.status === 'failed'
}

export default function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [state, setState] = useState<PageState>({ tag: 'idle' })
  const [copied, setCopied] = useState<number | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const stopPolling = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
  }

  useEffect(() => {
    return () => stopPolling()
  }, [])

  const poll = async (jobId: string) => {
    try {
      const res = await fetch(`/api/ai-jobs/${jobId}`)
      if (!res.ok) return
      const data: PollResponse = await res.json()

      if (shouldStopPolling(data)) {
        stopPolling()
        if (data.status === 'failed') {
          setState({ tag: 'failed', message: 'Geração do post falhou. Tente novamente.' })
        } else {
          // status === 'done'
          const captions = data.sibling?.captions ?? data.captions ?? null
          const captionsFailed = data.sibling?.status === 'failed'
          setState({
            tag: 'done',
            imageUrl: data.result_url ?? '',
            captions,
            captionsFailed,
          })
        }
      } else {
        setState((prev) =>
          prev.tag === 'polling' ? { ...prev, data } : prev,
        )
      }
    } catch {
      // silent — retry on next tick
    }
  }

  const startPolling = (jobId: string) => {
    setState({ tag: 'polling', jobId, data: null })
    // Poll immediately, then every 3s
    poll(jobId)
    intervalRef.current = setInterval(() => poll(jobId), 3000)
  }

  const generate = async () => {
    setState({ tag: 'enqueuing' })
    try {
      const res = await fetch('/api/ai-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'post_for_dish', dish_id: id }),
      })
      const data = await res.json()
      if (!res.ok) {
        setState({
          tag: 'failed',
          message: data.error ?? 'Erro ao solicitar geração. Tente novamente.',
        })
        return
      }
      startPolling(data.job_id)
    } catch {
      setState({ tag: 'failed', message: 'Erro de conexão. Tente novamente.' })
    }
  }

  const copyCaption = async (text: string, index: number) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(index)
      setTimeout(() => setCopied(null), 2000)
    } catch {
      // fallback — do nothing silently
    }
  }

  const retry = () => {
    stopPolling()
    setState({ tag: 'idle' })
  }

  return (
    <main className="max-w-lg mx-auto px-4 pt-6 pb-10">
      <div className="flex items-center gap-3 mb-6">
        <Link
          href={`/dashboard/dishes/${id}`}
          className="text-gray-500 hover:text-gray-700 min-h-[44px] flex items-center"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </Link>
        <h1 className="text-xl font-bold text-gray-900">Gerar post</h1>
      </div>

      {state.tag === 'idle' && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Gere uma arte 1080×1080 pronta para o Instagram com a foto do prato, nome, preço e duas
            opções de legenda.
          </p>
          <button
            onClick={generate}
            className="w-full bg-orange-500 hover:bg-orange-600 text-white font-semibold rounded-xl py-4 transition-colors"
          >
            Gerar post
          </button>
        </div>
      )}

      {state.tag === 'enqueuing' && (
        <div className="flex flex-col items-center gap-3 py-10">
          <Spinner />
          <p className="text-sm text-gray-500">Enviando para fila…</p>
        </div>
      )}

      {state.tag === 'polling' && (
        <PollingView data={state.data} />
      )}

      {state.tag === 'done' && (
        <DoneView
          imageUrl={state.imageUrl}
          captions={state.captions}
          captionsFailed={state.captionsFailed}
          onCopy={copyCaption}
          copied={copied}
          onRetry={retry}
        />
      )}

      {state.tag === 'failed' && (
        <div className="space-y-4">
          <div className="bg-red-50 border border-red-200 rounded-xl p-4">
            <p className="text-sm font-medium text-red-800">{state.message}</p>
          </div>
          <button
            onClick={retry}
            className="w-full border border-gray-300 text-gray-700 font-semibold rounded-xl py-3 hover:bg-gray-50 transition-colors"
          >
            Tentar novamente
          </button>
        </div>
      )}
    </main>
  )
}

function Spinner() {
  return (
    <svg
      className="animate-spin w-8 h-8 text-orange-500"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
      />
    </svg>
  )
}

function PollingView({ data }: { data: PollResponse | null }) {
  const imgStatus = data?.status ?? 'queued'
  const captionStatus = data?.sibling?.status ?? 'queued'

  const label = (s: JobStatus | 'queued') => {
    if (s === 'queued') return 'Na fila'
    if (s === 'processing') return 'Gerando'
    if (s === 'done') return 'Pronto'
    return 'Falhou'
  }

  return (
    <div className="space-y-4 py-6">
      <div className="flex flex-col items-center gap-3">
        <Spinner />
        <p className="text-sm font-medium text-gray-700">Gerando seu post…</p>
      </div>
      <div className="bg-gray-50 rounded-xl p-4 space-y-2">
        <StatusRow label="Imagem" status={imgStatus as JobStatus} />
        <StatusRow label="Legendas" status={captionStatus as JobStatus} />
      </div>
      <p className="text-xs text-gray-400 text-center">Isso pode levar alguns minutos.</p>
    </div>
  )
}

function StatusRow({ label, status }: { label: string; status: JobStatus }) {
  const colors: Record<JobStatus, string> = {
    queued: 'text-amber-600',
    processing: 'text-blue-600',
    done: 'text-green-600',
    failed: 'text-red-500',
  }
  const labels: Record<JobStatus, string> = {
    queued: 'Na fila',
    processing: 'Gerando…',
    done: 'Pronto',
    failed: 'Falhou',
  }
  return (
    <div className="flex justify-between text-sm">
      <span className="text-gray-600">{label}</span>
      <span className={`font-medium ${colors[status]}`}>{labels[status]}</span>
    </div>
  )
}

function DoneView({
  imageUrl,
  captions,
  captionsFailed,
  onCopy,
  copied,
  onRetry,
}: {
  imageUrl: string
  captions: string[] | null
  captionsFailed: boolean
  onCopy: (text: string, index: number) => void
  copied: number | null
  onRetry: () => void
}) {
  return (
    <div className="space-y-5">
      {imageUrl && (
        <div className="rounded-xl overflow-hidden border border-gray-200">
          <img src={imageUrl} alt="Post gerado" className="w-full aspect-square object-cover" />
        </div>
      )}

      <a
        href={imageUrl}
        download
        className="block w-full text-center bg-orange-500 hover:bg-orange-600 text-white font-semibold rounded-xl py-3 transition-colors"
      >
        Baixar imagem
      </a>

      {captionsFailed && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <p className="text-sm text-amber-800">
            Não foi possível gerar as legendas. Você ainda pode usar a imagem.
          </p>
          <button
            onClick={onRetry}
            className="mt-2 text-sm font-medium text-amber-700 underline underline-offset-2"
          >
            Tentar gerar novamente
          </button>
        </div>
      )}

      {!captionsFailed && captions && captions.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm font-semibold text-gray-700">Legendas sugeridas</p>
          {captions.map((caption, i) => (
            <div key={i} className="bg-gray-50 border border-gray-200 rounded-xl p-4">
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{caption}</p>
              <button
                onClick={() => onCopy(caption, i)}
                className="mt-3 text-xs font-medium text-orange-600 hover:text-orange-700"
              >
                {copied === i ? 'Copiado!' : 'Copiar legenda'}
              </button>
            </div>
          ))}
        </div>
      )}

      {!captionsFailed && (!captions || captions.length === 0) && (
        <p className="text-sm text-gray-400 text-center">Sem legendas disponíveis.</p>
      )}
    </div>
  )
}
