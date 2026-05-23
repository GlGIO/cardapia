#!/usr/bin/env bash
# setup-prod.sh — Guia interativo de deploy inicial do Cardápio.AI
# Uso: bash scripts/setup-prod.sh
set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'

ok()   { echo -e "${GREEN}✔${NC} $*"; }
info() { echo -e "${CYAN}ℹ${NC} $*"; }
warn() { echo -e "${YELLOW}⚠${NC} $*"; }
step() { echo -e "\n${BOLD}${CYAN}══ $* ══${NC}"; }
ask()  { echo -e "${YELLOW}→${NC} $*"; read -r REPLY; echo "$REPLY"; }

echo -e "\n${BOLD}Cardápio.AI — Deploy Inicial (S30)${NC}"
echo "Este script orienta cada etapa. Confirme cada passo antes de continuar."
echo "Pré-requisitos: Supabase CLI, Vercel CLI (npx vercel), curl, openssl instalados."

# ─── 1. Verificar ferramentas ────────────────────────────────────────────────
step "1. Verificando ferramentas"

check_tool() {
  if command -v "$1" &>/dev/null; then
    ok "$1 disponível: $(command -v "$1")"
  else
    warn "$1 não encontrado — instale antes de prosseguir"
  fi
}

check_tool supabase
check_tool curl
check_tool openssl

if npx --yes vercel --version &>/dev/null 2>&1; then
  ok "vercel CLI disponível via npx"
else
  warn "vercel CLI não disponível via npx"
fi

# ─── 2. Gerar secrets ────────────────────────────────────────────────────────
step "2. Gerando secrets"

CRON_SECRET=$(openssl rand -hex 32)
INTERNAL_REVALIDATE_SECRET=$(openssl rand -hex 32)

echo ""
echo -e "${BOLD}Salve estes valores em um gerenciador de senhas AGORA:${NC}"
echo ""
echo -e "  ${YELLOW}CRON_SECRET${NC}                = $CRON_SECRET"
echo -e "  ${YELLOW}INTERNAL_REVALIDATE_SECRET${NC} = $INTERNAL_REVALIDATE_SECRET"
echo ""
warn "Estes valores não serão exibidos novamente por este script."
ask "Você salvou os secrets? (s/n)"

# ─── 3. Supabase ─────────────────────────────────────────────────────────────
step "3. Configuração Supabase"

echo ""
info "Acesse: https://supabase.com/dashboard → New Project"
echo ""
echo "Configurações recomendadas:"
echo "  • Name: cardapio-ai-prod"
echo "  • Region: South America (São Paulo) — sa-east-1"
echo "  • Database password: gere uma senha forte e salve"
echo "  • Plan: Pro (para remover pausa automática)"
echo ""
ask "Project Ref (ex: abcdefghijklmno — encontre em Project Settings → General):"
SUPABASE_PROJECT_REF="$REPLY"

ask "SUPABASE_URL (ex: https://abcdefghijklmno.supabase.co):"
SUPABASE_URL="$REPLY"

ask "SUPABASE_ANON_KEY (Project Settings → API → anon public):"
SUPABASE_ANON_KEY="$REPLY"

ask "SUPABASE_SERVICE_ROLE_KEY (Project Settings → API → service_role — nunca exponha):"
SUPABASE_SERVICE_ROLE_KEY="$REPLY"

echo ""
info "Aplicando migrations no projeto Supabase..."
echo ""
echo "  supabase link --project-ref $SUPABASE_PROJECT_REF"
echo "  supabase db push"
echo ""
ask "Execute os comandos acima e confirme quando concluído. (s/n)"

ok "Migrations aplicadas. Buckets criados automaticamente pela migration."

# ─── 4. Supabase Auth — SMTP Resend ──────────────────────────────────────────
step "4. Configurar SMTP Resend no Supabase Auth"

