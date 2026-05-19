import Link from 'next/link'

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  return (
    <main className="max-w-lg mx-auto px-4 pt-6">
      <div className="flex items-center gap-3 mb-6">
        <Link
          href={`/dashboard/dishes/${id}`}
          className="text-gray-500 hover:text-gray-700 min-h-[44px] flex items-center"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </Link>
        <h1 className="text-xl font-bold text-gray-900">Gerar post</h1>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-center">
        <p className="text-sm font-medium text-amber-800">
          Geração de post para Instagram em breve!
        </p>
        <p className="text-sm text-amber-700 mt-1">
          Esta funcionalidade será disponibilizada em uma próxima atualização.
        </p>
        <Link
          href="/dashboard"
          className="mt-4 inline-block bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold rounded-lg px-5 py-2.5 transition-colors"
        >
          Voltar ao cardápio
        </Link>
      </div>
    </main>
  )
}
