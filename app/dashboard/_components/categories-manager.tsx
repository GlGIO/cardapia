'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Category = { id: string; name: string; position: number }

export default function CategoriesManager({
  initialCategories,
}: {
  initialCategories: Category[]
}) {
  const router = useRouter()
  const [categories, setCategories] = useState(initialCategories)
  const [newName, setNewName] = useState('')
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    setAdding(true)
    setError(null)
    try {
      const position = categories.length
      const res = await fetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName.trim(), position }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'Erro ao criar categoria.')
        return
      }
      const created = await res.json()
      setCategories((prev) => [...prev, { id: created.id, name: created.name, position: created.position }])
      setNewName('')
      router.refresh()
    } finally {
      setAdding(false)
    }
  }

  const startEdit = (cat: Category) => {
    setEditingId(cat.id)
    setEditName(cat.name)
    setError(null)
  }

  const saveEdit = async (id: string) => {
    if (!editName.trim()) return
    setError(null)
    const res = await fetch(`/api/categories/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: editName.trim() }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setError(data.error ?? 'Erro ao salvar categoria.')
      return
    }
    setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, name: editName.trim() } : c)))
    setEditingId(null)
    router.refresh()
  }

  const deleteCategory = async (id: string) => {
    if (!confirm('Remover esta categoria? Os pratos não serão excluídos.')) return
    setDeletingId(id)
    setError(null)
    try {
      const res = await fetch(`/api/categories/${id}`, { method: 'DELETE' })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'Erro ao remover categoria.')
        return
      }
      setCategories((prev) => prev.filter((c) => c.id !== id))
      router.refresh()
    } finally {
      setDeletingId(null)
    }
  }

  const move = async (id: string, direction: 'up' | 'down') => {
    const idx = categories.findIndex((c) => c.id === id)
    if (direction === 'up' && idx === 0) return
    if (direction === 'down' && idx === categories.length - 1) return

    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    const swapCat = categories[swapIdx]
    const thisCat = categories[idx]
    if (!swapCat || !thisCat) return
    const newPosition = swapCat.position

    const updated = categories.map((c, i) => {
      if (i === idx) return { ...c, position: newPosition }
      if (i === swapIdx) return { ...c, position: thisCat.position }
      return c
    })
    setCategories(updated.sort((a, b) => a.position - b.position))

    await fetch(`/api/categories/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ position: newPosition }),
    })
    router.refresh()
  }

  return (
    <div className="space-y-4 pb-6">
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={addCategory} className="flex gap-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nova categoria..."
          className="flex-1 border border-gray-300 rounded-lg px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 min-h-[44px]"
        />
        <button
          type="submit"
          disabled={adding || !newName.trim()}
          className="bg-orange-500 hover:bg-orange-600 text-white font-semibold rounded-lg px-4 min-h-[44px] transition-colors disabled:opacity-50"
        >
          {adding ? '...' : 'Adicionar'}
        </button>
      </form>

      {categories.length === 0 && (
        <p className="text-center text-gray-400 text-sm py-8">
          Nenhuma categoria criada ainda.
        </p>
      )}

      <div className="space-y-2">
        {categories.map((cat, idx) => (
          <div
            key={cat.id}
            className="bg-white border border-gray-200 rounded-xl flex items-center gap-2 px-3 py-2 min-h-[56px]"
          >
            <div className="flex flex-col gap-0.5">
              <button
                type="button"
                onClick={() => move(cat.id, 'up')}
                disabled={idx === 0}
                className="text-gray-400 hover:text-gray-700 disabled:opacity-20 p-0.5"
                aria-label="Mover para cima"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => move(cat.id, 'down')}
                disabled={idx === categories.length - 1}
                className="text-gray-400 hover:text-gray-700 disabled:opacity-20 p-0.5"
                aria-label="Mover para baixo"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </div>

            {editingId === cat.id ? (
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveEdit(cat.id)
                  if (e.key === 'Escape') setEditingId(null)
                }}
                autoFocus
                className="flex-1 border border-orange-400 rounded px-2 py-1 text-sm focus:outline-none min-h-[36px]"
              />
            ) : (
              <span className="flex-1 text-sm font-medium text-gray-800">{cat.name}</span>
            )}

            {editingId === cat.id ? (
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => saveEdit(cat.id)}
                  className="text-green-600 hover:text-green-700 font-medium text-sm px-2 py-1 min-h-[36px]"
                >
                  Salvar
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="text-gray-500 hover:text-gray-700 text-sm px-2 py-1 min-h-[36px]"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => startEdit(cat)}
                  className="text-gray-500 hover:text-gray-700 text-sm px-2 py-1 min-h-[44px]"
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => deleteCategory(cat.id)}
                  disabled={deletingId === cat.id}
                  className="text-red-500 hover:text-red-700 text-sm px-2 py-1 min-h-[44px] disabled:opacity-40"
                >
                  {deletingId === cat.id ? '...' : 'Remover'}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
