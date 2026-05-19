'use client'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'

interface BillingInfo {
  plan: string
  stripe_customer_id: string | null
  stripe_subscription_id: string | null
  current_period_end: string | null
}

const PLAN_LABELS: Record<string, string> = {
  free: 'Grátis',
  starter: 'Starter',
  pro: 'Pro',
}

const PLAN_DESCRIPTIONS: Record<string, string> = {
  free: 'Até 5 pratos, sem geração de IA.',
  starter: 'Até 30 pratos e 50 gerações de IA por mês.',
  pro: 'Pratos ilimitados, 200 gerações de IA, modo sazonal.',
}

export default function BillingPage() {
  const searchParams = useSearchParams()
  const checkoutStatus = searchParams.get('checkout')

  const [billing, setBilling] = useState<BillingInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/billing/info')
      .then(r => r.json())
      .then(data => {
        if (data.error) setError(data.error)
        else setBilling(data)
      })
      .catch(() => setError('Não foi possível carregar as informações de cobrança.'))
      .finally(() => setLoading(false))
  }, [])

  async function handleUpgrade(planKey: string, planLabel: string) {
    setActionLoading(planLabel)
    setError(null)
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: planKey }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Erro ao iniciar o checkout.')
        return
      }
      window.location.href = data.url
    } catch {
      setError('Não foi possível iniciar o checkout. Tente novamente.')
    } finally {
      setActionLoading(null)
    }
  }

  async function handlePortal() {
    setActionLoading('portal')
    setError(null)
    try {
      const res = await fetch('/api/billing/portal', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Erro ao acessar o portal.')
        return
      }
      window.location.href = data.url
    } catch {
      setError('Não foi possível acessar o portal. Tente novamente.')
    } finally {
      setActionLoading(null)
    }
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Plano e cobrança</h1>

      {checkoutStatus === 'success' && (
        <div className="mb-4 rounded-lg bg-green-50 border border-green-200 p-4 text-green-800 text-sm">
          Assinatura ativada com sucesso! Bem-vindo ao novo plano.
        </div>
      )}
      {checkoutStatus === 'cancel' && (
        <div className="mb-4 rounded-lg bg-yellow-50 border border-yellow-200 p-4 text-yellow-800 text-sm">
          O checkout foi cancelado. Você ainda está no plano atual.
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 p-4 text-red-800 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-32 flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : billing ? (
        <div className="space-y-6">
          {/* Current plan */}
          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1">
              Plano atual
            </p>
            <p className="text-2xl font-bold text-gray-900">
              {PLAN_LABELS[billing.plan] ?? billing.plan}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              {PLAN_DESCRIPTIONS[billing.plan] ?? ''}
            </p>
            {billing.current_period_end && (
              <p className="mt-2 text-xs text-gray-400">
                Renova em{' '}
                {new Intl.DateTimeFormat('pt-BR', {
                  timeZone: 'America/Sao_Paulo',
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                }).format(new Date(billing.current_period_end))}
              </p>
            )}
          </div>

          {/* Upgrade options */}
          {billing.plan === 'free' && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-gray-700">Fazer upgrade</h2>
              <button
                onClick={() => handleUpgrade('starter', 'Starter')}
                disabled={!!actionLoading}
                className="w-full rounded-xl border border-orange-200 bg-orange-50 p-4 text-left hover:bg-orange-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-orange-700">Starter</p>
                    <p className="text-sm text-gray-500 mt-0.5">
                      30 pratos · 50 gerações de IA/mês
                    </p>
                  </div>
                  {actionLoading === 'Starter' ? (
                    <div className="w-5 h-5 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <svg className="w-5 h-5 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  )}
                </div>
              </button>
              <button
                onClick={() => handleUpgrade('pro', 'Pro')}
                disabled={!!actionLoading}
                className="w-full rounded-xl border border-orange-400 bg-orange-500 p-4 text-left hover:bg-orange-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-white">Pro</p>
                    <p className="text-sm text-orange-100 mt-0.5">
                      Pratos ilimitados · 200 gerações/mês · Modo sazonal
                    </p>
                  </div>
                  {actionLoading === 'Pro' ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  )}
                </div>
              </button>
            </div>
          )}

          {billing.plan === 'starter' && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-gray-700">Fazer upgrade</h2>
              <button
                onClick={() => handleUpgrade('pro', 'Pro')}
                disabled={!!actionLoading}
                className="w-full rounded-xl border border-orange-400 bg-orange-500 p-4 text-left hover:bg-orange-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-white">Upgrade para Pro</p>
                    <p className="text-sm text-orange-100 mt-0.5">
                      Pratos ilimitados · 200 gerações/mês · Modo sazonal
                    </p>
                  </div>
                  {actionLoading === 'Pro' ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  )}
                </div>
              </button>
            </div>
          )}

          {/* Manage subscription */}
          {billing.stripe_customer_id && (
            <button
              onClick={handlePortal}
              disabled={!!actionLoading}
              className="w-full rounded-xl border border-gray-200 bg-white p-4 text-left hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-gray-800">Gerenciar assinatura</p>
                  <p className="text-sm text-gray-500 mt-0.5">
                    Alterar forma de pagamento, cancelar ou ver histórico de faturas
                  </p>
                </div>
                {actionLoading === 'portal' ? (
                  <div className="w-5 h-5 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                )}
              </div>
            </button>
          )}
        </div>
      ) : null}
    </div>
  )
}
