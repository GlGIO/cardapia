import 'server-only'
import sharp from 'sharp'

export async function enhanceDishPhoto(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer)
    .rotate()
    .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
    .normalize()
    .modulate({ brightness: 1.05 })
    .sharpen()
    .jpeg({ quality: 85, progressive: true })
    .toBuffer()
}
