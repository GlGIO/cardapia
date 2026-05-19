import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { Resend } from 'resend'
import * as Sentry from '@sentry/nextjs'
import { stripe } from '@/lib/billing/stripe'
import { createServiceClient } from '@/lib/supabase/service'
import { log } from '@/lib/log'

export const dynamic = 'force-dynamic'

const FROM_EMAIL = 'no-reply@cardapio.ai'

function priceIdToPlan(priceId: string): 'starter' | 'pro' | null {
  if (priceId === process.env.BILLING_STRIPE_PRICE_STARTER) return 'starter'
  if (priceId === process.env.BILLING_STRIPE_PRICE_PRO) return 'pro'
  return null
}

function toCustomerId(val: string | Stripe.Customer | Stripe.DeletedCustomer | null): string | null {
  if (!val) return null
  return typeof val === 'string' ? val : val.id
}

function toSubscriptionId(val: string | Stripe.Subscription | null | undefined): string | null {
  if (!val) return null
  return typeof val === 'string' ? val : val.id
}

// In the 2026-04-22.dahlia API, current_period_end lives on the subscription item, not the subscription
function subPeriodEnd(subscription: Stripe.Subscription): string | null {
  const item = subscription.items.data[0]
  if (!item?.current_period_end) return null
  return new Date(item.current_period_end * 1000).toISOString()
}

async function getRestaurantByCustomer(stripeCustomerId: string) {
  const service = createServiceClient()
  const { data } = await service
    .from('restaurants')
    .select('id, name, plan, owner_user_id, seasonal_mode_active, slug')
    .eq('stripe_customer_id', stripeCustomerId)
    .single()
  return data
}

async function getOwnerEmail(ownerUserId: string): Promise<string | null> {
  const service = createServiceClient()
  const {
    data: { user },
  } = await service.auth.admin.getUserById(ownerUserId)
  return user?.email ?? null
}

async function applyActivePlan(subscription: Stripe.Subscription) {
  const cId = toCustomerId(subscription.customer)
  if (!cId) return

  const priceId = subscription.items.data[0]?.price.id
  if (!priceId) return

  const plan = priceIdToPlan(priceId)
  if (!plan) {
    log.warn('unknown price ID in subscription', { route: 'POST /api/billing/webhook' })
    return
  }

  const service = createServiceClient()
  await service
    .from('restaurants')
    .update({
      plan,
      stripe_subscription_id: subscription.id,
      current_period_end: subPeriodEnd(subscription),
    })
    .eq('stripe_customer_id', cId)
}

