'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Category = { id: string; name: string }

type Dish = {
  id: string
  name: string
  ingredients: string | null
  description: string | null
  price_cents: number
  photo_enhanced_url: string | null
  category_id: string | null
  is_seasonal_eligible: boolean
  seasonal_price_cents: number | null
  seasonal_name_override: string | null
  seasonal_description_override: string | null
}

type Props = {
  dish: Dish
  categories: Category[]
  seasonalEnabled: boolean
}

const toBRL = (cents: number) =>
  (cents / 100).toFixed(2).replace('.', ',')

const parseBRL = (raw: string): number | null => {
  const v = parseFloat(raw.replace(',', '.'))
  return isNaN(v) ? null : Math.round(v * 100)
}

export default function DishEditForm({ dish, categories, seasonalEnabled }: Props) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const [name, setName] = useState(dish.name)
  const [ingredients, setIngredients] = useState(dish.ingredients ?? '')
  const [price, setPrice] = useState(toBRL(dish.price_cents))
  const [categoryId, setCategoryId] = useState(dish.category_id ?? '')
  const [isSeasonalEligible, setIsSeasonalEligible] = useState(dish.is_seasonal_eligible)
  const [seasonalPrice, setSeasonalPrice] = useState(
    dish.seasonal_price_cents != null ? toBRL(dish.seasonal_price_cents) : '',
  )
  const [seasonalName, setSeasonalName] = useState(dish.seasonal_name_override ?? '')
  const [seasonalDesc, setSeasonalDesc] = useState(dish.seasonal_description_override ?? '')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(false)

    const cents = parseBRL(price)
    if (!name.trim()) { setError('Nome é obrigatório.'); return }
    if (cents === null || cents < 0) { setError('Preço inválido.'); return }

    if (isSeasonalEligible) {
      const sCents = parseBRL(seasonalPrice)
      if (sCents === null || sCents < 0) {
        setError('Preço sazonal é obrigatório quando o prato é elegível para modo sazonal.')
        return
      }
    }

    setSaving(true)
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        ingredients: ingredients.trim() || null,
        price_cents: cents,
        category_id: categoryId || null,
        is_seasonal_eligible: isSeasonalEligible,
        seasonal_name_override: seasonalName.trim() || null,
        seasonal_description_override: seasonalDesc.trim() || null,
      }

      if (isSeasonalEligible) {
        payload.seasonal_price_cents = parseBRL(seasonalPrice)
      } else {
        payload.seasonal_price_cents = null
      }

      const res = await fetch(`/api/dishes/${dish.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'Erro ao salvar. Tente novamente.')
        return
      }

      setSuccess(true)
      setTimeout(() => router.push('/dashboard'), 800)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 pb-6">
      {dish.photo_enhanced_url && (
        <img
          src={dish.photo_enhanced_url}
          alt={dish.name}
          className="w-full h-44 object-cover rounded-xl"
        />
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-700">
          Prato salvo com sucesso!
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1.5">
          Nome <span className="text-red-500">*</span>
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 min-h-[44px]"
          required
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1.5">Ingredientes</label>
        <textarea
          value={ingredients}
          onChange={(e) => setIngredients(e.target.value)}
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
          value={price}
          onChange={(e) => setPrice(e.target.value)}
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

      {seasonalEnabled && (
        <div className="border border-gray-200 rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-800">Modo sazonal</p>
              <p className="text-xs text-gray-500 mt-0.5">Aparece no cardápio quando o modo sazonal estiver ativo</p>
            </div>
            <button
              type="button"
              onClick={() => setIsSeasonalEligible(!isSeasonalEligible)}
              className={`relative inline-flex w-11 h-6 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-orange-400 ${
                isSeasonalEligible ? 'bg-orange-500' : 'bg-gray-300'
              }`}
            >
              <span
                className={`inline-block w-5 h-5 bg-white rounded-full shadow transform transition-transform mt-0.5 ${
                  isSeasonalEligible ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          {isSeasonalEligible && (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Preço sazonal (R$) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={seasonalPrice}
                  onChange={(e) => setSeasonalPrice(e.target.value)}
                  placeholder="Ex: 24,90"
                  className="w-full border border-gray-300 rounded-lg px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 min-h-[44px]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Nome alternativo (opcional)
                </label>
                <input
                  type="text"
                  value={seasonalName}
                  onChange={(e) => setSeasonalName(e.target.value)}
                  placeholder="Nome especial para a temporada"
                  className="w-full border border-gray-300 rounded-lg px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 min-h-[44px]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Descrição alternativa (opcional)
                </label>
                <textarea
                  value={seasonalDesc}
                  onChange={(e) => setSeasonalDesc(e.target.value)}
                  rows={2}
                  placeholder="Descrição especial para a temporada"
                  className="w-full border border-gray-300 rounded-lg px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 resize-none"
                />
              </div>
            </>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        className="w-full bg-orange-500 hover:bg-orange-600 text-white font-semibold rounded-lg py-3.5 min-h-[44px] transition-colors disabled:opacity-60"
      >
        {saving ? 'Salvando...' : 'Salvar alterações'}
      </button>
    </form>
  )
}
