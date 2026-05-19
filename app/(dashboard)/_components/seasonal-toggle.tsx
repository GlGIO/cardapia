'use client'

import { useOptimistic, useTransition } from 'react'

interface Props {
  restaurantId: string
  enabled: boolean
  planSupports: boolean
}

export default function SeasonalToggle({ enabled, planSupports }: Props) {
  const [optimistic, setOptimistic] = useOptimistic(enabled)
  const [isPending, startTransition] = useTransition()

  async function toggle() {
    if (!planSupports) return

    const next = !optimistic
    startTransition(async () => {
      setOptimistic(next)
      const res = await fetch('/api/restaurants', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seasonal_mode_active: next }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        const msg =
          res.status === 402
            ? 'O modo sazonal não está disponível no seu plano.'
            : body.error ?? 'Erro ao atualizar. Tente novamente.'
        setOptimistic(!next)
        alert(msg)
      }
    })
  }

  if (!planSupports) {
    return (
      <div className="flex items-center justify-between py-4 border-t border-gray-100">
        <div>
          <p className="text-sm font-medium text-gray-700">Modo sazonal</p>
          <p className="text-xs text-gray-400 mt-0.5">Disponível nos planos Starter e Pro</p>
        </div>
        <span className="text-xs text-orange-500 font-medium">Upgrade necessário</span>
      </div>
    )
  }

  return (
    <div className="flex items-center justify-between py-4 border-t border-gray-100">
      <div>
        <p className="text-sm font-medium text-gray-700">Modo sazonal</p>
        <p className="text-xs text-gray-400 mt-0.5">
          {optimistic ? 'Ativo — só pratos sazonais aparecem no cardápio' : 'Inativo — cardápio completo visível'}
        </p>
      </div>
      <button
        onClick={toggle}
        disabled={isPending}
        aria-pressed={optimistic}
        aria-label={optimistic ? 'Desativar modo sazonal' : 'Ativar modo sazonal'}
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:opacity-60 ${
          optimistic ? 'bg-orange-500' : 'bg-gray-300'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            optimistic ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  )
}
