-- ============================================================
-- Migration v0.6: Modelos de petição/contrato auto-preenchidos
-- ============================================================

create table if not exists modelos_peticao (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  descricao text,
  categoria text,
  conteudo_html text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists trg_modelos_updated on modelos_peticao;
create trigger trg_modelos_updated before update on modelos_peticao
  for each row execute function set_updated_at();

alter table modelos_peticao enable row level security;
drop policy if exists "auth_all" on modelos_peticao;
create policy "auth_all" on modelos_peticao for all to authenticated using (true) with check (true);

-- Seeds: 3 modelos básicos pra começar
insert into modelos_peticao (nome, descricao, categoria, conteudo_html) values
('Procuração Ad Judicia', 'Procuração padrão para outorga de poderes ao advogado', 'Procuração',
'<h1 style="text-align:center;">PROCURAÇÃO AD JUDICIA</h1>
<p><strong>OUTORGANTE:</strong> {{cliente_nome}}, inscrito(a) no CPF/CNPJ sob nº {{cliente_cpf_cnpj}}, residente e domiciliado(a) em {{cliente_endereco}}.</p>
<p><strong>OUTORGADO:</strong> {{escritorio_nome}}, com sede em {{escritorio_endereco}}, inscrito no CNPJ sob nº {{escritorio_cnpj}}.</p>
<p>Pelo presente instrumento de procuração particular, o OUTORGANTE nomeia e constitui seu bastante procurador o OUTORGADO, para o fim especial de representá-lo em juízo, ad judicia et extra, em qualquer foro ou instância, podendo propor contra quem de direito as ações cabíveis, defendê-lo nas contrárias, seguindo umas e outras até final decisão, usando dos recursos legais e acompanhando-os, conferindo-lhe ainda poderes especiais para confessar, reconhecer a procedência do pedido, transigir, desistir, renunciar ao direito sobre que se funda a ação, receber, dar quitação, firmar compromissos e assinar declarações de hipossuficiência.</p>
<p style="margin-top:40px;">{{data_extenso}}</p>
<p style="margin-top:60px;text-align:center;">_______________________________________<br><strong>{{cliente_nome}}</strong></p>'),

('Contrato de Honorários Advocatícios', 'Contrato simples de honorários', 'Contrato',
'<h1 style="text-align:center;">CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS</h1>
<p><strong>CONTRATANTE:</strong> {{cliente_nome}}, CPF/CNPJ {{cliente_cpf_cnpj}}, residente em {{cliente_endereco}}.</p>
<p><strong>CONTRATADO:</strong> {{escritorio_nome}}, CNPJ {{escritorio_cnpj}}.</p>
<h3>Cláusula 1ª - Do Objeto</h3>
<p>O CONTRATADO se compromete a prestar serviços advocatícios ao CONTRATANTE no processo nº {{processo_numero}}, em trâmite na {{processo_vara}}, comarca de {{processo_comarca}}, na área {{processo_area}}.</p>
<h3>Cláusula 2ª - Dos Honorários</h3>
<p>O valor dos honorários é de R$ _________, pagos da seguinte forma: _________.</p>
<h3>Cláusula 3ª - Foro</h3>
<p>Fica eleito o foro da comarca de {{processo_comarca}} para dirimir quaisquer questões oriundas deste contrato.</p>
<p style="margin-top:40px;">{{data_extenso}}</p>
<p style="margin-top:60px;display:flex;justify-content:space-around;">
  <span>_______________________<br>CONTRATANTE</span>
  <span>_______________________<br>CONTRATADO</span>
</p>'),

('Petição Inicial - Modelo Básico', 'Esqueleto genérico de petição inicial', 'Petição',
'<p style="text-align:center;"><strong>EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DE DIREITO DA {{processo_vara}} DA COMARCA DE {{processo_comarca}}</strong></p>
<br><br>
<p style="text-align:justify;"><strong>{{cliente_nome}}</strong>, {nacionalidade}, {estado civil}, {profissão}, inscrito(a) no CPF sob nº {{cliente_cpf_cnpj}}, residente e domiciliado(a) em {{cliente_endereco}}, por seu procurador infra-assinado (procuração anexa), vem, respeitosamente, à presença de Vossa Excelência propor a presente</p>
<p style="text-align:center;"><strong>AÇÃO _____________________</strong></p>
<p>em face de _____________________, pelos fatos e fundamentos a seguir expostos:</p>
<h3>I - DOS FATOS</h3>
<p>_____________________</p>
<h3>II - DO DIREITO</h3>
<p>_____________________</p>
<h3>III - DOS PEDIDOS</h3>
<p>Ante o exposto, requer-se: _____________________</p>
<p>Dá-se à causa o valor de R$ _________.</p>
<p>Nestes termos, pede deferimento.</p>
<p style="margin-top:30px;">{{data_extenso}}</p>
<p style="margin-top:50px;text-align:center;">_______________________________________<br><strong>{{advogado_nome}}</strong><br>OAB/UF _________</p>')
on conflict do nothing;
