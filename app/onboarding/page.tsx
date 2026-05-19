'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createRestaurant } from './_actions/restaurant'
import { createFirstDish } from './_actions/dish'

const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/

function normalizeSlug(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

type SlugStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid'

type Step = 1 | 2 | 3 | 4

interface State {
  step: Step
  name: string
  slug: string
  restaurantId: string | null
  restaurantSlug: string | null
  logoUrl: string | null
  dishId: string | null
}

function StepIndicator({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center gap-2 mb-8">
      {Array.from({ length: total }, (_, i) => (
        <div
          key={i}
          className={`h-2 flex-1 rounded-full transition-colors ${
            i + 1 <= current ? 'bg-orange-500' : 'bg-gray-200'
          }`}
        />
      ))}
    </div>
  )
}

function ErrorMsg({ msg }: { msg: string | null }) {
  if (!msg) return null
  return (
    <p className="text-sm text-red-600 mt-1" role="alert">
      {msg}
    </p>
  )
}

// ---- Step 1: Nome + Slug ----
function StepNameSlug({
  name,
  slug,
  onNext,
}: {
  name: string
  slug: string
  onNext: (name: string, slug: string) => void
}) {
  const [localName, setLocalName] = useState(name)
  const [localSlug, setLocalSlug] = useState(slug)
  const [slugStatus, setSlugStatus] = useState<SlugStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [slugTouched, setSlugTouched] = useState(false)

  const checkSlug = useCallback(async (value: string) => {
    const normalized = normalizeSlug(value)
    if (!SLUG_REGEX.test(normalized)) {
      setSlugStatus('invalid')
      return
    }
    setSlugStatus('checking')
    try {
      const res = await fetch(`/api/slug/check?slug=${encodeURIComponent(normalized)}`)
      const json = await res.json()
      setSlugStatus(json.available ? 'available' : 'taken')
    } catch {
      setSlugStatus('idle')
    }
  }, [])

  const handleNameChange = (value: string) => {
    setLocalName(value)
    if (!slugTouched) {
      const auto = normalizeSlug(value)
      setLocalSlug(auto)
      if (debounceRef.current) clearTimeout(debounceRef.current)
      debounceRef.current = setTimeout(() => checkSlug(auto), 300)
    }
  }

  const handleSlugChange = (value: string) => {
    setSlugTouched(true)
    const normalized = normalizeSlug(value)
    setLocalSlug(normalized)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => checkSlug(normalized), 300)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!localName.trim()) {
      setError('Informe o nome do restaurante.')
      return
    }
    const slug = normalizeSlug(localSlug)
    if (!SLUG_REGEX.test(slug)) {
      setError('O slug deve ter entre 3 e 40 caracteres usando letras, números e hífens.')
      return
    }
    if (slugStatus === 'taken') {
      setError('Esse slug já está em uso. Escolha outro.')
      return
    }
    if (slugStatus === 'checking') {
      setError('Aguarde a verificação do slug.')
      return
    }
    setError(null)
    onNext(localName.trim(), slug)
  }

  const slugHint = {
    idle: null,
    checking: <span className="text-gray-500">Verificando...</span>,
    available: <span className="text-green-600">Disponível</span>,
    taken: <span className="text-red-600">Já está em uso</span>,
    invalid: <span className="text-red-600">Formato inválido</span>,
  }[slugStatus]

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Seu restaurante</h1>
        <p className="text-gray-500 mt-1 text-sm">
          Como seu cardápio vai aparecer para os clientes.
        </p>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Nome do restaurante
        </label>
        <input
          type="text"
          value={localName}
          onChange={(e) => handleNameChange(e.target.value)}
          placeholder="Ex: Bistrô da Maria"
          maxLength={100}
          required
          className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Endereço do seu cardápio
        </label>
        <div className="flex items-center border border-gray-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-orange-500">
          <span className="px-3 py-2.5 bg-gray-100 text-gray-500 text-sm border-r border-gray-300 whitespace-nowrap">
            cardapio.ai/r/
          </span>
          <input
            type="text"
            value={localSlug}
            onChange={(e) => handleSlugChange(e.target.value)}
            placeholder="meu-restaurante"
            maxLength={40}
            required
            className="flex-1 px-3 py-2.5 text-gray-900 focus:outline-none bg-white min-w-0"
          />
        </div>
        {localSlug && (
          <p className="text-xs mt-1 text-gray-500">
            {slugHint}
          </p>
        )}
        <p className="text-xs text-gray-400 mt-1">
          Somente letras minúsculas, números e hífens. Este endereço será permanente após gerar o
          QR code.
        </p>
      </div>

      <ErrorMsg msg={error} />

      <button
        type="submit"
        disabled={slugStatus === 'checking' || slugStatus === 'taken' || slugStatus === 'invalid'}
        className="w-full bg-orange-500 hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-lg py-3 transition-colors"
      >
        Continuar
      </button>
    </form>
  )
}

