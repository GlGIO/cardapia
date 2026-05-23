import { readdirSync, statSync } from 'fs'
import { join } from 'path'

const MAX_CHUNK_KB = 500
const chunksDir = '.next/static/chunks'
let failed = false
let totalKB = 0

let files
try {
  files = readdirSync(chunksDir).filter(f => f.endsWith('.js'))
} catch (err) {
  console.error('Could not read chunks directory:', err.message)
  process.exit(1)
}

console.log(`\nClient bundle report (${files.length} JS chunks):`)
for (const file of files) {
  const sizeBytes = statSync(join(chunksDir, file)).size
  const sizeKB = Math.round(sizeBytes / 1024)
  totalKB += sizeKB
  const flag = sizeKB > MAX_CHUNK_KB ? '  OVER LIMIT' : ''
  console.log(`  ${sizeKB.toString().padStart(6)}KB  ${file}${flag}`)
  if (sizeKB > MAX_CHUNK_KB) failed = true
}

console.log(`\nTotal: ${totalKB}KB across ${files.length} chunks`)

if (failed) {
  console.error(`\nFAIL: one or more chunks exceed ${MAX_CHUNK_KB}KB uncompressed`)
  process.exit(1)
}

console.log('OK: all chunks within limits')
