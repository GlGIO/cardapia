import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import SettingsForm from '../_components/settings-form'

export default async function SettingsPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const service = createServiceClient()

  const { data: restaurant } = await service
    .from('restaurants')
    .select('id, name, slug, plan, logo_url, qr_locked, qr_png_url, seasonal_mode_active')
    .eq('owner_user_id', user.id)
    .single()

  if (!restaurant) redirect('/onboarding')

  const { data: planRow } = await service
    .from('plans')
    .select('seasonal_enabled')
    .eq('code', restaurant.plan)
    .single()

  const menuUrl = `${process.env.NEXT_PUBLIC_APP_BASE_URL}/r/${restaurant.slug}`

  return (
    <main className="max-w-lg mx-auto px-4 pt-6">
      <h1 className="text-xl font-bold text-gray-900 mb-4">Ajustes</h1>
      <SettingsForm
        restaurant={{
          id: restaurant.id,
          name: restaurant.name,
          slug: restaurant.slug,
          logoUrl: restaurant.logo_url,
          qrLocked: restaurant.qr_locked,
          qrPngUrl: restaurant.qr_png_url,
          seasonalModeActive: restaurant.seasonal_mode_active,
        }}
        seasonalEnabled={planRow?.seasonal_enabled ?? false}
        menuUrl={menuUrl}
      />
    </main>
  )
}
