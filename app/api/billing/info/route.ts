import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { log } from '@/lib/log'
import * as Sentry from '@sentry/nextjs'

export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    const service = createServiceClient()
    const { data: restaurant, error: restError } = await service
      .from('restaurants')
      .select('plan, stripe_customer_id, stripe_subscription_id, current_period_end')
      .eq('owner_user_id', user.id)
      .single()

    if (restError || !restaurant) {
      return NextResponse.json(
        { error: 'Restaurante não encontrado' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      plan: restaurant.plan,
      stripe_customer_id: restaurant.stripe_customer_id,
      stripe_subscription_id: restaurant.stripe_subscription_id,
      current_period_end: restaurant.current_period_end,
    })
  } catch (err) {
    Sentry.captureException(err)
    log.error('billing info error', { route: '/api/billing/info' })
    return NextResponse.json(
      { error: 'Não foi possível carregar as informações de cobrança.' },
      { status: 500 }
    )
  }
}
