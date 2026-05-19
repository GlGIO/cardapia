import 'server-only'
import { revalidateTag } from 'next/cache'

/**
 * Revalidates the ISR cache for a restaurant's public menu.
 * Safe to call from any Next.js server context (route handler, server action, worker).
 * For external scripts outside the Next.js runtime, use the /api/internal/revalidate endpoint instead.
 */
export function revalidateRestaurant(slug: string): void {
  revalidateTag(`restaurant:${slug}`, 'max')
}
