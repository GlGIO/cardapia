'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

type ArchivedDish = {
  id: string
  name: string
  price_cents: number
  photo_enhanced_url: string | null
}

const fmtBRL = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)

export default function ArchivedList({ initialDishes }: { initialDishes: ArchivedDish[] }) {
  const router = useRouter()
  const [dishes, setDishes] = useState(initialDishes)
  const [restoringId, setRestoringId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const unarchive = async (dishId: string) => {
    setRestoringId(dishId)
    setError(null)
    try {
      const res = await fetch(`/api/dishes/${dishId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ archived: false }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'Erro ao desarquivar prato.')
        return
      }
      setDishes((prev) => prev.filter((d) => d.id !== dishId))
      router.refresh()
    } finally {
      setRestoringId(null)
    }
  }

  if (dishes.length === 0) {
    return <p className="text-center text-gray-400 text-sm py-14">Nenhum prato arquivado.</p>
  }

  return (
    <div className="space-y-3 pb-6">
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {dishes.map((dish) => (
        <div
          key={dish.id}
          className="bg-white border border-gray-200 rounded-xl flex items-center gap-3 p-3"
        >
          {dish.photo_enhanced_url ? (
            <img
              src={dish.photo_enhanced_url}
              alt={dish.name}
              className="w-16 h-16 rounded-lg object-cover flex-shrink-0 opacity-60"
            />
          ) : (
            <div className="w-16 h-16 rounded-lg bg-gray-100 flex-shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <p className="font-medium text-gray-600 truncate">{dish.name}</p>
            <p className="text-sm text-gray-400 mt-0.5">{fmtBRL(dish.price_cents)}</p>
          </div>
          <button
            onClick={() => unarchive(dish.id)}
            disabled={restoringId === dish.id}
            className="flex-shrink-0 border border-orange-300 text-orange-600 hover:bg-orange-50 text-sm font-medium rounded-lg px-3 py-2 min-h-[44px] transition-colors disabled:opacity-40"
          >
            {restoringId === dish.id ? '...' : 'Restaurar'}
          </button>
        </div>
      ))}
    </div>
  )
}
