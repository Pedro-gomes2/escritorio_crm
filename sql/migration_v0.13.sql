-- ============================================================
-- Migration v0.13: snippets de mensagem rápida
-- ============================================================

create table if not exists chat_snippets (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  texto text not null,
  atalho text,
  cor text default '#c9a961',
  posicao int not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_snippets_posicao on chat_snippets(posicao) where ativo = true;

drop trigger if exists trg_snippets_updated on chat_snippets;
create trigger trg_snippets_updated before update on chat_snippets
  for each row execute function set_updated_at();

alter table chat_snippets enable row level security;
drop policy if exists "auth_all" on chat_snippets;
create policy "auth_all" on chat_snippets for all to authenticated using (true) with check (true);

-- Seeds com 6 snippets prontos pra usar
insert into chat_snippets (titulo, texto, atalho, posicao, cor) values
  ('👋 Boas-vindas', 'Olá! Recebemos sua mensagem. Em que posso ajudar?', '/oi', 0, '#3b82f6'),
  ('⏰ Aguarde', 'Em breve um advogado entrará em contato. Obrigado!', '/aguarde', 1, '#c9a961'),
  ('📞 Vou ligar', 'Vou te ligar em alguns minutos, tudo bem?', '/ligar', 2, '#00d97e'),
  ('📋 Documentos', 'Por favor, nos envie:\n📎 RG\n📎 CPF\n📎 Comprovante de endereço', '/docs', 3, '#ff8a00'),
  ('💼 Reunião', 'Posso agendar uma consulta. Qual horário fica melhor pra você?', '/reuniao', 4, '#7c2d12'),
  ('🤝 Obrigado', 'Obrigado pelo contato! Caso precise, é só nos chamar.', '/obrigado', 5, '#14532d')
on conflict do nothing;
