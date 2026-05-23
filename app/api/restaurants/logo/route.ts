import { revalidateTag } from 'next/cache'
import sharp from 'sharp'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'

export async function POST(): Promise<Response> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return Response.json({ error: 'Não autenticado.' }, { status: 401 })
    }

    const service = createServiceClient()
    const { data: restaurant, error: fetchError } = await service
      .from('restaurants')
      .select('id, slug')
      .eq('owner_user_id', user.id)
      .single()

    if (fetchError || !restaurant) {
      return Response.json({ error: 'Restaurante não encontrado.' }, { status: 404 })
    }

    const rawPath = `${restaurant.id}/logos/raw`
    const { data: rawData, error: downloadError } = await service.storage
      .from('menu-public')
      .download(rawPath)

    if (downloadError || !rawData) {
      return Response.json(
        { error: 'Logo não encontrada. Faça o upload antes de processar.' },
        { status: 404 }
      )
    }

    const buffer = Buffer.from(await rawData.arrayBuffer())

    const processed = await sharp(buffer)
      .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer()

    const logoPath = `${restaurant.id}/logos/logo.png`
    const { error: uploadError } = await service.storage
      .from('menu-public')
      .upload(logoPath, processed, {
        contentType: 'image/png',
        upsert: true,
      })

    if (uploadError) {
      console.error(
        JSON.stringify({ route: 'POST /api/restaurants/logo', error: uploadError.message })
      )
      return Response.json({ error: 'Erro ao salvar logo processada.' }, { status: 500 })
    }

    const { data: urlData } = service.storage.from('menu-public').getPublicUrl(logoPath)
    const logoUrl = urlData.publicUrl

    const { error: updateError } = await service
      .from('restaurants')
      .update({ logo_url: logoUrl })
      .eq('id', restaurant.id)

    if (updateError) {
      console.error(
        JSON.stringify({ route: 'POST /api/restaurants/logo', error: updateError.message })
      )
      return Response.json({ error: 'Erro ao atualizar logo do restaurante.' }, { status: 500 })
    }

    revalidateTag(`restaurant:${restaurant.slug}`, 'max')

    // Remove raw upload — fire and forget, not critical
    service.storage.from('menu-public').remove([rawPath]).catch(() => undefined)

    return Response.json({ logo_url: logoUrl })
  } catch (err) {
    console.error(JSON.stringify({ route: 'POST /api/restaurants/logo', error: String(err) }))
    return Response.json({ error: 'Erro interno. Tente novamente.' }, { status: 500 })
  }
}