// ---- Step 2: Logo (opcional) ----
function StepLogo({
  restaurantId,
  logoUrl,
  onNext,
  onSkip,
}: {
  restaurantId: string
  logoUrl: string | null
  onNext: (logoUrl: string) => void
  onSkip: () => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(logoUrl)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFile = (f: File) => {
    if (f.size > 2 * 1024 * 1024) {
      setError('A logo deve ter no máximo 2MB.')
      return
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) {
      setError('Formatos aceitos: JPG, PNG ou WebP.')
      return
    }
    setError(null)
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  const handleUpload = async () => {
    if (!file) return
    setUploading(true)
    setError(null)

    try {
      const urlRes = await fetch('/api/restaurants/logo/upload-url', { method: 'POST' })
      if (!urlRes.ok) {
        const j = await urlRes.json()
        setError(j.error ?? 'Erro ao obter URL de upload.')
        return
      }
      const { signedUrl } = await urlRes.json()

      const uploadRes = await fetch(signedUrl, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type },
      })
      if (!uploadRes.ok) {
        setError('Erro ao enviar logo. Tente novamente.')
        return
      }

      const processRes = await fetch('/api/restaurants/logo', { method: 'POST' })
      if (!processRes.ok) {
        const j = await processRes.json()
        setError(j.error ?? 'Erro ao processar logo.')
        return
      }
      const { logo_url } = await processRes.json()
      onNext(logo_url)
    } catch {
      setError('Erro de conexão. Tente novamente.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Logo do restaurante</h1>
        <p className="text-gray-500 mt-1 text-sm">
          Opcional — aparece no topo do seu cardápio e nas artes para Instagram.
        </p>
      </div>

      <label className="block cursor-pointer">
        <div className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center hover:border-orange-400 transition-colors">
          {preview ? (
            <img
              src={preview}
              alt="Preview da logo"
              className="mx-auto h-24 w-24 object-contain rounded-lg"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-gray-400">
              <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
              <span className="text-sm">Toque para escolher a logo</span>
              <span className="text-xs">JPG, PNG ou WebP • Máx 2MB</span>
            </div>
          )}
        </div>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) handleFile(f)
          }}
        />
      </label>

      <ErrorMsg msg={error} />

      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={handleUpload}
          disabled={!file || uploading}
          className="w-full bg-orange-500 hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-lg py-3 transition-colors"
        >
          {uploading ? 'Enviando...' : 'Salvar logo e continuar'}
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="w-full text-gray-500 hover:text-gray-700 text-sm py-2 transition-colors"
        >
          Pular por enquanto
        </button>
      </div>
    </div>
  )
}

// ---- Step 3: Primeiro prato ----
function StepFirstDish({
  restaurantId,
  onNext,
}: {
  restaurantId: string
  onNext: (dishId: string) => void
}) {
  const [name, setName] = useState('')
  const [ingredients, setIngredients] = useState('')
  const [priceStr, setPriceStr] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const [state, setState] = useState<{ error: string | null; dish_id: string | null }>({
    error: null,
    dish_id: null,
  })

  useEffect(() => {
    if (state.dish_id) onNext(state.dish_id)
  }, [state.dish_id, onNext])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('Informe o nome do prato.')
      return
    }
    const price = parseFloat(priceStr.replace(',', '.'))
    if (isNaN(price) || price < 0) {
      setError('Informe um preço válido.')
      return
    }
    const price_cents = Math.round(price * 100)
    setError(null)

    const fd = new FormData()
    fd.set('restaurant_id', restaurantId)
    fd.set('name', name.trim())
    fd.set('ingredients', ingredients.trim())
    fd.set('price_cents', String(price_cents))

    startTransition(async () => {
      const result = await createFirstDish(state, fd)
      setState(result)
    })
  }

  const displayError = state.error ?? error

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Primeiro prato</h1>
        <p className="text-gray-500 mt-1 text-sm">
          Cadastre pelo menos um prato para continuar. Você pode adicionar mais depois.
        </p>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Nome do prato</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex: Frango grelhado com legumes"
          maxLength={100}
          required
          className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Ingredientes <span className="text-gray-400 font-normal">(opcional)</span>
        </label>
        <textarea
          value={ingredients}
          onChange={(e) => setIngredients(e.target.value)}
          placeholder="Ex: Frango, azeite, alecrim, batata doce"
          maxLength={300}
          rows={2}
          className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500 resize-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Preço</label>
        <div className="flex items-center border border-gray-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-orange-500">
          <span className="px-3 py-2.5 bg-gray-100 text-gray-500 text-sm border-r border-gray-300">
            R$
          </span>
          <input
            type="text"
            inputMode="decimal"
            value={priceStr}
            onChange={(e) => setPriceStr(e.target.value)}
            placeholder="0,00"
            required
            className="flex-1 px-3 py-2.5 text-gray-900 focus:outline-none bg-white"
          />
        </div>
      </div>

      <p className="text-xs text-gray-400">
        A descrição será gerada automaticamente pela IA. Você pode adicionar a foto do prato no
        dashboard.
      </p>

      <ErrorMsg msg={displayError} />

      <button
        type="submit"
        disabled={isPending}
        className="w-full bg-orange-500 hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-lg py-3 transition-colors"
      >
        {isPending ? 'Cadastrando...' : 'Cadastrar prato e continuar'}
      </button>
    </form>
  )
}

