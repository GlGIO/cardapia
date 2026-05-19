import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { assertDishLimit, assertAiQuotaAtEnqueue } from '@/lib/billing/quota'
import { getPlan } from '@/lib/billing/plans'
import { log } from '@/lib/log'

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

    const { data: restaurant, error: rErr } = await supabase
      .from('restaurants')
      .select('id, slug, plan')
      .eq('owner_user_id', user.id)
      .single()

    if (rErr || !restaurant) {
      return NextResponse.json({ error: 'Restaurante não encontrado' }, { status: 404 })
    }

    // Enforce plan limits before reserving slot
    await assertDishLimit(restaurant.id)
    const plan = await getPlan(restaurant)
    await assertAiQuotaAtEnqueue(restaurant.id, plan)

    const dishId = crypto.randomUUID()
    const uploadPath = `originals/${dishId}.jpg`

    const service = createServiceClient()

    // Generate signed upload URL (10 min window)
    const { data: signedData, error: signErr } = await service.storage
      .from('dishes-originals')
      .createSignedUploadUrl(uploadPath)

    if (signErr || !signedData) {
      log.error('signed upload url failed', {
        route: 'POST /api/dishes/upload-url',
        restaurant_id: restaurant.id,
      })
      return NextResponse.json({ error: 'Erro ao gerar URL de upload' }, { status: 500 })
    }

    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString()

    // pending_uploads.dish_id FK was dropped in migration — insert freely
    const { error: pendingErr } = await service.from('pending_uploads').insert({
      dish_id: dishId,
      restaurant_id: restaurant.id,
      kind: 'dish_photo',
      upload_path: uploadPath,
      expires_at: expiresAt,
    })

    if (pendingErr) {
      log.error('pending_uploads insert failed', {
        route: 'POST /api/dishes/upload-url',
        restaurant_id: restaurant.id,
      })
      return NextResponse.json({ error: 'Erro ao registrar upload pendente' }, { status: 500 })
    }

    return NextResponse.json({
      dish_id: dishId,
      signed_url: signedData.signedUrl,
      token: signedData.token,
    })
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'status' in err && (err as { status: number }).status === 402) {
      const billingErr = err as { message: string; code: string; status: number }
      return NextResponse.json(
        { error: billingErr.message, code: billingErr.code },
        { status: 402 },
      )
    }
    log.error('unexpected error', { route: 'POST /api/dishes/upload-url' })
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 })
  }
}
