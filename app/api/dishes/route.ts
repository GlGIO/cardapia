import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { revalidateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { enhanceDishPhoto } from '@/lib/server/sharp'
import { log } from '@/lib/log'
import { assertDishLimit, BillingError } from '@/lib/billing/quota'

const MAX_FILE_BYTES = 10 * 1024 * 1024 // 10 MB
const MAX_DIMENSION_PX = 6000

const schema = z.object({
  dish_id: z.string().uuid('dish_id inválido'),
  name: z.string().min(1, 'Nome é obrigatório').max(200),
  ingredients: z.string().max(1000).optional(),
  price_cents: z.number().int().min(0, 'Preço inválido'),
  category_id: z.string().uuid().nullable().optional(),
  position: z.number().int().min(0).optional(),
})

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()
    if (authErr || !user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    const body = await req.json()
    const parsed = schema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos' },
        { status: 400 },
      )
    }

    const { dish_id, name, ingredients, price_cents, category_id, position } = parsed.data

    const { data: restaurant, error: rErr } = await supabase
      .from('restaurants')
      .select('id, slug, plan')
      .eq('owner_user_id', user.id)
      .single()

    if (rErr || !restaurant) {
      return NextResponse.json({ error: 'Restaurante não encontrado' }, { status: 404 })
    }

    await assertDishLimit(restaurant.id)

    const service = createServiceClient()

    // Verify pending upload exists and belongs to this restaurant
    const { data: pending, error: pendingErr } = await service
      .from('pending_uploads')
      .select('upload_path, expires_at')
      .eq('dish_id', dish_id)
      .eq('restaurant_id', restaurant.id)
      .single()

    if (pendingErr || !pending) {
      return NextResponse.json(
        { error: 'Upload pendente não encontrado. Faça o upload da foto primeiro.' },
        { status: 404 },
      )
    }

    if (new Date(pending.expires_at) < new Date()) {
      return NextResponse.json(
        { error: 'O tempo limite do upload expirou. Tente novamente.' },
        { status: 422 },
      )
    }

    // Download original from private bucket
    const { data: fileData, error: downloadErr } = await service.storage
      .from('dishes-originals')
      .download(pending.upload_path)

    if (downloadErr || !fileData) {
      log.error('original download failed', {
        route: 'POST /api/dishes',
        restaurant_id: restaurant.id,
      })
      return NextResponse.json({ error: 'Erro ao baixar foto original' }, { status: 500 })
    }

    const arrayBuffer = await fileData.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // Validate file size
    if (buffer.byteLength > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: 'A foto deve ter no máximo 10 MB' },
        { status: 422 },
      )
    }

    // Validate format + dimensions via sharp metadata
    const sharp = await import('sharp')
    const metadata = await sharp.default(buffer).metadata()

    if (!metadata.format || !['jpeg', 'jpg', 'png'].includes(metadata.format)) {
      return NextResponse.json(
        { error: 'Formato inválido. Use JPEG ou PNG.' },
        { status: 422 },
      )
    }

    const maxDim = Math.max(metadata.width ?? 0, metadata.height ?? 0)
    if (maxDim > MAX_DIMENSION_PX) {
      return NextResponse.json(
        { error: `A foto não pode exceder ${MAX_DIMENSION_PX}px no lado maior` },
        { status: 422 },
      )
    }

    // Run enhancement pipeline
    const enhanced = await enhanceDishPhoto(buffer)

    const enhancedPath = `enhanced/${dish_id}.jpg`

    // Upload to public bucket
    const { error: uploadErr } = await service.storage
      .from('menu-public')
      .upload(enhancedPath, enhanced, {
        contentType: 'image/jpeg',
        upsert: true,
      })

    if (uploadErr) {
      log.error('enhanced upload failed', {
        route: 'POST /api/dishes',
        restaurant_id: restaurant.id,
      })
      return NextResponse.json({ error: 'Erro ao salvar foto otimizada' }, { status: 500 })
    }

    const { data: publicUrlData } = service.storage
      .from('menu-public')
      .getPublicUrl(enhancedPath)

    const photoEnhancedUrl = publicUrlData.publicUrl

    // Insert dish row
    const { data: dish, error: dishErr } = await service
      .from('dishes')
      .insert({
        id: dish_id,
        restaurant_id: restaurant.id,
        name,
        ingredients: ingredients ?? null,
        description: null,
        price_cents,
        category_id: category_id ?? null,
        position: position ?? 0,
        photo_enhanced_url: photoEnhancedUrl,
      })
      .select()
      .single()

    if (dishErr || !dish) {
      log.error('dish insert failed', {
        route: 'POST /api/dishes',
        restaurant_id: restaurant.id,
      })
      return NextResponse.json({ error: 'Erro ao salvar prato' }, { status: 500 })
    }

    // Enqueue AI description job
    const { error: jobErr } = await service.from('ai_jobs').insert({
      restaurant_id: restaurant.id,
      dish_id,
      kind: 'description',
      status: 'queued',
      priority: restaurant.plan === 'pro' ? 10 : 0,
    })

    if (jobErr) {
      log.warn('description job enqueue failed', {
        route: 'POST /api/dishes',
        restaurant_id: restaurant.id,
      })
    }

    // Clean up pending upload
    await service.from('pending_uploads').delete().eq('dish_id', dish_id)

    revalidateTag(`restaurant:${restaurant.slug}`, 'max')
    return NextResponse.json(dish, { status: 201 })
  } catch (err) {
    if (err instanceof BillingError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    log.error('unexpected error', { route: 'POST /api/dishes' })
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 })
  }
}
