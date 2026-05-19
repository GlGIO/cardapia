import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import ArchivedList from '../_components/archived-list'

export default async function ArchivedPage() {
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

  const { data: dishes } = await service
    .from('dishes')
    .select('id, name, price_cents, photo_enhanced_url')
    .eq('restaurant_id', restaurant.id)
    .eq('archived', true)
    .order('updated_at', { ascending: false })

  return (
    <main className="max-w-lg mx-auto px-4 pt-6">
      <h1 className="text-xl font-bold text-gray-900 mb-4">Pratos arquivados</h1>

      {(dishes?.length ?? 0) === 0 ? (
        <p className="text-center text-gray-400 text-sm py-14">Nenhum prato arquivado.</p>
      ) : (
        <ArchivedList initialDishes={dishes ?? []} />
      )}
    </main>
  )
}
