#!/usr/bin/env node
/**
 * smoke-test.mjs — Smoke test de produção para o Cardápio.AI
 *
 * Uso:
 *   node scripts/smoke-test.mjs https://cardapio.ai
 *   node scripts/smoke-test.mjs http://localhost:3000   # local
 *
 * Verifica endpoints públicos e autenticados críticos sem criar dados reais.
 * Para o smoke test de fluxo completo (signup → QR → post), use os testes E2E.
 */

const BASE = process.argv[2]

if (!BASE) {
  console.error('Uso: node scripts/smoke-test.mjs <base-url>')
  console.error('Exemplo: node scripts/smoke-test.mjs https://cardapio.ai')
  process.exit(1)
}

const base = BASE.replace(/\/$/, '')

let passed = 0
let failed = 0
let warned = 0

const ok   = (msg) => { console.log(`  \x1b[32m✔\x1b[0m ${msg}`); passed++ }
const fail = (msg) => { console.error(`  \x1b[31m✘\x1b[0m ${msg}`); failed++ }
const warn = (msg) => { console.warn(`  \x1b[33m⚠\x1b[0m ${msg}`); warned++ }

async function get(path, opts = {}) {
  const url = `${base}${path}`
  const res = await fetch(url, { redirect: 'follow', ...opts }).catch((e) => {
    fail(`${path} — fetch error: ${e.message}`)
    return null
  })
  return res
}

async function check(label, path, { expectedStatus = 200, bodyCheck, opts = {} } = {}) {
  const res = await get(path, opts)
  if (!res) return

  if (res.status !== expectedStatus) {
    fail(`${label} — esperado ${expectedStatus}, recebeu ${res.status}`)
    return
  }

  if (bodyCheck) {
    const text = await res.text()
    const result = bodyCheck(text, res)
    if (result !== true) {
      fail(`${label} — body check falhou: ${result}`)
      return
    }
  }

  ok(label)
}

// ─── Testes ──────────────────────────────────────────────────────────────────

console.log(`\n\x1b[1mCardápio.AI — Smoke Test\x1b[0m`)
console.log(`Base URL: ${base}\n`)

// 1. Homepage / login redirect
console.log('\x1b[36m1. Rotas públicas\x1b[0m')

await check('GET / — retorna HTML', '/', {
  bodyCheck: (body) => body.includes('<html') ? true : 'sem tag <html>',
})

await check('GET /login — página de login', '/login', {
  bodyCheck: (body) => body.includes('<html') ? true : 'sem tag <html>',
})

// 2. Slug check API
console.log('\n\x1b[36m2. API slug check\x1b[0m')

await check('GET /api/slug/check?slug=test-smoke — retorna JSON', '/api/slug/check?slug=test-smoke', {
  bodyCheck: (body) => {
    try {
      const j = JSON.parse(body)
      return 'available' in j ? true : 'campo "available" ausente'
    } catch {
      return 'resposta não é JSON'
    }
  },
})

await check('GET /api/slug/check sem slug — retorna 400', '/api/slug/check', {
  expectedStatus: 400,
})

// 3. Auth guard em rotas protegidas
console.log('\n\x1b[36m3. Auth guard\x1b[0m')

await check('GET /dashboard — redireciona para /login sem auth', '/dashboard', {
  expectedStatus: 200, // após redirect chain termina na página de login
  bodyCheck: (body, res) => {
    const finalUrl = res.url
    return finalUrl.includes('/login') || finalUrl.includes('/onboarding')
      ? true
      : `redireccionou para ${finalUrl} (esperado /login ou /onboarding)`
  },
})

await check('GET /admin — retorna 403 ou redireciona sem auth', '/admin', {
  expectedStatus: 200, // redirect chain pode resolver em 200
  bodyCheck: (_body, res) => {
    const finalUrl = res.url
    // Admin sem auth deve terminar em /login
    return finalUrl.includes('/login')
      ? true
      : `redireccionou para ${finalUrl} (esperado /login)`
  },
})

// 4. Internal endpoints — rejeição sem autenticação
console.log('\n\x1b[36m4. Segurança de endpoints internos\x1b[0m')

await check('POST /api/internal/ai-worker sem Authorization — 401', '/api/internal/ai-worker', {
  expectedStatus: 401,
  opts: { method: 'POST' },
})

await check('POST /api/internal/revalidate sem header — 401', '/api/internal/revalidate', {
  expectedStatus: 401,
  opts: { method: 'POST', body: JSON.stringify({ tag: 'test' }), headers: { 'content-type': 'application/json' } },
})

// 5. Billing endpoint — sem auth
console.log('\n\x1b[36m5. Billing\x1b[0m')

await check('POST /api/billing/checkout sem auth — 401', '/api/billing/checkout', {
  expectedStatus: 401,
  opts: { method: 'POST', body: JSON.stringify({ plan: 'starter' }), headers: { 'content-type': 'application/json' } },
})

// 6. Cardápio público — slug inexistente retorna 404
console.log('\n\x1b[36m6. Cardápio público\x1b[0m')

await check('GET /r/slug-inexistente-smoke-test-xyz — 404', '/r/slug-inexistente-smoke-test-xyz', {
  expectedStatus: 404,
})

// 7. Hit counter (fire-and-forget) — retorna qualquer status não-5xx sem restaurante real
console.log('\n\x1b[36m7. Hit counter\x1b[0m')

const hitRes = await get('/api/r/slug-inexistente-xyz/hit', { method: 'POST' })
if (hitRes) {
  if (hitRes.status < 500) {
    ok(`POST /api/r/:slug/hit — status ${hitRes.status} (aceitável)`)
  } else {
    fail(`POST /api/r/:slug/hit — status ${hitRes.status} (erro de servidor)`)
  }
}

// 8. Webhook Stripe — retorna 400 sem assinatura (não 500)
console.log('\n\x1b[36m8. Webhook\x1b[0m')

await check('POST /api/billing/webhook sem Stripe-Signature — 400', '/api/billing/webhook', {
  expectedStatus: 400,
  opts: {
    method: 'POST',
    body: '{}',
    headers: { 'content-type': 'application/json' },
  },
})

// 9. robots.txt / sitemap (SEO básico)
console.log('\n\x1b[36m9. SEO\x1b[0m')

const robotsRes = await get('/robots.txt')
if (robotsRes) {
  if (robotsRes.status === 200) {
    ok('GET /robots.txt — 200')
  } else {
    warn(`GET /robots.txt — status ${robotsRes.status} (não crítico)`)
  }
}

// ─── Sumário ─────────────────────────────────────────────────────────────────
console.log('\n' + '─'.repeat(50))
console.log(`\x1b[32m✔ Passou: ${passed}\x1b[0m  \x1b[31m✘ Falhou: ${failed}\x1b[0m  \x1b[33m⚠ Alertas: ${warned}\x1b[0m`)
console.log()

if (failed > 0) {
  console.error('\x1b[31mSmoke test FALHOU — revise os itens acima antes de abrir para usuários.\x1b[0m\n')
  process.exit(1)
} else {
  console.log('\x1b[32mSmoke test passou! Endpoints críticos respondem corretamente.\x1b[0m')
  console.log('Próximo passo: realize o fluxo manual completo (signup → QR → post).\n')
}
