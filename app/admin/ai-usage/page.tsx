import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { assertAdmin } from '@/lib/admin/allowlist'

export default async function AdminAiUsagePage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  assertAdmin(user)

  const service = createServiceClient()

  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()

  // Aggregate lifetime usage per restaurant
  const { data: lifetimeRows } = await service
    .from('ai_usage')
    .select('restaurant_id, tokens, cost_cents')

  // Aggregate monthly usage per restaurant
  const { data: monthlyRows } = await service
    .from('ai_usage')
    .select('restaurant_id, tokens, cost_cents')
    .gte('created_at', monthStart)

  // Fetch restaurant names + plans
  const { data: restaurants } = await service
    .from('restaurants')
    .select('id, name, slug, plan')

  type Agg = { tokens: number; cost_cents: number }
  const lifetimeMap = new Map<string, Agg>()
  const monthlyMap = new Map<string, Agg>()

  for (const row of lifetimeRows ?? []) {
    const cur = lifetimeMap.get(row.restaurant_id) ?? { tokens: 0, cost_cents: 0 }
    lifetimeMap.set(row.restaurant_id, {
      tokens: cur.tokens + (row.tokens ?? 0),
      cost_cents: cur.cost_cents + (row.cost_cents ?? 0),
    })
  }

  for (const row of monthlyRows ?? []) {
    const cur = monthlyMap.get(row.restaurant_id) ?? { tokens: 0, cost_cents: 0 }
    monthlyMap.set(row.restaurant_id, {
      tokens: cur.tokens + (row.tokens ?? 0),
      cost_cents: cur.cost_cents + (row.cost_cents ?? 0),
    })
  }

  const restaurantMap = new Map((restaurants ?? []).map((r) => [r.id, r]))

  const allIds = Array.from(
    new Set([...lifetimeMap.keys(), ...monthlyMap.keys()])
  )

  const rows = allIds.map((id) => ({
    id,
    restaurant: restaurantMap.get(id),
    monthly: monthlyMap.get(id) ?? { tokens: 0, cost_cents: 0 },
    lifetime: lifetimeMap.get(id) ?? { tokens: 0, cost_cents: 0 },
  }))

  rows.sort((a, b) => b.lifetime.tokens - a.lifetime.tokens)

  const formatBrl = (cents: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)

  const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(now)

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-gray-900">Uso de IA por restaurante</h1>
      <p className="text-sm text-gray-500">Mês atual: {monthLabel}</p>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Restaurante</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Plano</th>
              <th className="px-4 py-3 text-right font-medium text-gray-600">Tokens mês</th>
              <th className="px-4 py-3 text-right font-medium text-gray-600">Custo mês</th>
              <th className="px-4 py-3 text-right font-medium text-gray-600">Tokens total</th>
              <th className="px-4 py-3 text-right font-medium text-gray-600">Custo total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900">
                    {row.restaurant?.name ?? <span className="text-gray-400 font-mono text-xs">{row.id.slice(0, 8)}…</span>}
                  </div>
                  {row.restaurant?.slug && (
                    <div className="text-xs text-gray-400 font-mono">{row.restaurant.slug}</div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <PlanBadge plan={row.restaurant?.plan ?? '—'} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                  {row.monthly.tokens.toLocaleString('pt-BR')}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                  {formatBrl(row.monthly.cost_cents)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                  {row.lifetime.tokens.toLocaleString('pt-BR')}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                  {formatBrl(row.lifetime.cost_cents)}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                  Nenhum uso registrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function PlanBadge({ plan }: { plan: string }) {
  const styles: Record<string, string> = {
    free: 'bg-gray-100 text-gray-700',
    starter: 'bg-blue-100 text-blue-800',
    pro: 'bg-orange-100 text-orange-800',
  }
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-medium ${styles[plan] ?? 'bg-gray-100 text-gray-700'}`}>
      {plan}
    </span>
  )
}
