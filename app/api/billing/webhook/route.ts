import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import * as Sentry from '@sentry/nextjs'
import { stripe } from '@/lib/billing/stripe'
import { createServiceClient } from '@/lib/supabase/service'
import { log } from '@/lib/log'
import { sendEmail } from '@/lib/email/resend'

export const dynamic = 'force-dynamic'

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
    await sendEmail({
      to: email,
      template: 'downgrade_notice',
      vars: { restaurantName: restaurant.name },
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
            const date = new Intl.DateTimeFormat('pt-BR', {
              timeZone: 'America/Sao_Paulo',
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
            }).format(new Date(invoice.created * 1000))
            const priceDetails = invoice.lines?.data[0]?.pricing?.price_details?.price
            const priceId = (typeof priceDetails === 'string' ? priceDetails : priceDetails?.id) ?? ''
            const plan = priceIdToPlan(priceId) ?? ('starter' as const)
            await sendEmail({
              to: email,
              template: 'payment_receipt',
              vars: {
                restaurantName: restaurant.name,
                invoiceNumber: invoice.number ?? invoice.id,
                amountBrl,
                plan,
                date,
              },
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