// ---- Step 4: Finalizar ----
function StepFinalize({ slug, onFinish }: { slug: string; onFinish: () => void }) {
  return (
    <div className="space-y-6 text-center">
      <div className="flex justify-center">
        <div className="w-20 h-20 rounded-full bg-orange-100 flex items-center justify-center">
          <svg className="w-10 h-10 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
        <h1 className="text-2xl font-bold text-gray-900">Tudo pronto!</h1>
        <p className="text-gray-500 mt-2 text-sm">
          Seu restaurante foi configurado. Agora vá ao dashboard para adicionar mais pratos, gerar o
          QR code e criar artes para o Instagram.
        </p>
      </div>

      <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 text-left">
        <p className="text-xs text-gray-500 mb-1">Endereço do seu cardápio</p>
        <p className="font-mono text-sm text-orange-700 break-all">
          cardapio.ai/r/{slug}
        </p>
      </div>

      <button
        type="button"
        onClick={onFinish}
        className="w-full bg-orange-500 hover:bg-orange-600 text-white font-semibold rounded-lg py-3 transition-colors"
      >
        Ir para o dashboard
      </button>
    </div>
  )
}

// ---- Main Page ----
export default function OnboardingPage() {
  const router = useRouter()
  const [state, setState] = useState<State>({
    step: 1,
    name: '',
    slug: '',
    restaurantId: null,
    restaurantSlug: null,
    logoUrl: null,
    dishId: null,
  })
  const [createError, setCreateError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const goToStep = (step: Step) => setState((s) => ({ ...s, step }))

  const handleNameSlugNext = (name: string, slug: string) => {
    setState((s) => ({ ...s, name, slug }))

    const fd = new FormData()
    fd.set('name', name)
    fd.set('slug', slug)

    startTransition(async () => {
      const result = await createRestaurant({ error: null, restaurant: null }, fd)
      if (result.error) {
        setCreateError(result.error)
        return
      }
      setCreateError(null)
      setState((s) => ({
        ...s,
        restaurantId: result.restaurant!.id,
        restaurantSlug: result.restaurant!.slug,
        step: 2,
      }))
    })
  }

  if (isPending) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="flex flex-col items-center gap-3 text-gray-500">
          <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Criando seu restaurante...</span>
        </div>
      </div>
    )
  }

  return (
    <div>
      <StepIndicator current={state.step} total={4} />

      {state.step === 1 && (
        <>
          <StepNameSlug
            name={state.name}
            slug={state.slug}
            onNext={handleNameSlugNext}
          />
          {createError && <ErrorMsg msg={createError} />}
        </>
      )}

      {state.step === 2 && state.restaurantId && (
        <StepLogo
          restaurantId={state.restaurantId}
          logoUrl={state.logoUrl}
          onNext={(logoUrl) => {
            setState((s) => ({ ...s, logoUrl, step: 3 }))
          }}
          onSkip={() => goToStep(3)}
        />
      )}

      {state.step === 3 && state.restaurantId && (
        <StepFirstDish
          restaurantId={state.restaurantId}
          onNext={(dishId) => {
            setState((s) => ({ ...s, dishId, step: 4 }))
          }}
        />
      )}

      {state.step === 4 && state.restaurantSlug && (
        <StepFinalize
          slug={state.restaurantSlug}
          onFinish={() => router.push('/dashboard')}
        />
      )}
    </div>
  )
}
