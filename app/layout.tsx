import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'

/**
 * Inter font loaded from Google Fonts during development.
 * For production, replace with next/font/local using files from public/fonts/:
 *   Inter-Regular.woff2, Inter-SemiBold.woff2, Inter-Bold.woff2
 * See public/fonts/README.md for instructions.
 */
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
  weight: ['400', '600', '700'],
})

export const metadata: Metadata = {
  title: 'Cardapio.AI',
  description: 'Cardápios digitais inteligentes para restaurantes',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="pt-BR" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  )
}
