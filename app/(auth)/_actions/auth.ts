'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

const BASE_URL = process.env.NEXT_PUBLIC_APP_BASE_URL!

// (auth) is a route group — the actual URL is /callback, not /auth/callback
const CALLBACK_URL = `${BASE_URL}/callback`

export async function signInWithPassword(
  _prev: { error: string | null },
  formData: FormData
): Promise<{ error: string | null }> {
  const email = formData.get('email') as string
  const password = formData.get('password') as string

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })

  if (error) {
    return { error: 'Email ou senha incorretos.' }
  }

  redirect('/dashboard')
}

export async function signInWithMagicLink(
  _prev: { error: string | null; sent: boolean },
  formData: FormData
): Promise<{ error: string | null; sent: boolean }> {
  const email = formData.get('email') as string

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: `${CALLBACK_URL}?next=/dashboard`,
      shouldCreateUser: false,
    },
  })

  if (error) {
    return { error: 'Não foi possível enviar o link. Verifique o email e tente novamente.', sent: false }
  }

  return { error: null, sent: true }
}

export async function signUp(
  _prev: { error: string | null; sent: boolean },
  formData: FormData
): Promise<{ error: string | null; sent: boolean }> {
  const email = formData.get('email') as string
  const password = formData.get('password') as string
  const confirm = formData.get('confirm') as string

  if (password !== confirm) {
    return { error: 'As senhas não coincidem.', sent: false }
  }

  if (password.length < 8) {
    return { error: 'A senha deve ter pelo menos 8 caracteres.', sent: false }
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${CALLBACK_URL}?next=/onboarding`,
    },
  })

  if (error) {
    if (error.message.includes('already registered')) {
      return { error: 'Este email já está cadastrado. Faça login.', sent: false }
    }
    return { error: 'Não foi possível criar sua conta. Tente novamente.', sent: false }
  }

  return { error: null, sent: true }
}

export async function sendPasswordRecovery(
  _prev: { error: string | null; sent: boolean },
  formData: FormData
): Promise<{ error: string | null; sent: boolean }> {
  const email = formData.get('email') as string

  const supabase = await createClient()
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${CALLBACK_URL}?next=/dashboard/settings/password`,
  })

  if (error) {
    return { error: 'Não foi possível enviar o email. Tente novamente.', sent: false }
  }

  return { error: null, sent: true }
}
