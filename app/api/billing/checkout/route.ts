import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { stripe, createCheckoutSession } from '@/lib/billing/stripe'
import { log } from '@/lib/log'
import * as Sentry from '@sentry/nextjs'

const bodySchema = z.object({
  plan: z.enum(['starter', 'pro'], { message: 'Plano inválido' }),
})

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    const body = await request.json()
    const parsed = bodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos' },
        { status: 400 }
      )
    }

    const { plan } = parsed.data
    const priceIdMap: Record<string, string | undefined> = {
      starter: process.env.BILLING_STRIPE_PRICE_STARTER,
      pro: process.env.BILLING_STRIPE_PRICE_PRO,
    }
    const priceId = priceIdMap[plan]
    if (!priceId) {
      return NextResponse.json(
        { error: 'Plano não configurado. Entre em contato com o suporte.' },
        { status: 500 }
      )
    }

    const service = createServiceClient()
    const { data: restaurant, error: restError } = await service
      .from('restaurants')
      .select('id, name, plan, stripe_customer_id')
      .eq('owner_user_id', user.id)
      .single()

    if (restError || !restaurant) {
      return NextResponse.json(
        { error: 'Restaurante não encontrado' },
        { status: 404 }
      )
    }

    let customerId = restaurant.stripe_customer_id

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: restaurant.name,
        metadata: { restaurant_id: restaurant.id, owner_user_id: user.id },
      })
      customerId = customer.id

      await service
        .from('restaurants')
        .update({ stripe_customer_id: customerId })
        .eq('id', restaurant.id)

      log.info('stripe customer created', {
        route: '/api/billing/checkout',
        user_id: user.id,
        restaurant_id: restaurant.id,
      })
    }

    const baseUrl = process.env.NEXT_PUBLIC_APP_BASE_URL!
    const session = await createCheckoutSession({
      customerId,
      priceId,
      restaurantId: restaurant.id,
      successUrl: `${baseUrl}/dashboard/billing?checkout=success`,
      cancelUrl: `${baseUrl}/dashboard/billing?checkout=cancel`,
    })

    log.info('checkout session created', {
      route: '/api/billing/checkout',
      user_id: user.id,
      restaurant_id: restaurant.id,
    })

    return NextResponse.json({ url: session.url }, { status: 200 })
  } catch (err) {
    Sentry.captureException(err)
    log.error('checkout session error', { route: '/api/billing/checkout' })
    return NextResponse.json(
      { error: 'Não foi possível iniciar o checkout. Tente novamente.' },
      { status: 500 }
    )
  }
}
