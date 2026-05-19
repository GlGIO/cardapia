'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { sendPasswordRecovery } from '../_actions/auth'

const initial = { error: null as string | null, sent: false }

export default function RecoveryPage() {
  const [state, action, pending] = useActionState(sendPasswordRecovery, initial)

  if (state.sent) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8 text-center">
        <h1 className="text-xl font-bold text-gray-900 mb-2">Email enviado</h1>
        <p className="text-sm text-gray-600">
          Se este email estiver cadastrado, você receberá um link para redefinir sua senha.
        </p>
        <Link href="/login" className="mt-6 inline-block text-sm text-orange-500 hover:underline">
          Voltar para o login
        </Link>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
      <div className="mb-8">
        <h1 className="text-xl font-bold text-gray-900">Recuperar senha</h1>
        <p className="mt-1 text-sm text-gray-500">
          Informe seu email e enviaremos um link para redefinir sua senha.
        </p>
      </div>

      <form action={action} className="space-y-4">
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent"
            placeholder="seu@email.com"
          />
        </div>

        {state.error && (
          <p className="text-sm text-red-600">{state.error}</p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-semibold rounded-lg py-2.5 text-sm transition-colors min-h-[44px]"
        >
          {pending ? 'Enviando…' : 'Enviar link'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-gray-500">
        <Link href="/login" className="text-orange-500 hover:underline">
          Voltar para o login
        </Link>
      </p>
    </div>
  )
}