echo ""
info "No Supabase dashboard → Authentication → Email → SMTP Settings:"
echo ""
echo "  • Enable Custom SMTP: ON"
echo "  • Host:               smtp.resend.com"
echo "  • Port:               465"
echo "  • User:               resend"
echo "  • Password:           (sua RESEND_API_KEY)"
echo "  • Sender name:        Cardápio.AI"
echo "  • Sender email:       noreply@cardapio.ai  (domínio verificado no Resend)"
echo ""
info "No Supabase → Authentication → URL Configuration:"
echo "  • Site URL: https://cardapio.ai"
echo "  • Redirect URLs: https://cardapio.ai/auth/callback"
echo ""
info "Copie os templates de e-mail de supabase/auth-templates/ para"
echo "  Authentication → Email Templates no dashboard."
echo ""
ask "SMTP configurado e templates copiados? (s/n)"
ok "Supabase Auth configurado."

# ─── 5. Stripe ───────────────────────────────────────────────────────────────
step "5. Configuração Stripe"

echo ""
info "No dashboard.stripe.com (modo Live — real BRL):"
echo ""
echo "  a) Crie os produtos/planos:"
echo "     • Starter: R\$XX/mês — anote o Price ID (price_...)"
echo "     • Pro:     R\$XX/mês — anote o Price ID (price_...)"
echo ""
echo "  b) Crie o webhook:"
echo "     • URL: https://cardapio.ai/api/billing/webhook  (rota em app/api/billing/webhook/route.ts)"
echo "     • Eventos:"
echo "       - checkout.session.completed"
echo "       - customer.subscription.created"
echo "       - customer.subscription.updated"
echo "       - customer.subscription.deleted"
echo "       - invoice.paid"
echo "       - invoice.payment_failed"
echo "     • Anote o Signing secret (whsec_...)"
echo ""
ask "STRIPE_SECRET_KEY (sk_live_...):"
STRIPE_SECRET_KEY="$REPLY"

ask "STRIPE_WEBHOOK_SECRET (whsec_...):"
STRIPE_WEBHOOK_SECRET="$REPLY"

ask "BILLING_STRIPE_PRICE_STARTER (price_...):"
BILLING_STRIPE_PRICE_STARTER="$REPLY"

ask "BILLING_STRIPE_PRICE_PRO (price_...):"
BILLING_STRIPE_PRICE_PRO="$REPLY"

ask "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (pk_live_...):"
STRIPE_PUBLISHABLE_KEY="$REPLY"

ok "Stripe configurado."

# ─── 6. OpenAI / Resend / Sentry ─────────────────────────────────────────────
step "6. Outras chaves de API"

ask "OPENAI_API_KEY (sk-proj-...):"
OPENAI_API_KEY="$REPLY"

ask "RESEND_API_KEY (re_...):"
RESEND_API_KEY="$REPLY"

ask "SENTRY_DSN — server (https://...@sentry.io/...):"
SENTRY_DSN="$REPLY"

ask "NEXT_PUBLIC_SENTRY_DSN — client (mesmo ou DSN separado):"
NEXT_PUBLIC_SENTRY_DSN="$REPLY"

ask "SENTRY_AUTH_TOKEN (sntrys_...):"
SENTRY_AUTH_TOKEN="$REPLY"

ask "SENTRY_ORG (slug da organização no Sentry):"
SENTRY_ORG="$REPLY"

ask "SENTRY_PROJECT (ex: cardapio-ai):"
SENTRY_PROJECT="$REPLY"

ask "ADMIN_EMAILS (separados por vírgula, ex: admin@cardapio.ai):"
ADMIN_EMAILS="$REPLY"

ok "Chaves coletadas."

# ─── 7. Vercel ───────────────────────────────────────────────────────────────
step "7. Configuração Vercel"

echo ""
info "Fazendo login no Vercel..."
npx vercel login

echo ""
info "Vinculando projeto (responda às perguntas do wizard)..."
npx vercel link

echo ""
info "Configurando variáveis de ambiente em produção..."
echo ""

