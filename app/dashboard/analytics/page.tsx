import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'

interface ViewDay {
  day: string
  hits: number
}

function BarChart({ days }: { days: ViewDay[] }) {
  const max = Math.max(...days.map((d) => d.hits), 1)
  const width = 320
  const height = 120
  const barGap = 2
  const barWidth = (width - barGap * (days.length - 1)) / days.length
  const labelEvery = 5 // show day label every N bars

  const fmt = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    month: 'numeric',
    day: 'numeric',
  })

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height + 20}`}
        className="w-full"
        aria-label="Gráfico de visitas dos últimos 30 dias"
        role="img"
      >
        {days.map((d, i) => {
          const barH = max === 0 ? 0 : Math.max(2, (d.hits / max) * height)
          const x = i * (barWidth + barGap)
          const y = height - barH
          const date = new Date(d.day + 'T12:00:00-03:00')
          const showLabel = i === 0 || (i + 1) % labelEvery === 0 || i === days.length - 1

          return (
            <g key={d.day}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barH}
                rx={1.5}
                className={d.hits > 0 ? 'fill-orange-400' : 'fill-gray-200'}
              />
              {showLabel && (
                <text
                  x={x + barWidth / 2}
                  y={height + 14}
                  textAnchor="middle"
                  fontSize={7}
                  className="fill-gray-400"
                >
                  {fmt.format(date)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export default async function AnalyticsPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const service = createServiceClient()
  const { data: restaurant } = await service
    .from('restaurants')
    .select('id')
    .eq('owner_user_id', user.id)
    .single()

  if (!restaurant) redirect('/onboarding')

  const since = new Date()
  since.setDate(since.getDate() - 29)
  const sinceStr = since.toISOString().slice(0, 10)

  const { data: rows } = await service
    .from('menu_views')
    .select('day, hits')
    .eq('restaurant_id', restaurant.id)
    .gte('day', sinceStr)
    .order('day', { ascending: true })

  const byDay: Record<string, number> = {}
  for (const row of rows ?? []) {
    byDay[row.day] = row.hits
  }

  const days: ViewDay[] = []
  for (let i = 0; i < 30; i++) {
    const d = new Date(since)
    d.setDate(since.getDate() + i)
    const key = d.toISOString().slice(0, 10)
    days.push({ day: key, hits: byDay[key] ?? 0 })
  }

  const total = days.reduce((sum, d) => sum + d.hits, 0)
  const peak = days.reduce((best, d) => (d.hits > best.hits ? d : best), days[0])

  const fmtDate = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: 'numeric',
    month: 'long',
  })

  return (
    <main className="min-h-screen p-6 max-w-lg mx-auto space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Visitas ao cardápio</h1>
      <p className="text-sm text-gray-500 -mt-4">Últimos 30 dias</p>

      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Total de visitas</p>
          <p className="text-3xl font-bold text-gray-900">{total.toLocaleString('pt-BR')}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Pico do período</p>
          <p className="text-3xl font-bold text-orange-500">
            {peak.hits.toLocaleString('pt-BR')}
          </p>
          {peak.hits > 0 && (
            <p className="text-xs text-gray-400 mt-0.5">
              {fmtDate.format(new Date(peak.day + 'T12:00:00-03:00'))}
            </p>
          )}
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-4">
        <p className="text-xs font-medium text-gray-500 mb-3">Visitas por dia</p>
        {total === 0 ? (
          <p className="text-center text-sm text-gray-400 py-8">
            Ainda sem visitas registradas.
            <br />
            Compartilhe o QR code do cardápio!
          </p>
        ) : (
          <BarChart days={days} />
        )}
      </div>
    </main>
  )
}
