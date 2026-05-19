'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface DishItem {
  id: string
  name: string
  price_cents: number
  hasDescription: boolean
  generatingDescription: boolean
}

interface Props {
  slug: string
  restaurantName: string
  dishes: DishItem[]
  alreadyLocked: boolean
  existingQrUrl: string | null
}

function formatBRL(cents: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
}

export default function FinalizeClient({
  slug,
  restaurantName,
  dishes,
  alreadyLocked,
  existingQrUrl,
}: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [qrUrl, setQrUrl] = useState<string | null>(existingQrUrl)
  const [confirmed, setConfirmed] = useState(false)

  const menuUrl = `${process.env.NEXT_PUBLIC_APP_BASE_URL}/r/${slug}`

  const handleConfirm = async () => {
    setLoading(true)
    setError(null)

    try {
      const res = await fetch('/api/restaurants/finalize-onboarding', { method: 'POST' })
      const json = await res.json()

      if (!res.ok) {
        setError(json.error ?? 'Erro ao gerar QR code. Tente novamente.')
        return
      }

      setQrUrl(json.qr_url)
      setConfirmed(true)
    } catch {
      setError('Erro de conexão. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  if (qrUrl && (alreadyLocked || confirmed)) {
    return (
      <div className="space-y-6 text-center">
        <div className="flex justify-center">
          <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center">
            <svg
              className="w-10 h-10 text-green-600"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
        </div>

        <div>
          <h1 className="text-2xl font-bold text-gray-900">QR code gerado!</h1>
          <p className="text-gray-500 mt-2 text-sm">
            Imprima e coloque na mesa. O endereço nunca muda.
          </p>
        </div>

        <div className="flex justify-center">
          <img src={qrUrl} alt="QR code do cardápio" className="w-48 h-48 rounded-lg border border-gray-200" />
        </div>

        <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 text-left">
          <p className="text-xs text-gray-500 mb-1">Endereço do seu cardápio</p>
          <p className="font-mono text-sm text-orange-700 break-all">{menuUrl}</p>
        </div>

        <div className="flex flex-col gap-3">
          <a
            href={qrUrl}
            download={`qr-${slug}.png`}
            className="w-full bg-orange-500 hover:bg-orange-600 text-white font-semibold rounded-lg py-3 transition-colors text-center"
          >
            Baixar QR code
          </a>
          <button
            type="button"
            onClick={() => router.push('/dashboard')}
            className="w-full border border-gray-300 hover:bg-gray-50 text-gray-700 font-semibold rounded-lg py-3 transition-colors"
          >
            Ir para o dashboard
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Revise seu cardápio</h1>
        <p className="text-gray-500 mt-1 text-sm">
          Confirme o endereço e os pratos antes de gerar o QR code. O endereço será permanente.
        </p>
      </div>

      <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
        <p className="text-xs text-gray-500 mb-1">Endereço permanente do cardápio</p>
        <p className="font-mono text-sm text-orange-700 break-all">{menuUrl}</p>
      </div>

      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">
          Pratos cadastrados ({dishes.length})
        </h2>

        {dishes.length === 0 ? (
          <div className="border border-dashed border-gray-300 rounded-lg p-6 text-center text-gray-400 text-sm">
            Nenhum prato cadastrado ainda.
          </div>
        ) : (
          <ul className="divide-y divide-gray-100 border border-gray-200 rounded-lg overflow-hidden">
            {dishes.map((dish) => (
              <li key={dish.id} className="flex items-center gap-3 px-4 py-3 bg-white">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{dish.name}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {dish.generatingDescription ? (
                      <span className="text-amber-600 flex items-center gap-1">
                        <span className="inline-block w-3 h-3 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
                        gerando descrição…
                      </span>
                    ) : dish.hasDescription ? (
                      <span className="text-green-600">descrição pronta</span>
                    ) : (
                      <span className="text-gray-400">sem descrição</span>
                    )}
                  </p>
                </div>
                <span className="text-sm font-semibold text-gray-800 whitespace-nowrap">
                  {formatBRL(dish.price_cents)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={handleConfirm}
        disabled={loading || dishes.length === 0}
        className="w-full bg-orange-500 hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-lg py-3 transition-colors"
      >
        {loading ? (
          <span className="flex items-center justify-center gap-2">
            <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            Gerando QR code…
          </span>
        ) : (
          'Confirmar slug e gerar QR'
        )}
      </button>

      <p className="text-xs text-gray-400 text-center">
        Após confirmar, o endereço <strong>{menuUrl}</strong> não poderá mais ser alterado.
      </p>
    </div>
  )
}
