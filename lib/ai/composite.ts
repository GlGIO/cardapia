import 'server-only'
import path from 'path'
import fs from 'fs'
import sharp from 'sharp'

// Loaded once per process; TTF has broader librsvg support than WOFF2
let _boldB64: string | null = null
let _semiBoldB64: string | null = null

function boldFont(): string {
  if (!_boldB64) {
    _boldB64 = fs
      .readFileSync(path.join(process.cwd(), 'public', 'fonts', 'Inter-Bold.ttf'))
      .toString('base64')
  }
  return _boldB64
}

function semiBoldFont(): string {
  if (!_semiBoldB64) {
    _semiBoldB64 = fs
      .readFileSync(path.join(process.cwd(), 'public', 'fonts', 'Inter-SemiBold.ttf'))
      .toString('base64')
  }
  return _semiBoldB64
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

// Truncate with ellipsis to avoid text overflow at 64px in ~1000px width
function truncate(s: string, max: number): string {
  return s.length <= max ? s : s.substring(0, max - 1) + '…'
}

export interface CompositeOptions {
  dishName: string
  /** Pre-formatted BRL price string, e.g. "R$ 29,90" */
  priceBrl: string
  logoBuffer?: Buffer | null
  restaurantName: string
}

export async function buildPostImage(
  baseImageBuffer: Buffer,
  opts: CompositeOptions,
): Promise<Buffer> {
  const SIZE = 1080
  const BAND_HEIGHT = Math.round(SIZE * 0.22) // 237px
  const BAND_Y = SIZE - BAND_HEIGHT
  const LOGO_SIZE = Math.round(SIZE * 0.15) // 162px
  const LOGO_PADDING = Math.round(SIZE * 0.04) // 43px
  const LOGO_INNER = LOGO_SIZE - 16

  const logoCX = SIZE - LOGO_PADDING - LOGO_SIZE / 2
  const logoCY = LOGO_PADDING + LOGO_SIZE / 2
  const logoR = LOGO_SIZE / 2

  // Prepare logo image or fallback text inside circle
  let logoClipDef = ''
  let logoContent = ''

  if (opts.logoBuffer) {
    const processed = await sharp(opts.logoBuffer)
      .resize(LOGO_INNER, LOGO_INNER, {
        fit: 'contain',
        background: { r: 255, g: 255, b: 255, alpha: 0 },
      })
      .png()
      .toBuffer()
    const b64 = processed.toString('base64')
    const imgX = SIZE - LOGO_PADDING - LOGO_SIZE + 8
    const imgY = LOGO_PADDING + 8
    logoClipDef = `<clipPath id="lc"><circle cx="${logoCX}" cy="${logoCY}" r="${logoR - 1}"/></clipPath>`
    logoContent =
      `<image href="data:image/png;base64,${b64}" ` +
      `x="${imgX}" y="${imgY}" width="${LOGO_INNER}" height="${LOGO_INNER}" ` +
      `clip-path="url(#lc)"/>`
  } else {
    const abbrev = escapeXml(opts.restaurantName.substring(0, 2).toUpperCase())
    logoContent =
      `<text x="${logoCX}" y="${logoCY}" ` +
      `font-family="InterBold,sans-serif" font-size="52" font-weight="700" ` +
      `fill="#333" text-anchor="middle" dominant-baseline="central">${abbrev}</text>`
  }

  const name = escapeXml(truncate(opts.dishName, 28))
  const price = escapeXml(opts.priceBrl)

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
  width="${SIZE}" height="${SIZE}">
  <defs>
    <style>
      @font-face {
        font-family: 'InterBold';
        src: url('data:font/truetype;base64,${boldFont()}') format('truetype');
      }
      @font-face {
        font-family: 'InterSemiBold';
        src: url('data:font/truetype;base64,${semiBoldFont()}') format('truetype');
      }
    </style>
    <filter id="ts" x="-5%" y="-5%" width="110%" height="110%">
      <feDropShadow dx="1" dy="1" stdDeviation="2" flood-color="#000" flood-opacity="0.7"/>
    </filter>
    ${logoClipDef}
  </defs>

  <!-- Bottom band -->
  <rect x="0" y="${BAND_Y}" width="${SIZE}" height="${BAND_HEIGHT}" fill="#000" fill-opacity="0.6"/>

  <!-- Dish name -->
  <text x="40" y="${BAND_Y + 74}"
    font-family="InterBold,sans-serif" font-size="64" font-weight="700"
    fill="white" filter="url(#ts)">${name}</text>

  <!-- Price -->
  <text x="40" y="${BAND_Y + 144}"
    font-family="InterSemiBold,sans-serif" font-size="48" font-weight="600"
    fill="white" filter="url(#ts)">${price}</text>

  <!-- Logo circle -->
  <circle cx="${logoCX}" cy="${logoCY}" r="${logoR}" fill="white"/>
  ${logoContent}
</svg>`

  return sharp(baseImageBuffer)
    .resize(SIZE, SIZE)
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .png()
    .toBuffer()
}
