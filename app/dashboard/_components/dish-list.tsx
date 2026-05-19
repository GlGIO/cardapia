'use client'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

type DescJob = { status: string; result_text: string | null } | null

type DishItem = {
  id: string
  name: string
  description: string | null
  price_cents: number
  photo_enhanced_url: string | null
  is_seasonal_eligible: boolean
  descriptionJob: DescJob
}

const fmtBRL = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)

const isPending = (job: DescJob) =>
  job?.status === 'queued' || job?.status === 'processing'

export default function DishList({ initialDishes }: { initialDishes: DishItem[] }) {
  const router = useRouter()
  const [dishes, setDishes] = useState(initialDishes)
  const [archiving, setArchiving] = useState<string | null>(null)
  const [regenerating, setRegenerating] = useState<string | null>(null)

  const pendingKey = dishes
    .filter((d) => isPending(d.descriptionJob))
    .map((d) => d.id)
    .join(',')

  useEffect(() => {
    if (!pendingKey) return

    const pendingIds = pendingKey.split(',')
    const intervals = pendingIds.map((dishId) => {
      const iv = setInterval(async () => {
        try {
          const res = await fetch(`/api/dishes/${dishId}`)
          if (!res.ok) return
          const { dish: updated, description_job } = await res.json()
          setDishes((prev) =>
            prev.map((d) =>
              d.id === dishId
                ? { ...d, description: updated.description, descriptionJob: description_job }
                : d,
            ),
          )
          if (!isPending(description_job)) {
            clearInterval(iv)
          }
        } catch {
          // silent — will retry on next tick
        }
      }, 3000)
      return iv
    })

    return () => intervals.forEach(clearInterval)
  }, [pendingKey])

  const archive = async (dishId: string) => {
    if (!confirm('Arquivar este prato? Ele não aparecerá mais no cardápio.')) return
    setArchiving(dishId)
    try {
      const res = await fetch(`/api/dishes/${dishId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ archived: true }),
      })
      if (res.ok) {
        setDishes((prev) => prev.filter((d) => d.id !== dishId))
        router.refresh()
      } else {
        alert('Erro ao arquivar prato. Tente novamente.')
      }
    } finally {
      setArchiving(null)
    }
  }

  const regenerate = async (dishId: string) => {
    setRegenerating(dishId)
    try {
      const res = await fetch(`/api/dishes/${dishId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regenerate_description: true }),
      })
      if (res.ok) {
        setDishes((prev) =>
          prev.map((d) =>
            d.id === dishId ? { ...d, descriptionJob: { status: 'queued', result_text: null } } : d,
          ),
        )
      } else {
        const data = await res.json().catch(() => ({}))
        if (res.status === 402) {
          alert(data.error ?? 'Limite de gerações de IA atingido. Faça upgrade do plano.')
        } else {
          alert('Erro ao solicitar nova descrição. Tente novamente.')
        }
      }
    } finally {
      setRegenerating(null)
    }
  }

  if (dishes.length === 0) return null

  return (
    <div className="space-y-3 pb-4">
      {dishes.map((dish) => (
        <div key={dish.id} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex gap-3 p-3">
            {dish.photo_enhanced_url ? (
              <img
                src={dish.photo_enhanced_url}
                alt={dish.name}
                className="w-20 h-20 rounded-lg object-cover flex-shrink-0"
              />
            ) : (
              <div className="w-20 h-20 rounded-lg bg-gray-100 flex-shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-gray-900 truncate">{dish.name}</p>
              <p className="text-orange-600 font-medium text-sm mt-0.5">{fmtBRL(dish.price_cents)}</p>
              <DescriptionStatus job={dish.descriptionJob} description={dish.description} />
            </div>
          </div>

          <div className="border-t border-gray-100 grid grid-cols-4">
            <Link
              href={`/dashboard/dishes/${dish.id}`}
              className="flex items-center justify-center py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 min-h-[44px] border-r border-gray-100"
            >
              Editar
            </Link>
            <button
              onClick={() => regenerate(dish.id)}
              disabled={!!regenerating || isPending(dish.descriptionJob)}
              className="flex items-center justify-center py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 min-h-[44px] border-r border-gray-100 disabled:opacity-40"
            >
              {regenerating === dish.id ? '...' : 'Descrição'}
            </button>
            <Link
              href={`/dashboard/dishes/${dish.id}/post`}
              className="flex items-center justify-center py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 min-h-[44px] border-r border-gray-100"
            >
              Post
            </Link>
            <button
              onClick={() => archive(dish.id)}
              disabled={archiving === dish.id}
              className="flex items-center justify-center py-3 text-sm font-medium text-red-600 hover:bg-red-50 min-h-[44px] disabled:opacity-40"
            >
              {archiving === dish.id ? '...' : 'Arquivar'}
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

function DescriptionStatus({
  job,
  description,
}: {
  job: DescJob
  description: string | null
}) {
  if (job?.status === 'queued') {
    return <p className="text-xs text-amber-600 mt-1.5">Na fila...</p>
  }
  if (job?.status === 'processing') {
    return <p className="text-xs text-blue-600 mt-1.5 animate-pulse">Gerando descrição...</p>
  }
  if (job?.status === 'failed') {
    return <p className="text-xs text-red-500 mt-1.5">Descrição falhou</p>
  }
  if (description) {
    return <p className="text-xs text-gray-500 mt-1.5 line-clamp-2">{description}</p>
  }
  return <p className="text-xs text-gray-400 mt-1.5">Sem descrição</p>
}
