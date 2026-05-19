import 'server-only'
import type { User } from '@supabase/supabase-js'

function getAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS ?? ''
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

export class AdminForbiddenError extends Error {
  status = 403
  constructor() {
    super('Acesso restrito a administradores.')
  }
}

export function isAdmin(user: User): boolean {
  const email = user.email?.toLowerCase() ?? ''
  return getAdminEmails().includes(email)
}

export function assertAdmin(user: User): void {
  if (!isAdmin(user)) throw new AdminForbiddenError()
}
