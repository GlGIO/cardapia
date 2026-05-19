import { notFound } from 'next/navigation'
import { Metadata } from 'next'
import { cacheTag, cacheLife } from 'next/cache'
import { createAnonClient } from '@/lib/supabase/anon'

interface Props {
  params: Promise<{ slug: string }>
}

interface Category {
  id: string
  name: string
  position: number
}

interface Dish {
  id: string
  name: string
  description: string | null
  price_cents: number
  photo_enhanced_url: string | null
  category_id: string | null
  is_seasonal_eligible: boolean
  seasonal_price_cents: number | null
  seasonal_name_override: string | null
  seasonal_description_override: string | null
}

interface MenuData {
  id: string
  name: string
  slug: string
  logo_url: string | null
  seasonal_mode_active: boolean
  categories: Category[]
  dishes: Dish[]
}

const brl = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)

async function fetchMenu(slug: string): Promise<MenuData | null> {
  'use cache'
  cacheTag(`restaurant:${slug}`)
  cacheLife({ revalidate: 30, expire: 3600 })

  const supabase = createAnonClient()

  const { data: restaurant } = await supabase
    .from('public_menu')
    .select('id, name, slug, logo_url, seasonal_mode_active')
    .eq('slug', slug)
    .single()

  if (!restaurant) return null

  const { data: categories } = await supabase
    .from('categories')
    .select('id, name, position')
    .eq('restaurant_id', restaurant.id)
    .order('position', { ascending: true })

  let dishQuery = supabase
    .from('dishes')
    .select(
      'id, name, description, price_cents, photo_enhanced_url, category_id, is_seasonal_eligible, seasonal_price_cents, seasonal_name_override, seasonal_description_override'
    )
    .eq('restaurant_id', restaurant.id)
    .eq('archived', false)
    .order('position', { ascending: true })

  if (restaurant.seasonal_mode_active) {
    dishQuery = dishQuery.eq('is_seasonal_eligible', true)
  }

  const { data: dishes } = await dishQuery

  return {
    ...restaurant,
    categories: categories ?? [],
    dishes: dishes ?? [],
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const menu = await fetchMenu(slug)

  if (!menu) return { title: 'Cardápio não encontrado' }

  const appUrl = process.env.NEXT_PUBLIC_APP_BASE_URL ?? ''
  const menuUrl = `${appUrl}/r/${slug}`

  return {
    title: `Cardápio — ${menu.name}`,
    description: `Veja o cardápio completo de ${menu.name}.`,
    openGraph: {
      title: `Cardápio — ${menu.name}`,
      description: `Veja o cardápio completo de ${menu.name}.`,
      url: menuUrl,
      siteName: menu.name,
      images: menu.logo_url ? [{ url: menu.logo_url }] : [],
      type: 'website',
    },
  }
}

function getEffectiveDish(dish: Dish, seasonal: boolean) {
  if (!seasonal || !dish.is_seasonal_eligible) {
    return {
      name: dish.name,
      description: dish.description,
      price_cents: dish.price_cents,
    }
  }
  return {
    name: dish.seasonal_name_override ?? dish.name,
    description: dish.seasonal_description_override ?? dish.description,
    price_cents: dish.seasonal_price_cents ?? dish.price_cents,
  }
}

interface GroupedSection {
  title: string
  dishes: (Dish & { effectiveName: string; effectiveDescription: string | null; effectivePrice: number })[]
}

function groupDishes(dishes: Dish[], categories: Category[], seasonal: boolean): GroupedSection[] {
  const catMap = new Map(categories.map((c) => [c.id, c]))
  const sections = new Map<string | null, GroupedSection>()

  for (const cat of categories) {
    sections.set(cat.id, { title: cat.name, dishes: [] })
  }
  sections.set(null, { title: 'Outros', dishes: [] })

  for (const dish of dishes) {
    const key = dish.category_id && catMap.has(dish.category_id) ? dish.category_id : null
    const eff = getEffectiveDish(dish, seasonal)
    const entry = { ...dish, effectiveName: eff.name, effectiveDescription: eff.description, effectivePrice: eff.price_cents }
    sections.get(key)!.dishes.push(entry)
  }

  const result: GroupedSection[] = []
  for (const cat of categories) {
    const s = sections.get(cat.id)!
    if (s.dishes.length > 0) result.push(s)
  }
  const outros = sections.get(null)!
  if (outros.dishes.length > 0) result.push(outros)

  return result
}

function buildJsonLd(menu: MenuData, sections: GroupedSection[], appUrl: string) {
  const menuUrl = `${appUrl}/r/${menu.slug}`
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Restaurant',
        name: menu.name,
        url: menuUrl,
        ...(menu.logo_url ? { image: menu.logo_url } : {}),
        hasMenu: { '@id': `${menuUrl}#menu` },
      },
      {
        '@type': 'Menu',
        '@id': `${menuUrl}#menu`,
        name: `Cardápio de ${menu.name}`,
        hasMenuSection: sections.map((section) => ({
          '@type': 'MenuSection',
          name: section.title,
          hasMenuItem: section.dishes.map((dish) => ({
            '@type': 'MenuItem',
            name: dish.effectiveName,
            description: dish.effectiveDescription ?? undefined,
            offers: {
              '@type': 'Offer',
              price: (dish.effectivePrice / 100).toFixed(2),
              priceCurrency: 'BRL',
            },
            ...(dish.photo_enhanced_url ? { image: dish.photo_enhanced_url } : {}),
          })),
        })),
      },
    ],
  }
}

