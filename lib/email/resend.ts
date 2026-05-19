import 'server-only'
import { Resend } from 'resend'
import { log } from '@/lib/log'

const FROM_EMAIL = 'no-reply@cardapio.ai'
const APP_URL = process.env.NEXT_PUBLIC_APP_BASE_URL ?? ''

// Lazy singleton — only instantiated in requests that send email
function getClient() {
  return new Resend(process.env.RESEND_API_KEY)
}

// ---------------------------------------------------------------------------
// Template definitions
// ---------------------------------------------------------------------------

type WelcomeVars = {
  restaurantName: string
  menuUrl: string
  qrUrl: string
}

type PaymentReceiptVars = {
  restaurantName: string
  invoiceNumber: string
  amountBrl: string
  plan: 'starter' | 'pro'
  date: string
}

type DowngradeNoticeVars = {
  restaurantName: string
}

type TemplateMap = {
  welcome: WelcomeVars
  payment_receipt: PaymentReceiptVars
  downgrade_notice: DowngradeNoticeVars
}

function renderTemplate<T extends keyof TemplateMap>(
  template: T,
  vars: TemplateMap[T],
): { subject: string; html: string } {
  switch (template) {
    case 'welcome': {
      const v = vars as WelcomeVars
      return {
        subject: `Bem-vindo ao Cardápio.AI, ${v.restaurantName}!`,
        html: `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><title>Bem-vindo</title></head>
<body style="font-family:sans-serif;color:#1a1a1a;max-width:600px;margin:0 auto;padding:24px">
  <div style="background:#f97316;padding:24px;border-radius:8px 8px 0 0;text-align:center">
    <h1 style="color:#fff;margin:0;font-size:24px">Cardápio.AI</h1>
  </div>
  <div style="border:1px solid #e5e7eb;border-top:none;padding:32px;border-radius:0 0 8px 8px">
    <h2 style="font-size:20px;margin-top:0">Seu cardápio digital está pronto 🎉</h2>
    <p>Olá! O cardápio do <strong>${v.restaurantName}</strong> já está no ar.</p>
    <p>Seu QR code foi gerado — imprima e coloque nas mesas. Os clientes escaneiam e veem o cardápio na hora, sem instalar nada.</p>
    <div style="text-align:center;margin:32px 0">
      <a href="${v.menuUrl}"
         style="background:#f97316;color:#fff;text-decoration:none;padding:14px 28px;border-radius:6px;font-weight:bold;display:inline-block">
        Ver meu cardápio
      </a>
    </div>
    <p style="font-size:14px;color:#6b7280">
      Baixe o QR code:
      <a href="${v.qrUrl}" style="color:#f97316">${v.qrUrl}</a>
    </p>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0">
    <p style="font-size:13px;color:#9ca3af;margin:0">
      Cardápio.AI — cardápio digital para restaurantes brasileiros
    </p>
  </div>
</body>
</html>`,
      }
    }

    case 'payment_receipt': {
      const v = vars as PaymentReceiptVars
      const planLabel = v.plan === 'pro' ? 'Pro' : 'Starter'
      return {
        subject: `Recibo de pagamento — Cardápio.AI`,
        html: `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><title>Recibo</title></head>
<body style="font-family:sans-serif;color:#1a1a1a;max-width:600px;margin:0 auto;padding:24px">
  <div style="background:#f97316;padding:24px;border-radius:8px 8px 0 0;text-align:center">
    <h1 style="color:#fff;margin:0;font-size:24px">Cardápio.AI</h1>
  </div>
  <div style="border:1px solid #e5e7eb;border-top:none;padding:32px;border-radius:0 0 8px 8px">
    <h2 style="font-size:20px;margin-top:0">Pagamento confirmado</h2>
    <p>Olá, <strong>${v.restaurantName}</strong>! Recebemos seu pagamento com sucesso.</p>
    <table style="width:100%;border-collapse:collapse;margin:24px 0">
      <tr style="background:#f9fafb">
        <td style="padding:12px;border:1px solid #e5e7eb;font-weight:bold">Fatura</td>
        <td style="padding:12px;border:1px solid #e5e7eb">${v.invoiceNumber}</td>
      </tr>
      <tr>
        <td style="padding:12px;border:1px solid #e5e7eb;font-weight:bold">Plano</td>
        <td style="padding:12px;border:1px solid #e5e7eb">Cardápio.AI ${planLabel}</td>
      </tr>
      <tr style="background:#f9fafb">
        <td style="padding:12px;border:1px solid #e5e7eb;font-weight:bold">Valor</td>
        <td style="padding:12px;border:1px solid #e5e7eb;font-size:18px;font-weight:bold;color:#f97316">${v.amountBrl}</td>
      </tr>
      <tr>
        <td style="padding:12px;border:1px solid #e5e7eb;font-weight:bold">Data</td>
        <td style="padding:12px;border:1px solid #e5e7eb">${v.date}</td>
      </tr>
    </table>
    <div style="text-align:center;margin:32px 0">
      <a href="${APP_URL}/dashboard"
         style="background:#f97316;color:#fff;text-decoration:none;padding:14px 28px;border-radius:6px;font-weight:bold;display:inline-block">
        Acessar painel
      </a>
    </div>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0">
    <p style="font-size:13px;color:#9ca3af;margin:0">
      Cardápio.AI — cardápio digital para restaurantes brasileiros
    </p>
  </div>
</body>
</html>`,
      }
    }

    case 'downgrade_notice': {
      const v = vars as DowngradeNoticeVars
      return {
        subject: `Sua assinatura foi encerrada — Cardápio.AI`,
        html: `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><title>Assinatura encerrada</title></head>
<body style="font-family:sans-serif;color:#1a1a1a;max-width:600px;margin:0 auto;padding:24px">
  <div style="background:#6b7280;padding:24px;border-radius:8px 8px 0 0;text-align:center">
    <h1 style="color:#fff;margin:0;font-size:24px">Cardápio.AI</h1>
  </div>
  <div style="border:1px solid #e5e7eb;border-top:none;padding:32px;border-radius:0 0 8px 8px">
    <h2 style="font-size:20px;margin-top:0">Assinatura encerrada</h2>
    <p>Olá, <strong>${v.restaurantName}</strong>.</p>
    <p>Sua assinatura do Cardápio.AI foi encerrada e sua conta foi migrada para o plano gratuito.</p>
    <p><strong>O que mudou:</strong></p>
    <ul>
      <li>Limite de pratos reduzido para o plano gratuito</li>
      <li>Modo sazonal desativado</li>
      <li>Limite mensal de gerações de IA reduzido</li>
    </ul>
    <p>Seus pratos e cardápio continuam ativos — nada foi apagado.</p>
    <div style="text-align:center;margin:32px 0">
      <a href="${APP_URL}/dashboard/billing"
         style="background:#f97316;color:#fff;text-decoration:none;padding:14px 28px;border-radius:6px;font-weight:bold;display:inline-block">
        Reativar assinatura
      </a>
    </div>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0">
    <p style="font-size:13px;color:#9ca3af;margin:0">
      Cardápio.AI — cardápio digital para restaurantes brasileiros
    </p>
  </div>
</body>
</html>`,
      }
    }

    default:
      throw new Error(`Unknown email template: ${template}`)
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function sendEmail<T extends keyof TemplateMap>({
  to,
  template,
  vars,
}: {
  to: string
  template: T
  vars: TemplateMap[T]
}): Promise<void> {
  const { subject, html } = renderTemplate(template, vars)
  try {
    const resend = getClient()
    const { error } = await resend.emails.send({ from: FROM_EMAIL, to, subject, html })
    if (error) {
      log.warn('resend send error', { template, error: error.message })
    }
  } catch (err) {
    log.warn('resend exception', { template, error: String(err) })
  }
}
