import { redirect, notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import DishEditForm from '../../_components/dish-edit-form'

export default async function DishEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const service = createServiceClient()

  const { data: restaurant } = await service
    .from('restaurants')
    .select('id, plan')
    .eq('owner_user_id', user.id)
    .single()

  if (!restaurant) redirect('/onboarding')

  const { data: dish } = await service
    .from('dishes')
    .select('*')
    .eq('id', id)
    .eq('restaurant_id', restaurant.id)
    .single()

  if (!dish) notFound()

  const { data: categories } = await service
    .from('categories')
    .select('id, name')
    .eq('restaurant_id', restaurant.id)
    .order('position', { ascending: true })

  const { data: planRow } = await service
    .from('plans')
    .select('seasonal_enabled')
    .eq('code', restaurant.plan)
    .single()

  return (
    <main className="max-w-lg mx-auto px-4 pt-6">
      <div className="flex items-center gap-3 mb-6">
        <a href="/dashboard" className="text-gray-500 hover:text-gray-700 min-h-[44px] flex items-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </a>
        <h1 className="text-xl font-bold text-gray-900">Editar prato</h1>
      </div>

      <DishEditForm
        dish={dish}
        categories={categories ?? []}
        seasonalEnabled={planRow?.seasonal_enabled ?? false}
      />
    </main>
  )
}
