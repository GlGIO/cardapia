import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import DishList from './_components/dish-list'

export default async function DashboardPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const service = createServiceClient()

  const { data: restaurant } = await service
    .from('restaurants')
    .select('id, name, slug, plan')
    .eq('owner_user_id', user.id)
    .single()

  if (!restaurant) redirect('/onboarding')

  const { data: planRow } = await service
    .from('plans')
    .select('dish_limit')
    .eq('code', restaurant.plan)
    .single()

  const { data: dishes } = await service
    .from('dishes')
    .select(
      'id, name, description, price_cents, photo_enhanced_url, is_seasonal_eligible, category_id, position, ingredients',
    )
    .eq('restaurant_id', restaurant.id)
    .eq('archived', false)
    .order('position', { ascending: true })

  const dishIds = (dishes ?? []).map((d) => d.id)
  const descriptionJobs: Record<string, { status: string; result_text: string | null }> = {}

  if (dishIds.length > 0) {
    const { data: jobs } = await service
      .from('ai_jobs')
      .select('dish_id, status, result_text, created_at')
      .in('dish_id', dishIds)
      .eq('kind', 'description')
      .order('created_at', { ascending: false })

    if (jobs) {
      for (const job of jobs) {
        if (job.dish_id && !descriptionJobs[job.dish_id]) {
          descriptionJobs[job.dish_id] = { status: job.status, result_text: job.result_text }
        }
      }
    }
  }

  const dishCount = dishes?.length ?? 0
  const dishLimit = planRow?.dish_limit ?? 3
  const atLimit = dishCount >= dishLimit

  const initialDishes = (dishes ?? []).map((d) => ({
    id: d.id,
    name: d.name,
    description: d.description,
    price_cents: d.price_cents,
    photo_enhanced_url: d.photo_enhanced_url,
    is_seasonal_eligible: d.is_seasonal_eligible,
    descriptionJob: descriptionJobs[d.id] ?? null,
  }))

  return (
    <main className="max-w-lg mx-auto px-4 pt-6">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold text-gray-900">{restaurant.name}</h1>
        {!atLimit && (
          <Link
            href="/dashboard/dishes/new"
            className="bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold rounded-lg px-4 flex items-center min-h-[44px] transition-colors"
          >
            + Novo prato
          </Link>
        )}
      </div>

      {atLimit && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4">
          <p className="text-sm font-semibold text-amber-800">
            Limite de {dishLimit} pratos atingido no plano {restaurant.plan}.
          </p>
          <p className="text-sm text-amber-700 mt-0.5">
            Faça upgrade para adicionar mais pratos ao cardápio.
          </p>
          <Link
            href="/dashboard/settings"
            className="mt-2 inline-block text-sm font-semibold text-orange-600 underline"
          >
            Ver planos
          </Link>
        </div>
      )}

      {dishCount === 0 && !atLimit && (
        <div className="text-center py-14 text-gray-400">
          <svg
            className="w-12 h-12 mx-auto mb-3 opacity-40"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M12 6v6m0 0v6m0-6h6m-6 0H6"
            />
          </svg>
          <p className="font-medium">Nenhum prato no cardápio ainda.</p>
          <p className="text-sm mt-1">Toque em &quot;+ Novo prato&quot; para começar.</p>
        </div>
      )}

      <DishList initialDishes={initialDishes} />
    </main>
  )
}
