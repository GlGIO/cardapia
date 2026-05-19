'use server'

import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { SLUG_REGEX, normalizeSlug } from '@/lib/server/slug'
import { z } from 'zod'

const createSchema = z.object({
  name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres').max(100),
  slug: z.string().regex(SLUG_REGEX, 'Slug inválido'),
})

export async function createRestaurant(
  _prev: { error: string | null; restaurant: { id: string; slug: string } | null },
  formData: FormData
): Promise<{ error: string | null; restaurant: { id: string; slug: string } | null }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { error: 'Não autenticado.', restaurant: null }
  }

  const parsed = createSchema.safeParse({
    name: formData.get('name'),
    slug: formData.get('slug'),
  })

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.', restaurant: null }
  }

  const { name } = parsed.data
  const slug = normalizeSlug(parsed.data.slug)

  if (!SLUG_REGEX.test(slug)) {
    return { error: 'Slug inválido após normalização.', restaurant: null }
  }

  const service = createServiceClient()
  const { data, error } = await service
    .from('restaurants')
    .insert({ owner_user_id: user.id, name, slug })
    .select('id, slug')
    .single()

  if (error) {
    if (error.code === '23505') {
      if (error.message.includes('slug')) {
        return { error: 'Esse slug já está em uso. Escolha outro.', restaurant: null }
      }
      return { error: 'Você já possui um restaurante cadastrado.', restaurant: null }
    }
    return { error: 'Erro ao criar restaurante. Tente novamente.', restaurant: null }
  }

  return { error: null, restaurant: { id: data.id, slug: data.slug } }
}