export default async function MenuPage({ params }: Props) {
  const { slug } = await params
  const menu = await fetchMenu(slug)

  if (!menu) notFound()

  const appUrl = process.env.NEXT_PUBLIC_APP_BASE_URL ?? ''
  const hitUrl = `/api/r/${slug}/hit`
  const sections = groupDishes(menu.dishes, menu.categories, menu.seasonal_mode_active)
  const jsonLd = buildJsonLd(menu, sections, appUrl)

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <main className="min-h-screen bg-white pb-16">
        {/* Header */}
        <header className="bg-white border-b border-gray-100 px-4 py-5 flex items-center gap-3">
          {menu.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={menu.logo_url}
              alt={`Logo ${menu.name}`}
              width={48}
              height={48}
              className="w-12 h-12 rounded-full object-cover flex-shrink-0"
            />
          )}
          <div>
            <h1 className="text-xl font-bold text-gray-900 leading-tight">{menu.name}</h1>
            {menu.seasonal_mode_active && (
              <span className="inline-block mt-1 text-xs font-medium bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">
                Cardápio especial
              </span>
            )}
          </div>
        </header>

        {/* Sections */}
        <div className="max-w-2xl mx-auto">
          {sections.length === 0 && (
            <p className="text-center text-gray-400 py-16 text-sm">Nenhum item disponível no momento.</p>
          )}

          {sections.map((section) => (
            <section key={section.title} className="mt-6">
              <h2 className="px-4 text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3">
                {section.title}
              </h2>

              <ul className="divide-y divide-gray-100">
                {section.dishes.map((dish) => (
                  <li key={dish.id} className="flex gap-3 px-4 py-4">
                    {dish.photo_enhanced_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={dish.photo_enhanced_url}
                        alt={dish.effectiveName}
                        width={80}
                        height={80}
                        className="w-20 h-20 rounded-xl object-cover flex-shrink-0 bg-gray-100"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-gray-900 text-base leading-snug">
                        {dish.effectiveName}
                      </p>
                      {dish.effectiveDescription && (
                        <p className="mt-1 text-sm text-gray-500 leading-relaxed line-clamp-3">
                          {dish.effectiveDescription}
                        </p>
                      )}
                      <p className="mt-2 text-base font-bold text-orange-500">
                        {brl(dish.effectivePrice)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>

      {/* Fire-and-forget hit counter */}
      <script
        dangerouslySetInnerHTML={{
          __html: `fetch(${JSON.stringify(hitUrl)},{method:'POST',keepalive:true})`,
        }}
      />
    </>
  )
}
