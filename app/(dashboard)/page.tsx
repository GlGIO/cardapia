import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import SeasonalToggle from './_components/seasonal-toggle'

export default async function DashboardPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const service = createServiceClient()
  const { data: restaurant } = await service
    .from('restaurants')
    .select('id, name, slug, plan, qr_locked, qr_png_url, seasonal_mode_active')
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
    <main className="min-h-screen p-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">{restaurant.name}</h1>

      <section className="border border-gray-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-gray-700 mb-2">Configurações do cardápio</h2>
        <SeasonalToggle
          restaurantId={restaurant.id}
          enabled={restaurant.seasonal_mode_active ?? false}
          planSupports={planRow?.seasonal_enabled ?? false}
        />
      </section>

      {restaurant.qr_locked && restaurant.qr_png_url ? (
        <section className="border border-gray-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-gray-700">QR code do cardápio</h2>

          <div className="flex justify-center">
            <img
              src={restaurant.qr_png_url}
              alt="QR code do cardápio"
              className="w-40 h-40 rounded-lg border border-gray-200"
            />
          </div>

          <div className="bg-orange-50 border border-orange-200 rounded-lg p-3">
            <p className="text-xs text-gray-500 mb-1">Endereço do cardápio</p>
            <a
              href={menuUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-sm text-orange-700 break-all hover:underline"
            >
              {menuUrl}
            </a>
          </div>

          <a
            href={restaurant.qr_png_url}
            download={`qr-${restaurant.slug}.png`}
            className="block w-full text-center bg-orange-500 hover:bg-orange-600 text-white font-semibold rounded-lg py-3 transition-colors"
          >
            Baixar QR code para impressão
          </a>
        </section>
      ) : (
        <section className="border border-dashed border-gray-300 rounded-xl p-6 text-center space-y-3">
          <p className="text-gray-500 text-sm">
            Seu QR code ainda não foi gerado.
          </p>
          <Link
            href="/onboarding/finalize"
            className="inline-block bg-orange-500 hover:bg-orange-600 text-white font-semibold rounded-lg px-6 py-3 transition-colors"
          >
            Gerar QR code
          </Link>
        </section>
      )}
    </main>
  )
}
