'use client'

import { useActionState, useState } from 'react'
import Link from 'next/link'
import { signInWithPassword, signInWithMagicLink } from '../_actions/auth'

const initialPassword = { error: null as string | null }
const initialMagic = { error: null as string | null, sent: false }

export default function LoginPage() {
  const [tab, setTab] = useState<'password' | 'magic'>('password')
  const [passwordState, passwordAction, passwordPending] = useActionState(signInWithPassword, initialPassword)
  const [magicState, magicAction, magicPending] = useActionState(signInWithMagicLink, initialMagic)

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-bold text-gray-900">Cardapio.AI</h1>
        <p className="mt-1 text-sm text-gray-500">Entre na sua conta</p>
      </div>

      {/* Tab switcher */}
      <div className="flex rounded-lg bg-gray-100 p-1 mb-6">
        <button
          type="button"
          onClick={() => setTab('password')}
          className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
            tab === 'password' ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'
          }`}
        >
          Senha
        </button>
        <button
          type="button"
          onClick={() => setTab('magic')}
          className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
            tab === 'magic' ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'
          }`}
        >
          Link mágico
        </button>
      </div>

      {tab === 'password' && (
        <form action={passwordAction} className="space-y-4">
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
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
              Senha
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent"
              placeholder="••••••••"
            />
          </div>

          {passwordState.error && (
            <p className="text-sm text-red-600">{passwordState.error}</p>
          )}

          <button
            type="submit"
            disabled={passwordPending}
            className="w-full bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-semibold rounded-lg py-2.5 text-sm transition-colors min-h-[44px]"
          >
            {passwordPending ? 'Entrando…' : 'Entrar'}
          </button>

          <div className="text-right">
            <Link href="/recovery" className="text-sm text-orange-500 hover:underline">
              Esqueci minha senha
            </Link>
          </div>
        </form>
      )}

      {tab === 'magic' && (
        <form action={magicAction} className="space-y-4">
          {magicState.sent ? (
            <div className="text-center py-4">
              <p className="text-sm text-gray-700">
                Link enviado! Verifique seu email e clique no link para entrar.
              </p>
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="magic-email" className="block text-sm font-medium text-gray-700 mb-1">
                  Email
                </label>
                <input
                  id="magic-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                  placeholder="seu@email.com"
                />
              </div>

              {magicState.error && (
                <p className="text-sm text-red-600">{magicState.error}</p>
              )}

              <button
                type="submit"
                disabled={magicPending}
                className="w-full bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-semibold rounded-lg py-2.5 text-sm transition-colors min-h-[44px]"
              >
                {magicPending ? 'Enviando…' : 'Enviar link'}
              </button>
            </>
          )}
        </form>
      )}

      <p className="mt-6 text-center text-sm text-gray-500">
        Não tem conta?{' '}
        <Link href="/signup" className="text-orange-500 hover:underline font-medium">
          Criar conta
        </Link>
      </p>
    </div>
  )
}
