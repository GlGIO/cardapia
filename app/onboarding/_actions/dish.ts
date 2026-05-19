'use server'

import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { z } from 'zod'

const dishSchema = z.object({
  restaurant_id: z.string().uuid(),
  name: z.string().min(2, 'Nome do prato deve ter pelo menos 2 caracteres').max(100),
  ingredients: z.string().max(300).optional(),
  price_cents: z.number().int().min(0, 'Preço inválido'),
})

export async function createFirstDish(
  _prev: { error: string | null; dish_id: string | null },
  formData: FormData
): Promise<{ error: string | null; dish_id: string | null }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { error: 'Não autenticado.', dish_id: null }
  }

  const priceRaw = formData.get('price_cents')
  const parsed = dishSchema.safeParse({
    restaurant_id: formData.get('restaurant_id'),
    name: formData.get('name'),
    ingredients: formData.get('ingredients') || undefined,
    price_cents: priceRaw ? Number(priceRaw) : 0,
  })

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.', dish_id: null }
  }

  const { restaurant_id, name, ingredients, price_cents } = parsed.data

  const service = createServiceClient()

  // Verify ownership
  const { data: restaurant } = await service
    .from('restaurants')
    .select('id')
    .eq('id', restaurant_id)
    .eq('owner_user_id', user.id)
    .single()

  if (!restaurant) {
    return { error: 'Restaurante não encontrado.', dish_id: null }
  }

  const { data, error } = await service
    .from('dishes')
    .insert({ restaurant_id, name, ingredients: ingredients ?? null, price_cents, position: 0 })
    .select('id')
    .single()

  if (error) {
    return { error: 'Erro ao cadastrar prato. Tente novamente.', dish_id: null }
  }

  return { error: null, dish_id: data.id }
}
