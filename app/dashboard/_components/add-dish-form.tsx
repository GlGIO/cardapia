'use client'
import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient as createBrowserClient } from '@/lib/supabase/browser'

type Category = { id: string; name: string }

type Props = {
  categories: Category[]
}

type Step = 'photo' | 'details' | 'uploading'

export default function AddDishForm({ categories }: Props) {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>('photo')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [ingredients, setIngredients] = useState('')
  const [priceRaw, setPriceRaw] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    setFile(f)
    setPreview(URL.createObjectURL(f))
    setStep('details')
  }

  const priceCents = () => {
    const v = parseFloat(priceRaw.replace(',', '.'))
    return isNaN(v) ? null : Math.round(v * 100)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!file) {
      setError('Selecione uma foto do prato.')
      return
    }
    const cents = priceCents()
    if (!name.trim()) {
      setError('Informe o nome do prato.')
      return
    }
    if (cents === null || cents < 0) {
      setError('Informe um preço válido.')
      return
    }

    setStep('uploading')

    try {
      // 1. Get signed upload URL
      const urlRes = await fetch('/api/dishes/upload-url', { method: 'POST' })
      if (!urlRes.ok) {
        const data = await urlRes.json().catch(() => ({}))
        if (urlRes.status === 402) {
          setError(data.error ?? 'Limite de pratos atingido. Faça upgrade do plano.')
        } else {
          setError(data.error ?? 'Erro ao iniciar upload. Tente novamente.')
        }
        setStep('details')
        return
      }
      const { dish_id, token } = await urlRes.json()

      // 2. Upload file via Supabase client
      const uploadPath = `originals/${dish_id}.jpg`
      const supabase = createBrowserClient()
      const { error: uploadErr } = await supabase.storage
        .from('dishes-originals')
        .uploadToSignedUrl(uploadPath, token, file, { contentType: file.type })

      if (uploadErr) {
        setError('Erro ao enviar foto. Tente novamente.')
        setStep('details')
        return
      }

      // 3. Create dish
      const dishRes = await fetch('/api/dishes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dish_id,
          name: name.trim(),
          ingredients: ingredients.trim() || undefined,
          price_cents: cents,
          category_id: categoryId || null,
        }),
      })

      if (!dishRes.ok) {
        const data = await dishRes.json().catch(() => ({}))
        setError(data.error ?? 'Erro ao salvar prato. Tente novamente.')
        setStep('details')
        return
      }

      router.push('/dashboard')
      router.refresh()
    } catch {
      setError('Erro inesperado. Tente novamente.')
      setStep('details')
    }
  }

  if (step === 'photo') {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="w-full border-2 border-dashed border-gray-300 rounded-xl p-8 flex flex-col items-center gap-3 text-gray-500 hover:border-orange-400 hover:text-orange-600 transition-colors min-h-[200px] justify-center"
        >
          <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <span className="font-medium">Tirar foto ou escolher da galeria</span>
          <span className="text-sm">JPEG ou PNG, máx. 10 MB</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>
    )
  }

  if (step === 'uploading') {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-gray-500">
        <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
        <p className="font-medium">Enviando prato...</p>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {preview && (
        <div className="relative">
          <img src={preview} alt="Preview" className="w-full h-48 object-cover rounded-xl" />
          <button
            type="button"
            onClick={() => { setFile(null); setPreview(null); setStep('photo') }}
            className="absolute top-2 right-2 bg-black/50 text-white rounded-full w-8 h-8 flex items-center justify-center hover:bg-black/70"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1.5">
          Nome do prato <span className="text-red-500">*</span>
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex: Frango grelhado com arroz"
          className="w-full border border-gray-300 rounded-lg px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 min-h-[44px]"
          required
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1.5">Ingredientes</label>
        <textarea
          value={ingredients}
          onChange={(e) => setIngredients(e.target.value)}
          placeholder="Ex: Frango, arroz branco, salada..."
          rows={2}
          className="w-full border border-gray-300 rounded-lg px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 resize-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1.5">
          Preço (R$) <span className="text-red-500">*</span>
        </label>
        <input
          type="text"
          inputMode="decimal"
          value={priceRaw}
          onChange={(e) => setPriceRaw(e.target.value)}
          placeholder="Ex: 29,90"
          className="w-full border border-gray-300 rounded-lg px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 min-h-[44px]"
          required
        />
      </div>

      {categories.length > 0 && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">Categoria</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 min-h-[44px] bg-white"
          >
            <option value="">Sem categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <button
        type="submit"
        className="w-full bg-orange-500 hover:bg-orange-600 text-white font-semibold rounded-lg py-3.5 min-h-[44px] transition-colors"
      >
        Salvar prato
      </button>
    </form>
  )
}
