import 'server-only'
import Stripe from 'stripe'

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2026-04-22.dahlia',
})

export function getAllowedPriceIds(): string[] {
  return [
    process.env.BILLING_STRIPE_PRICE_STARTER,
    process.env.BILLING_STRIPE_PRICE_PRO,
  ].filter(Boolean) as string[]
}

export async function createCheckoutSession({
  customerId,
  priceId,
  restaurantId,
  successUrl,
  cancelUrl,
}: {
  customerId: string
  priceId: string
  restaurantId: string
  successUrl: string
  cancelUrl: string
}): Promise<Stripe.Checkout.Session> {
  return stripe.checkout.sessions.create({
    customer: customerId,
    mode: 'subscription',
    currency: 'brl',
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: { restaurant_id: restaurantId },
    subscription_data: { metadata: { restaurant_id: restaurantId } },
  })
}

export async function createPortalSession({
  customerId,
  returnUrl,
}: {
  customerId: string
  returnUrl: string
}): Promise<Stripe.BillingPortal.Session> {
  return stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl,
  })
}
