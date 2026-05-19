import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { createPortalSession } from '@/lib/billing/stripe'
import { log } from '@/lib/log'
import * as Sentry from '@sentry/nextjs'

export async function POST() {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    const service = createServiceClient()
    const { data: restaurant, error: restError } = await service
      .from('restaurants')
      .select('id, stripe_customer_id')
      .eq('owner_user_id', user.id)
      .single()

    if (restError || !restaurant) {
      return NextResponse.json(
        { error: 'Restaurante não encontrado' },
        { status: 404 }
      )
    }

    if (!restaurant.stripe_customer_id) {
      return NextResponse.json(
        { error: 'Nenhuma assinatura ativa encontrada' },
        { status: 404 }
      )
    }

    const baseUrl = process.env.NEXT_PUBLIC_APP_BASE_URL!
    const session = await createPortalSession({
      customerId: restaurant.stripe_customer_id,
      returnUrl: `${baseUrl}/dashboard/billing`,
    })

    log.info('portal session created', {
      route: '/api/billing/portal',
      user_id: user.id,
      restaurant_id: restaurant.id,
    })

    return NextResponse.json({ url: session.url }, { status: 200 })
  } catch (err) {
    Sentry.captureException(err)
    log.error('portal session error', { route: '/api/billing/portal' })
    return NextResponse.json(
      { error: 'Não foi possível acessar o portal. Tente novamente.' },
      { status: 500 }
    )
  }
}
