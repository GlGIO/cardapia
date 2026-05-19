'use client'
import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient as createBrowserClient } from '@/lib/supabase/browser'

type RestaurantProps = {
  id: string
  name: string
  slug: string
  logoUrl: string | null
  qrLocked: boolean
  qrPngUrl: string | null
  seasonalModeActive: boolean
}

type Props = {
  restaurant: RestaurantProps
  seasonalEnabled: boolean
  menuUrl: string
}

export default function SettingsForm({ restaurant, seasonalEnabled, menuUrl }: Props) {
  const router = useRouter()
  const logoInputRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState(restaurant.name)
  const [savingName, setSavingName] = useState(false)
  const [nameSuccess, setNameSuccess] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)

  const [logoPreview, setLogoPreview] = useState<string | null>(restaurant.logoUrl)
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [logoError, setLogoError] = useState<string | null>(null)

  const [seasonal, setSeasonal] = useState(restaurant.seasonalModeActive)
  const [togglingMode, setTogglingMode] = useState(false)
  const [modeError, setModeError] = useState<string | null>(null)

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || name.trim() === restaurant.name) return
    setSavingName(true)
    setNameError(null)
    setNameSuccess(false)
    try {
      const res = await fetch('/api/restaurants', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setNameError(data.error ?? 'Erro ao salvar nome.')
        return
      }
      setNameSuccess(true)
      setTimeout(() => setNameSuccess(false), 2000)
      router.refresh()
    } finally {
      setSavingName(false)
    }
  }

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setLogoError(null)
    setUploadingLogo(true)

    try {
      const preview = URL.createObjectURL(file)
      setLogoPreview(preview)

      // 1. Get signed upload URL
      const urlRes = await fetch('/api/restaurants/logo/upload-url', { method: 'POST' })
      if (!urlRes.ok) {
        const data = await urlRes.json().catch(() => ({}))
        setLogoError(data.error ?? 'Erro ao iniciar upload.')
        setLogoPreview(restaurant.logoUrl)
        return
      }
      const { signedUrl, path, token } = await urlRes.json()

      // 2. Upload to Supabase Storage
      const supabase = createBrowserClient()
      const uploadPath = path ?? `${restaurant.id}/logos/raw`
      const { error: uploadErr } = await supabase.storage
        .from('menu-public')
        .uploadToSignedUrl(uploadPath, token, file, { contentType: file.type, upsert: true })

      if (uploadErr) {
        // Fallback: try direct PUT to signed URL
        const putRes = await fetch(signedUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type },
          body: file,
        })
        if (!putRes.ok) {
          setLogoError('Erro ao enviar logo. Tente novamente.')
          setLogoPreview(restaurant.logoUrl)
          return
        }
      }

      // 3. Process the uploaded logo
      const processRes = await fetch('/api/restaurants/logo', { method: 'POST' })
      if (!processRes.ok) {
        const data = await processRes.json().catch(() => ({}))
        setLogoError(data.error ?? 'Erro ao processar logo.')
        setLogoPreview(restaurant.logoUrl)
        return
      }

      router.refresh()
    } finally {
      setUploadingLogo(false)
    }
  }

  const toggleSeasonal = async () => {
    if (!seasonalEnabled) {
      setModeError('Modo sazonal não está disponível no seu plano atual.')
      return
    }
    setTogglingMode(true)
    setModeError(null)
    const next = !seasonal
    setSeasonal(next)
    try {
      const res = await fetch('/api/restaurants', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seasonal_mode_active: next }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setSeasonal(!next)
        if (res.status === 402) {
          setModeError('Modo sazonal não está disponível no seu plano. Faça upgrade.')
        } else {
          setModeError(data.error ?? 'Erro ao atualizar modo sazonal.')
        }
      } else {
        router.refresh()
      }
    } finally {
      setTogglingMode(false)
    }
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Restaurant name */}
      <section className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
        <h2 className="text-sm font-semibold text-gray-700">Nome do restaurante</h2>
        <form onSubmit={saveName} className="flex gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 min-h-[44px]"
          />
          <button
            type="submit"
            disabled={savingName || !name.trim() || name.trim() === restaurant.name}
            className="bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold rounded-lg px-4 min-h-[44px] transition-colors disabled:opacity-50"
          >
            {savingName ? '...' : 'Salvar'}
          </button>
        </form>
        {nameError && <p className="text-xs text-red-600">{nameError}</p>}
        {nameSuccess && <p className="text-xs text-green-600">Nome atualizado!</p>}
      </section>

      {/* Logo */}
      <section className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
        <h2 className="text-sm font-semibold text-gray-700">Logo do restaurante</h2>
        <div className="flex items-center gap-4">
          {logoPreview ? (
            <img
              src={logoPreview}
              alt="Logo"
              className="w-16 h-16 rounded-xl object-contain bg-gray-50 border border-gray-200"
            />
          ) : (
            <div className="w-16 h-16 rounded-xl bg-gray-100 flex items-center justify-center border border-gray-200">
              <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
          )}
          <div className="flex-1">
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              disabled={uploadingLogo}
              className="w-full border border-gray-300 text-sm font-medium text-gray-700 rounded-lg py-2.5 hover:bg-gray-50 min-h-[44px] transition-colors disabled:opacity-50"
            >
              {uploadingLogo ? 'Enviando...' : 'Alterar logo'}
            </button>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={handleLogoChange}
            />
            <p className="text-xs text-gray-400 mt-1">PNG, JPG ou WebP</p>
          </div>
        </div>
        {logoError && <p className="text-xs text-red-600">{logoError}</p>}
      </section>

      {/* Seasonal mode */}
      <section className="bg-white border border-gray-200 rounded-xl p-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-gray-800">Modo sazonal</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              {seasonal
                ? 'Ativo — cardápio exibe versão sazonal dos pratos'
                : 'Inativo — cardápio exibe versão padrão dos pratos'}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleSeasonal}
            disabled={togglingMode}
            className={`relative inline-flex w-11 h-6 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:opacity-60 ${
              seasonal ? 'bg-orange-500' : 'bg-gray-300'
            }`}
          >
            <span
              className={`inline-block w-5 h-5 bg-white rounded-full shadow transform transition-transform mt-0.5 ${
                seasonal ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
        {modeError && <p className="text-xs text-red-600 mt-2">{modeError}</p>}
        {!seasonalEnabled && (
          <p className="text-xs text-amber-600 mt-2">
            Disponível no plano Starter ou Pro.
          </p>
        )}
      </section>

      {/* QR code */}
      {restaurant.qrLocked && restaurant.qrPngUrl ? (
        <section className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-semibold text-gray-700">QR code do cardápio</h2>
          <div className="flex items-center gap-4">
            <img
              src={restaurant.qrPngUrl}
              alt="QR code"
              className="w-20 h-20 rounded-lg border border-gray-200"
            />
            <div className="flex-1 space-y-2">
              <a
                href={menuUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-xs font-mono text-orange-700 break-all hover:underline"
              >
                {menuUrl}
              </a>
              <a
                href={restaurant.qrPngUrl}
                download={`qr-${restaurant.slug}.png`}
                className="block w-full text-center bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold rounded-lg py-2.5 transition-colors min-h-[44px] flex items-center justify-center"
              >
                Baixar QR code
              </a>
            </div>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-dashed border-gray-300 rounded-xl p-4 text-center space-y-2">
          <p className="text-sm text-gray-500">QR code ainda não gerado.</p>
          <a
            href="/onboarding/finalize"
            className="inline-block text-sm font-semibold text-orange-600 underline"
          >
            Gerar QR code
          </a>
        </section>
      )}
    </div>
  )
}
