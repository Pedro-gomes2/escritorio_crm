# CRM Jurídico — Kelly Viana

Sistema de gestão jurídica + CRM para escritório de advocacia.

## Setup

1. Criar projeto no Supabase (https://supabase.com).
2. Copiar `sql/schema.sql` no SQL editor do Supabase e rodar.
3. Em Authentication → Users, criar o usuário do advogado.
4. Editar `supabase-config.js` com a URL e a anon key do projeto.
5. Servir os arquivos: `npm run serve` (ou qualquer servidor estático).
6. Abrir `http://localhost:5173/login.html`.

## Estrutura

Ver [docs/superpowers/specs/2026-05-21-crm-juridico-design.md](docs/superpowers/specs/2026-05-21-crm-juridico-design.md).

## Testes (utilitários puros)

```
npm test
```
