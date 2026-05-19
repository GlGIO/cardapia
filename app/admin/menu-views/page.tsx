import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { assertAdmin } from '@/lib/admin/allowlist'

export default async function AdminMenuViewsPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  assertAdmin(user)

  const service = createServiceClient()

  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10)

  // Lifetime hits per restaurant
  const { data: lifetimeRows } = await service
    .from('menu_views')
    .select('restaurant_id, hits')

  // Monthly hits per restaurant
  const { data: monthlyRows } = await service
    .from('menu_views')
    .select('restaurant_id, hits')
    .gte('day', monthStart)

  const { data: restaurants } = await service
    .from('restaurants')
    .select('id, name, slug, plan')

  const restaurantMap = new Map((restaurants ?? []).map((r) => [r.id, r]))

  const lifetimeMap = new Map<string, number>()
  for (const row of lifetimeRows ?? []) {
    lifetimeMap.set(row.restaurant_id, (lifetimeMap.get(row.restaurant_id) ?? 0) + (row.hits ?? 0))
  }

  const monthlyMap = new Map<string, number>()
  for (const row of monthlyRows ?? []) {
    monthlyMap.set(row.restaurant_id, (monthlyMap.get(row.restaurant_id) ?? 0) + (row.hits ?? 0))
  }

  const allIds = Array.from(lifetimeMap.keys())
  const rows = allIds
    .map((id) => ({
      id,
      restaurant: restaurantMap.get(id),
      monthly: monthlyMap.get(id) ?? 0,
      lifetime: lifetimeMap.get(id) ?? 0,
    }))
    .sort((a, b) => b.lifetime - a.lifetime)
    .slice(0, 100)

  const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(now)

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-gray-900">Visualizações do cardápio</h1>
      <p className="text-sm text-gray-500">Top 100 restaurantes · mês atual: {monthLabel}</p>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-gray-600">#</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Restaurante</th>
              <th className="px-4 py-3 text-left font-medium text-gray-600">Plano</th>
              <th className="px-4 py-3 text-right font-medium text-gray-600">Visualizações (mês)</th>
              <th className="px-4 py-3 text-right font-medium text-gray-600">Visualizações (total)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row, idx) => (
              <tr key={row.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3 text-gray-400 text-xs">{idx + 1}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900">
                    {row.restaurant?.name ?? (
                      <span className="text-gray-400 font-mono text-xs">{row.id.slice(0, 8)}…</span>
                    )}
                  </div>
                  {row.restaurant?.slug && (
                    <div className="text-xs text-gray-400 font-mono">{row.restaurant.slug}</div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <PlanBadge plan={row.restaurant?.plan ?? '—'} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                  {row.monthly.toLocaleString('pt-BR')}
                </td>
                <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-900">
                  {row.lifetime.toLocaleString('pt-BR')}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-gray-400">
                  Nenhuma visualização registrada.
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
