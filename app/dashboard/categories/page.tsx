import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import CategoriesManager from '../_components/categories-manager'

export default async function CategoriesPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const service = createServiceClient()

  const { data: restaurant } = await service
    .from('restaurants')
    .select('id')
    .eq('owner_user_id', user.id)
    .single()

  if (!restaurant) redirect('/onboarding')

  const { data: categories } = await service
    .from('categories')
    .select('id, name, position')
    .eq('restaurant_id', restaurant.id)
    .order('position', { ascending: true })

  return (
    <main className="max-w-lg mx-auto px-4 pt-6">
      <h1 className="text-xl font-bold text-gray-900 mb-4">Categorias</h1>
      <CategoriesManager initialCategories={categories ?? []} />
    </main>
  )
}
