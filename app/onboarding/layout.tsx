import type { ReactNode } from 'react'

export const metadata = {
  title: 'Configurar restaurante — Cardapio.AI',
}

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-white border-b border-gray-200 px-4 py-3">
        <div className="max-w-lg mx-auto flex items-center gap-2">
          <span className="font-bold text-orange-500 text-xl">Cardapio.AI</span>
        </div>
      </header>
      <main className="flex-1 flex flex-col items-center justify-start px-4 py-8">
        <div className="w-full max-w-lg">{children}</div>
      </main>
    </div>
  )
}
