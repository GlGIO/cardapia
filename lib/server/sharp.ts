import sharp from 'sharp'

export async function optimizeDishPhoto(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer)
    .resize(1200, 1200, { fit: 'cover', position: 'center' })
    .webp({ quality: 85 })
    .toBuffer()
}

export async function generatePostImage(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer)
    .resize(1080, 1080, { fit: 'cover', position: 'center' })
    .jpeg({ quality: 90 })
    .toBuffer()
}
