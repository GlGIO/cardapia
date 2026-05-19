# Supabase Auth Email Templates

Templates de email com branding Cardapio.AI para os fluxos de autenticação.

## Arquivos

| Arquivo | Evento Supabase | Uso |
|---|---|---|
| `confirm-signup.html` | Confirm signup | Enviado após `signUp()` para confirmar o email |
| `magic-link.html` | Magic Link | Enviado após `signInWithOtp()` |
| `password-recovery.html` | Reset Password | Enviado após `resetPasswordForEmail()` |

## Variáveis de template válidas

| Variável | Descrição |
|---|---|
| `{{ .ConfirmationURL }}` | URL completa com token (use em todos os templates) |
| `{{ .Token }}` | Token de 6 dígitos (alternativo ao link, para flows OTP) |
| `{{ .Email }}` | Email do usuário |
| `{{ .SiteURL }}` | URL base do projeto Supabase |

> **Atenção:** `{{ .CurrentYear }}` **não é** uma variável válida do Supabase. Use ano fixo ou omita no footer.

## Configurar no Supabase Dashboard

1. Acesse **Authentication → Email Templates** no Supabase Dashboard.
2. Para cada template, cole o HTML correspondente.
3. Ou configure via `supabase/config.toml` para environments locais.

## Configurar SMTP (Resend)

No Supabase Dashboard → **Authentication → SMTP Settings**:

| Campo | Valor |
|---|---|
| Host | `smtp.resend.com` |
| Port | `465` |
| User | `resend` |
| Password | `[RESEND_API_KEY]` |
| Sender name | `Cardapio.AI` |
| Sender email | `noreply@cardapio.ai` (ou domínio verificado no Resend) |

> Verifique o domínio no Resend (DKIM/SPF) antes de ativar. Ver `docs/operations.md`.

## URL de callback

O `emailRedirectTo` aponta para `/callback` (não `/auth/callback`).
O grupo de rotas `(auth)` é invisível na URL — `app/(auth)/callback/route.ts` serve em `/callback`.
