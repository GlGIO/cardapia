import 'server-only'
import { createServiceClient } from '@/lib/supabase/service'
import type { Database } from '@/src/types/database'

export type PlanRow = Database['public']['Tables']['plans']['Row']

export async function getLimits(planCode: string): Promise<PlanRow> {
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('plans')
    .select('*')
    .eq('code', planCode)
    .single()

  if (error || !data) {
    throw new Error(`Plano não encontrado: ${planCode}`)
  }

  return data
}

export async function getPlan(restaurant: { plan: string }): Promise<PlanRow> {
  return getLimits(restaurant.plan)
}
