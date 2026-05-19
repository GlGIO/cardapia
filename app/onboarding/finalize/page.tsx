import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import FinalizeClient from './_components/finalize-client'

export default async function FinalizePage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const service = createServiceClient()

  const { data: restaurant } = await service
    .from('restaurants')
    .select('id, slug, name, qr_locked, qr_png_url')
    .eq('owner_user_id', user.id)
    .single()

  if (!restaurant) redirect('/onboarding')

  const { data: dishes } = await service
    .from('dishes')
    .select('id, name, price_cents, description')
    .eq('restaurant_id', restaurant.id)
    .eq('archived', false)
    .order('position')

  const dishIds = (dishes ?? []).map((d) => d.id)

  const { data: pendingJobs } = dishIds.length
    ? await service
        .from('ai_jobs')
        .select('dish_id')
        .in('dish_id', dishIds)
        .eq('kind', 'description')
        .in('status', ['queued', 'processing'])
    : { data: [] }

  const pendingDishIds = new Set((pendingJobs ?? []).map((j) => j.dish_id))

  const dishList = (dishes ?? []).map((d) => ({
    id: d.id,
    name: d.name,
    price_cents: d.price_cents,
    hasDescription: !!d.description,
    generatingDescription: pendingDishIds.has(d.id),
  }))

  return (
    <FinalizeClient
      slug={restaurant.slug}
      restaurantName={restaurant.name}
      dishes={dishList}
      alreadyLocked={restaurant.qr_locked}
      existingQrUrl={restaurant.qr_png_url}
    />
  )
}