set_env() {
  local key="$1"
  local val="$2"
  local env="${3:-production}"
  echo -n "  Configurando $key ... "
  echo "$val" | npx vercel env add "$key" "$env" --force 2>/dev/null && echo -e "${GREEN}ok${NC}" || echo -e "${RED}falhou${NC}"
}

# Públicas (production + preview)
echo "$SUPABASE_URL"           | npx vercel env add NEXT_PUBLIC_SUPABASE_URL        production --force 2>/dev/null; ok "NEXT_PUBLIC_SUPABASE_URL"
echo "$SUPABASE_ANON_KEY"      | npx vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY   production --force 2>/dev/null; ok "NEXT_PUBLIC_SUPABASE_ANON_KEY"
echo "https://cardapio.ai"     | npx vercel env add NEXT_PUBLIC_APP_BASE_URL        production --force 2>/dev/null; ok "NEXT_PUBLIC_APP_BASE_URL"
echo "$STRIPE_PUBLISHABLE_KEY" | npx vercel env add NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY production --force 2>/dev/null; ok "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"
echo "$NEXT_PUBLIC_SENTRY_DSN" | npx vercel env add NEXT_PUBLIC_SENTRY_DSN         production --force 2>/dev/null; ok "NEXT_PUBLIC_SENTRY_DSN"

# Privadas
echo "$SUPABASE_SERVICE_ROLE_KEY"      | npx vercel env add SUPABASE_SERVICE_ROLE_KEY         production --force 2>/dev/null; ok "SUPABASE_SERVICE_ROLE_KEY"
echo "$OPENAI_API_KEY"                 | npx vercel env add OPENAI_API_KEY                     production --force 2>/dev/null; ok "OPENAI_API_KEY"
echo "$STRIPE_SECRET_KEY"             | npx vercel env add STRIPE_SECRET_KEY                  production --force 2>/dev/null; ok "STRIPE_SECRET_KEY"
echo "$STRIPE_WEBHOOK_SECRET"         | npx vercel env add STRIPE_WEBHOOK_SECRET              production --force 2>/dev/null; ok "STRIPE_WEBHOOK_SECRET"
echo "$BILLING_STRIPE_PRICE_STARTER"  | npx vercel env add BILLING_STRIPE_PRICE_STARTER       production --force 2>/dev/null; ok "BILLING_STRIPE_PRICE_STARTER"
echo "$BILLING_STRIPE_PRICE_PRO"      | npx vercel env add BILLING_STRIPE_PRICE_PRO           production --force 2>/dev/null; ok "BILLING_STRIPE_PRICE_PRO"
echo "$RESEND_API_KEY"                | npx vercel env add RESEND_API_KEY                     production --force 2>/dev/null; ok "RESEND_API_KEY"
echo "$SENTRY_DSN"                    | npx vercel env add SENTRY_DSN                         production --force 2>/dev/null; ok "SENTRY_DSN"
echo "$SENTRY_AUTH_TOKEN"             | npx vercel env add SENTRY_AUTH_TOKEN                  production --force 2>/dev/null; ok "SENTRY_AUTH_TOKEN"
echo "$SENTRY_ORG"                    | npx vercel env add SENTRY_ORG                         production --force 2>/dev/null; ok "SENTRY_ORG"
echo "$SENTRY_PROJECT"                | npx vercel env add SENTRY_PROJECT                     production --force 2>/dev/null; ok "SENTRY_PROJECT"
echo "$CRON_SECRET"                   | npx vercel env add CRON_SECRET                        production --force 2>/dev/null; ok "CRON_SECRET"
echo "$INTERNAL_REVALIDATE_SECRET"    | npx vercel env add INTERNAL_REVALIDATE_SECRET         production --force 2>/dev/null; ok "INTERNAL_REVALIDATE_SECRET"
echo "$ADMIN_EMAILS"                  | npx vercel env add ADMIN_EMAILS                       production --force 2>/dev/null; ok "ADMIN_EMAILS"
echo "https://cardapio.ai"            | npx vercel env add APP_BASE_URL                       production --force 2>/dev/null; ok "APP_BASE_URL"

