-- Guia Ronda (api/_ronda.js): os dois relatórios do sistema de rondas, um de cada tipo.
-- Cada importação substitui o relatório do mesmo tipo. Rodar uma vez no SQL Editor do Supabase.
begin;

create table if not exists public.ronda_relatorios (
  tipo          text primary key check (tipo in ('cadastradas', 'analiticas')),
  dados         jsonb not null,
  linhas        int not null default 0,
  de            date,
  ate           date,
  arquivo       text,
  importado_em  timestamptz not null default now(),
  importado_por text
);

alter table public.ronda_relatorios enable row level security;
revoke all on public.ronda_relatorios from anon, authenticated;
grant select, insert, update, delete on public.ronda_relatorios to service_role;

commit;

notify pgrst, 'reload schema';

select count(*) as relatorios from public.ronda_relatorios;
