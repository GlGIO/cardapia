interface Props {
  params: Promise<{ slug: string }>
}

export default async function MenuPage({ params }: Props) {
  const { slug } = await params
  return (
    <main className="min-h-screen p-8">
      <h1 className="text-2xl font-bold">Cardápio: {slug}</h1>
    </main>
  )
}