# GitHub Actions secrets
echo ""
info "Configure também estes GitHub Secrets (Settings → Secrets → Actions):"
echo "  SUPABASE_ACCESS_TOKEN    — supabase.com/dashboard/account/tokens"
echo "  SUPABASE_PROJECT_REF     — $SUPABASE_PROJECT_REF"
echo "  NEXT_PUBLIC_SUPABASE_URL — $SUPABASE_URL"
echo "  + todos os demais listados em deploy.yml"
echo ""
ask "GitHub Secrets configurados? (s/n)"

# ─── 8. Domínio ──────────────────────────────────────────────────────────────
step "8. Configurar domínio cardapio.ai no Vercel"

echo ""
info "No Vercel → Project → Settings → Domains:"
echo "  1. Adicione: cardapio.ai"
echo "  2. Adicione: www.cardapio.ai (redirect para cardapio.ai)"
echo "  3. Configure os registros DNS conforme indicado pelo Vercel:"
echo "     • Tipo A ou CNAME apontando para os IPs/endereços do Vercel"
echo "     • Propague DNS pode levar até 48h (geralmente minutos)"
echo ""
ask "Domínio adicionado no Vercel e DNS configurado? (s/n)"
ok "Domínio configurado. Aguarde a propagação DNS."

# ─── 9. Primeiro deploy ───────────────────────────────────────────────────────
step "9. Primeiro deploy"

echo ""
info "Fazendo deploy de produção..."
npx vercel --prod

echo ""
ok "Deploy enviado. Aguarde a conclusão no painel Vercel."

# ─── 10. Verificar cron job ──────────────────────────────────────────────────
step "10. Verificar cron job"

echo ""
info "Verifique em: Vercel → Project → Settings → Cron Jobs"
echo "  Deve aparecer:"
echo "  • Path: /api/internal/ai-worker"
echo "  • Schedule: * * * * * (a cada 1 min)"
echo ""
info "Para testar manualmente após o deploy:"
echo "  curl -X POST https://cardapio.ai/api/internal/ai-worker \\"
echo "    -H \"Authorization: Bearer \$CRON_SECRET\""
echo ""
ask "Cron job visível no Vercel? (s/n)"
ok "Cron job ativo."

# ─── 11. Smoke test ──────────────────────────────────────────────────────────
step "11. Smoke test em produção"

echo ""
info "Execute o smoke test completo:"
echo "  node scripts/smoke-test.mjs https://cardapio.ai"
echo ""
ask "Executar smoke test agora? (s/n)"
if [[ "$REPLY" =~ ^[Ss]$ ]]; then
  if [[ -f "scripts/smoke-test.mjs" ]]; then
    node scripts/smoke-test.mjs "https://cardapio.ai"
  else
    warn "smoke-test.mjs não encontrado"
  fi
fi

# ─── Resumo ───────────────────────────────────────────────────────────────────
step "Resumo"

echo ""
echo "Deploy inicial concluído. Próximos passos:"
echo ""
echo "  1. Faça signup em https://cardapio.ai e percorra o fluxo completo"
echo "     (onboarding → prato → QR → cardápio público → post Instagram)"
echo "  2. Teste o checkout Stripe (modo sandbox se ainda não live)"
echo "  3. Verifique logs no Sentry e Vercel"
echo "  4. Confirme que e-mails chegam (boas-vindas, recibo)"
echo ""
echo "  • Dashboard Supabase: https://supabase.com/dashboard/project/$SUPABASE_PROJECT_REF"
echo "  • Vercel logs:        https://vercel.com (selecione o projeto → Functions)"
echo "  • Sentry:             https://sentry.io"
echo ""
ok "Setup finalizado!"
