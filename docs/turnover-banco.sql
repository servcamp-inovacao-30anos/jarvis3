-- ============================================================================
-- RH — DEMISSÕES DO SAR2G (fonte do Turnover e de todos os números de desligamento)
-- Rodar UMA vez no Editor SQL do Supabase do Jarvis: SQL Editor → colar este arquivo → Run.
-- Pode rodar de novo sem estragar nada: só cria o que ainda não existe. Tudo ou nada: se algo
-- falhar, nada fica gravado.
--
-- Desde 27/11/2026 os números de desligamento do painel (card Turnover e card Desligamentos da
-- Visão Geral, RH › Desligamentos e Painel RH — Diretoria) vêm do "Relatório de Demissão" do SAR2G,
-- importado em RH › Desligamentos (api/_demissoes.js, /api/rh?modulo=demissoes). Os lançamentos à mão
-- de rh_desligamentos continuam guardados e a tela continua lançando, mas não entram mais nas contas.
--
-- Uma linha por contrato encerrado: empresa + RE + data de admissão. O RE é reaproveitado depois de
-- uma demissão, e a admissão separa um contrato do outro. Importar de novo o mesmo período atualiza a
-- linha (data de demissão corrigida, motivo ajustado) em vez de duplicar.
-- O CPF e a observação do desligamento, que vêm no relatório, NÃO são guardados.
-- Só a API do Jarvis (service role) lê e grava; quem entra pelo navegador com a chave anon não vê nada.
-- ============================================================================
begin;

create table if not exists public.rh_demissoes (
  id             bigint generated always as identity primary key,
  cod_empresa    integer not null default 0,   -- COD_EMPRESA (778 Facilities, 779 Terceirização)
  re             integer not null,             -- RE
  dt_admissao    date not null,                -- DTADMISSAO
  dt_demissao    date not null,                -- DTDEMISSAO: a data que conta no turnover
  nome           text not null,                -- NOMEFUNCIONARIO
  cargo          text,                         -- DESC_CARGO
  empresa        text,                         -- EMPRESA
  vinculo        text,                         -- VINCULO
  supervisor     text,                         -- AREASUPERVISAO (na data da demissão)
  motivo         text,                         -- DESC_MOTIVODEMISSAO
  causa          text,                         -- CAUSARESCISAO (quem tomou a iniciativa)
  tipo_mov       text,                         -- TPDESLIGA
  experiencia    boolean,                      -- EXPERIENCIA = SIM: saiu no contrato de experiência
  importado_em   timestamptz not null default now(),
  importado_por  text,
  constraint rh_demissoes_contrato unique (cod_empresa, re, dt_admissao),
  constraint rh_demissoes_datas check (dt_demissao >= dt_admissao)
);
create index if not exists rh_demissoes_dt_idx on public.rh_demissoes (dt_demissao);

alter table public.rh_demissoes enable row level security;
revoke all on public.rh_demissoes from anon, authenticated;
grant select, insert, update, delete on public.rh_demissoes to service_role;

commit;

-- a API passa a enxergar a tabela nova na hora, sem esperar o Supabase recarregar sozinho
notify pgrst, 'reload schema';

-- Conferência: deve mostrar 0 logo depois de criada (e o total de demissões depois de importar).
select count(*) as demissoes_guardadas from public.rh_demissoes;
