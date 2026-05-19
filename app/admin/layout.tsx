import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { assertAdmin } from '@/lib/admin/allowlist'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')
  assertAdmin(user)

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-gray-900 text-white px-6 py-3 flex items-center gap-6">
        <span className="font-bold text-sm tracking-widest uppercase text-orange-400">Admin</span>
        <Link href="/admin/ai-jobs" className="text-sm hover:text-orange-300 transition-colors">
          AI Jobs
        </Link>
        <Link href="/admin/ai-usage" className="text-sm hover:text-orange-300 transition-colors">
          Uso de IA
        </Link>
        <Link href="/admin/menu-views" className="text-sm hover:text-orange-300 transition-colors">
          Visualizações
        </Link>
      </nav>
      <main className="p-6 max-w-7xl mx-auto">{children}</main>
    </div>
  )
}
