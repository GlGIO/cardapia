import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  // Worker drains image_jobs queue (implemented in future tasks)
  return NextResponse.json({ ok: true, processedAt: new Date().toISOString() })
}
