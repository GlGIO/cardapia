import 'server-only'
import { createServiceClient } from '@/lib/supabase/service'
import type { PlanRow } from './plans'
import { getLimits } from './plans'

export class BillingError extends Error {
  readonly status: 402 | 403
  readonly code: string
  readonly payload?: { plan: string; limit: number; used: number }

  constructor(
    message: string,
    code: string,
    status: 402 | 403 = 402,
    payload?: { plan: string; limit: number; used: number },
  ) {
    super(message)
    this.name = 'BillingError'
    this.status = status
    this.code = code
    this.payload = payload
  }
}

function monthStartUtc(): string {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
}

function isFree(plan: PlanRow): boolean {
  return plan.code === 'free'
}

export async function assertDishLimit(restaurantId: string): Promise<void> {
  const supabase = createServiceClient()

  const { data: restaurant, error: rErr } = await supabase
    .from('restaurants')
    .select('plan')
    .eq('id', restaurantId)
    .single()

  if (rErr || !restaurant) {
    throw new Error('Restaurante não encontrado')
  }

  const plan = await getLimits(restaurant.plan)

  const { count, error } = await supabase
    .from('dishes')
    .select('id', { count: 'exact', head: true })
    .eq('restaurant_id', restaurantId)
    .eq('archived', false)

  if (error) {
    throw new Error('Erro ao verificar limite de pratos')
  }

  if ((count ?? 0) >= plan.dish_limit) {
    throw new BillingError(
      `Seu plano permite até ${plan.dish_limit} pratos ativos. Faça upgrade para adicionar mais.`,
      'dish_limit_exceeded',
    )
  }
}

export async function assertAiQuotaAtEnqueue(
  restaurantId: string,
  plan: PlanRow,
): Promise<void> {
  const supabase = createServiceClient()
  const free = isFree(plan)
  const windowStart = free ? null : monthStartUtc()

  let usageQuery = supabase
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('restaurant_id', restaurantId)

  if (windowStart) {
    usageQuery = usageQuery.gte('created_at', windowStart)
  }

  const { count: usedCount, error: usageErr } = await usageQuery

  if (usageErr) {
    throw new Error('Erro ao verificar quota de IA')
  }

  let jobsQuery = supabase
    .from('ai_jobs')
    .select('id', { count: 'exact', head: true })
    .eq('restaurant_id', restaurantId)
    .in('status', ['queued', 'processing'])

  if (windowStart) {
    jobsQuery = jobsQuery.gte('created_at', windowStart)
  }

  const { count: inflightCount, error: jobsErr } = await jobsQuery

  if (jobsErr) {
    throw new Error('Erro ao verificar jobs em andamento')
  }

  const total = (usedCount ?? 0) + (inflightCount ?? 0)

  if (total >= plan.ai_limit_monthly) {
    const periodo = free ? 'vitalício' : 'mensal'
    throw new BillingError(
      `Você atingiu o limite ${periodo} de gerações de IA (${plan.ai_limit_monthly}). Faça upgrade para continuar.`,
      'ai_quota_exceeded',
      402,
      { plan: plan.code, limit: plan.ai_limit_monthly, used: total },
    )
  }
}

export async function assertAiQuotaAtWorker(
  restaurantId: string,
  plan: PlanRow,
  jobId: string,
): Promise<void> {
  const supabase = createServiceClient()
  const free = isFree(plan)
  const windowStart = free ? null : monthStartUtc()

  let usageQuery = supabase
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('restaurant_id', restaurantId)

  if (windowStart) {
    usageQuery = usageQuery.gte('created_at', windowStart)
  }

  const { count: usedCount, error: usageErr } = await usageQuery

  if (usageErr) {
    throw new Error('Erro ao verificar quota de IA no worker')
  }

  // Count in-flight jobs EXCLUDING the current job being processed
  let jobsQuery = supabase
    .from('ai_jobs')
    .select('id', { count: 'exact', head: true })
    .eq('restaurant_id', restaurantId)
    .in('status', ['queued', 'processing'])
    .neq('id', jobId)

  if (windowStart) {
    jobsQuery = jobsQuery.gte('created_at', windowStart)
  }

  const { count: inflightCount, error: jobsErr } = await jobsQuery

  if (jobsErr) {
    throw new Error('Erro ao verificar jobs em andamento no worker')
  }

  const total = (usedCount ?? 0) + (inflightCount ?? 0)

  if (total >= plan.ai_limit_monthly) {
    // Mark job failed without incrementing attempts and without recording ai_usage
    await supabase
      .from('ai_jobs')
      .update({ status: 'failed', error: 'quota_exceeded', finished_at: new Date().toISOString() })
      .eq('id', jobId)

    throw new BillingError(
      'Quota de IA excedida. Job marcado como falhou.',
      'ai_quota_exceeded',
    )
  }
}

export function assertSeasonalEnabled(plan: PlanRow): void {
  if (!plan.seasonal_enabled) {
    throw new BillingError(
      'O modo sazonal não está disponível no seu plano. Faça upgrade para habilitá-lo.',
      'seasonal_not_enabled',
    )
  }
}
