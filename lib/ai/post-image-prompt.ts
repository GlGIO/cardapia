import 'server-only'

export function buildPostImagePrompt(dishName: string, ingredients?: string | null): string {
  const ingredientsPart = ingredients ? `, ${ingredients}` : ''
  return (
    `Professional food photography of ${dishName}${ingredientsPart}, ` +
    `soft natural lighting, shallow depth of field, top-down or 45° angle, ` +
    `on a neutral textured surface (light wood or matte ceramic), warm color palette, ` +
    `no text, no logos, no people, 1:1 square composition with the dish centered, ` +
    `generous negative space at the bottom third for text overlay`
  )
}
