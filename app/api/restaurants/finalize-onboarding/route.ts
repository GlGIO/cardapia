import { NextResponse } from 'next/server'
import QRCode from 'qrcode'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { log } from '@/lib/log'
import { sendEmail } from '@/lib/email/resend'

export async function POST() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 })
  }

  const service = createServiceClient()

  const { data: restaurant, error: restError } = await service
    .from('restaurants')
    .select('id, slug, name, qr_locked, qr_png_url')
    .eq('owner_user_id', user.id)
    .single()

  if (restError || !restaurant) {
    return NextResponse.json({ error: 'Restaurante não encontrado.' }, { status: 404 })
  }

  if (restaurant.qr_locked && restaurant.qr_png_url) {
    return NextResponse.json({ qr_url: restaurant.qr_png_url })
  }

  const { count } = await service
    .from('dishes')
    .select('id', { count: 'exact', head: true })
    .eq('restaurant_id', restaurant.id)
    .eq('archived', false)

  if (!count || count < 1) {
    return NextResponse.json(
      { error: 'Adicione pelo menos um prato antes de gerar o QR code.' },
      { status: 422 }
    )
  }

  const menuUrl = `${process.env.NEXT_PUBLIC_APP_BASE_URL}/r/${restaurant.slug}`

  let pngBuffer: Buffer
  try {
    pngBuffer = await QRCode.toBuffer(menuUrl, {
      type: 'png',
      width: 1024,
      margin: 2,
      errorCorrectionLevel: 'M',
    })
  } catch (err) {
    log.error('qrcode generation failed', { restaurant_id: restaurant.id, err: String(err) })
    return NextResponse.json({ error: 'Erro ao gerar QR code. Tente novamente.' }, { status: 500 })
  }

  const storagePath = `qrcodes/${restaurant.id}.png`
  const { error: uploadError } = await service.storage
    .from('menu-public')
    .upload(storagePath, pngBuffer, {
      contentType: 'image/png',
      upsert: true,
    })

  if (uploadError) {
    log.error('qr upload failed', { restaurant_id: restaurant.id, err: uploadError.message })
    return NextResponse.json(
      { error: 'Erro ao salvar QR code. Tente novamente.' },
      { status: 500 }
    )
  }

  const {
    data: { publicUrl: qr_url },
  } = service.storage.from('menu-public').getPublicUrl(storagePath)

  const { error: updateError } = await service
    .from('restaurants')
    .update({ qr_png_url: qr_url, qr_locked: true })
    .eq('id', restaurant.id)

  if (updateError) {
    log.error('qr update failed', { restaurant_id: restaurant.id, err: updateError.message })
    return NextResponse.json(
      { error: 'Erro ao salvar configurações. Tente novamente.' },
      { status: 500 }
    )
  }

  log.info('qr generated', { restaurant_id: restaurant.id, route: '/api/restaurants/finalize-onboarding' })

  // Fire-and-forget welcome email — do not block on it
  void sendEmail({
    to: user.email!,
    template: 'welcome',
    vars: {
      restaurantName: restaurant.name,
      menuUrl: menuUrl,
      qrUrl: qr_url,
    },
  })

  return NextResponse.json({ qr_url })
}
