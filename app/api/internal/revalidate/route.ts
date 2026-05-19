import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { z } from 'zod'

export const runtime = 'nodejs'

const bodySchema = z.object({
  tag: z.string().min(1),
})

export async function POST(req: NextRequest): Promise<NextResponse> {
  const secret = process.env.INTERNAL_REVALIDATE_SECRET ?? process.env.CRON_SECRET
  const provided = req.headers.get('x-internal-secret')

  if (!secret || provided !== secret) {
    return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Body JSON inválido.' }, { status: 400 })
  }

  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Campo "tag" é obrigatório.' }, { status: 400 })
  }

  revalidateTag(parsed.data.tag, 'max')

  return new NextResponse(null, { status: 204 })
}
