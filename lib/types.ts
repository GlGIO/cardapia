// Shared DTOs and view models for Cardapio.AI
export type Plan = 'free' | 'starter' | 'pro'

export interface Restaurant {
  id: string
  slug: string
  name: string
  plan: Plan
  qrLocked: boolean
  seasonalModeActive: boolean
  ownerId: string
  createdAt: string
}

export interface Dish {
  id: string
  restaurantId: string
  name: string
  description: string | null
  priceInCents: number
  photoUrl: string | null
  isSeasonalEligible: boolean
  isVisible: boolean
  createdAt: string
}

export interface SeasonalOverride {
  dishId: string
  name: string | null
  description: string | null
  priceInCents: number | null
}

export interface ImageJob {
  id: string
  restaurantId: string
  dishId: string
  status: 'pending' | 'processing' | 'done' | 'failed'
  postImageUrl: string | null
  captions: string[] | null
  createdAt: string
}