async function applyDowngrade(subscription: Stripe.Subscription) {
  const cId = toCustomerId(subscription.customer)
  if (!cId) return

  const restaurant = await getRestaurantByCustomer(cId)
  if (!restaurant) return

  const service = createServiceClient()

  const updates: {
    plan: string
    stripe_subscription_id: null
    current_period_end: null
    seasonal_mode_active?: boolean
  } = {
    plan: 'free',
    stripe_subscription_id: null,
    current_period_end: null,
  }

  // Non-destructive: if seasonal was on and free plan doesn't support it, turn it off
  if (restaurant.seasonal_mode_active) {
    updates.seasonal_mode_active = false
  }

  await service.from('restaurants').update(updates).eq('id', restaurant.id)

  log.info('plan downgraded to free', {
    route: 'POST /api/billing/webhook',
    restaurant_id: restaurant.id,
  })

  // Send downgrade notice
  const email = await getOwnerEmail(restaurant.owner_user_id)
  if (email) {
    const resend = new Resend(process.env.RESEND_API_KEY)
    await resend.emails.send({
      from: FROM_EMAIL,
      to: email,
      subject: 'Sua assinatura foi encerrada — Cardápio.AI',
      html: `
        <p>Olá,</p>
        <p>Sua assinatura do Cardápio.AI foi encerrada e sua conta foi migrada para o plano gratuito.</p>
        <p>Seus pratos e cardápio continuam ativos. Algumas funcionalidades foram desativadas conforme os limites do plano gratuito.</p>
        <p>Para reativar, acesse o <a href="${process.env.NEXT_PUBLIC_APP_BASE_URL}/dashboard/billing">painel de cobrança</a>.</p>
        <p>Cardápio.AI</p>
      `,
    })
  }
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text()
  const sig = req.headers.get('stripe-signature')

  if (!sig) {
    return NextResponse.json({ error: 'Assinatura ausente' }, { status: 400 })
  }

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET!)
  } catch {
    log.warn('webhook signature verification failed', { route: 'POST /api/billing/webhook' })
    return NextResponse.json({ error: 'Assinatura inválida' }, { status: 400 })
  }

  const service = createServiceClient()

  // Idempotency — insert event ID; skip if already processed
  const { error: dedupError } = await service
    .from('stripe_events')
    .insert({ id: event.id, processed_at: new Date().toISOString() })

  if (dedupError) {
    if (dedupError.code === '23505') {
      return new NextResponse(null, { status: 200 })
    }
    Sentry.captureException(dedupError)
    log.error('stripe_events insert failed', { route: 'POST /api/billing/webhook' })
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session
        if (session.mode !== 'subscription' || !session.subscription) break

        const subId = toSubscriptionId(session.subscription)
        if (!subId) break

        const sub = await stripe.subscriptions.retrieve(subId)
        if (['active', 'trialing'].includes(sub.status)) {
          await applyActivePlan(sub)
        }
        break
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const sub = event.data.object as Stripe.Subscription
        if (['active', 'trialing'].includes(sub.status)) {
          await applyActivePlan(sub)
        } else if (['canceled', 'unpaid'].includes(sub.status)) {
          await applyDowngrade(sub)
        }
        break
      }

      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription
        await applyDowngrade(sub)
        break
      }

      case 'invoice.payment_failed': {
        // Let Stripe dunning handle it — do not downgrade
        break
      }

      case 'invoice.paid': {
        const invoice = event.data.object as Stripe.Invoice
        const cId = toCustomerId(invoice.customer)
        if (!cId) break

        const restaurant = await getRestaurantByCustomer(cId)
        if (!restaurant) break

        // Idempotently update period end and ensure correct plan
        // In 2026-04-22.dahlia API, subscription is at invoice.parent.subscription_details.subscription
        const subRef = invoice.parent?.subscription_details?.subscription
        const subId = toSubscriptionId(subRef ?? null)
        if (subId) {
          const sub = await stripe.subscriptions.retrieve(subId)
          const priceId = sub.items.data[0]?.price.id ?? ''
          const plan = priceIdToPlan(priceId)
          if (plan) {
            await service
              .from('restaurants')
              .update({
                plan,
                current_period_end: subPeriodEnd(sub),
              })
              .eq('id', restaurant.id)
          }
        }

        // Send receipt for non-zero invoices
        if (invoice.amount_paid > 0) {
          const email = await getOwnerEmail(restaurant.owner_user_id)
          if (email) {
            const amountBrl = new Intl.NumberFormat('pt-BR', {
              style: 'currency',
              currency: 'BRL',
            }).format(invoice.amount_paid / 100)
            const resend = new Resend(process.env.RESEND_API_KEY)
            await resend.emails.send({
              from: FROM_EMAIL,
              to: email,
              subject: 'Recibo de pagamento — Cardápio.AI',
              html: `
                <p>Olá,</p>
                <p>Recebemos seu pagamento de <strong>${amountBrl}</strong>. Obrigado por assinar o Cardápio.AI!</p>
                <p>Acesse seu <a href="${process.env.NEXT_PUBLIC_APP_BASE_URL}/dashboard">painel</a> para gerenciar seu cardápio.</p>
                <p>Cardápio.AI</p>
              `,
            })
          }
        }
        break
      }
    }
  } catch (err) {
    Sentry.captureException(err)
    log.error('webhook processing error', { route: 'POST /api/billing/webhook' })
    // Return 200 — event is already deduped; Stripe retrying would be a no-op
  }

  return new NextResponse(null, { status: 200 })
}
