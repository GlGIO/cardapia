import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'

const MAX_LOGO_BYTES = 2 * 1024 * 1024 // 2MB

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
      .select('id')
      .eq('owner_user_id', user.id)
      .single()

    if (fetchError || !restaurant) {
      return Response.json({ error: 'Restaurante não encontrado.' }, { status: 404 })
    }

    const uploadPath = `${restaurant.id}/logos/raw`

    const { data, error } = await service.storage
      .from('menu-public')
      .createSignedUploadUrl(uploadPath, { upsert: true })

    if (error || !data) {
      console.error(
        JSON.stringify({ route: 'POST /api/restaurants/logo/upload-url', error: error?.message })
      )
      return Response.json({ error: 'Erro ao gerar URL de upload.' }, { status: 500 })
    }

    return Response.json({
      signedUrl: data.signedUrl,
      token: data.token,
      path: uploadPath,
      maxBytes: MAX_LOGO_BYTES,
    })
  } catch (err) {
    console.error(
      JSON.stringify({ route: 'POST /api/restaurants/logo/upload-url', error: String(err) })
    )
    return Response.json({ error: 'Erro interno. Tente novamente.' }, { status: 500 })
  }
}
