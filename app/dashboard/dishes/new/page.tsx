import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import AddDishForm from '../../_components/add-dish-form'

export default async function NewDishPage() {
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

  const { data: categories } = await service
    .from('categories')
    .select('id, name')
    .eq('restaurant_id', restaurant.id)
    .order('position', { ascending: true })

  return (
    <main className="max-w-lg mx-auto px-4 pt-6">
      <div className="flex items-center gap-3 mb-6">
        <a href="/dashboard" className="text-gray-500 hover:text-gray-700 min-h-[44px] flex items-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </a>
        <h1 className="text-xl font-bold text-gray-900">Novo prato</h1>
      </div>

      <AddDishForm categories={categories ?? []} />
    </main>
  )
}
