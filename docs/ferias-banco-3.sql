-- ============================================================================
-- PROGRAMAÇÃO DE FÉRIAS — parte 3: alinhar o Jarvis com o projeto antigo (02/12/2026)
-- (rodar depois do docs/ferias-banco.sql e do docs/ferias-banco-2.sql)
--
-- O zip de migração foi exportado em 24/11 e deixou de fora duas tabelas e três funções que o projeto antigo
-- passou a ter depois; a Joyce também seguiu trabalhando lá até 27/11. Comparado o catálogo inteiro do projeto
-- antigo com o do Jarvis (funções, visões, gatilhos, políticas, colunas, restrições): fora estas peças, as
-- regras são idênticas. Esta parte traz o que faltava:
--   * sar2g_ferias_trab  — a lista de quem tem férias trabalhadas lançadas no Sar2G (vem da planilha GERAL)
--   * sar2g_pendentes()  — a regra do aviso "Férias trabalhadas no Sar2G não lançadas na programação"
--   * demissoes_pendentes — com as colunas do projeto antigo (id, detectado_em, arquivo, confirmado_por/em)
--   * fe_substituir()    — carregador temporário, para a API trazer os dados atuais; apagado na parte 4
--   * cópias de segurança (fe_bkp_20261202_*) do que está hoje no Jarvis, antes de qualquer troca
-- confirmar_demissao() continua a da parte 2 (mesma regra do projeto antigo, mas grava o nome de quem está logado).
-- Tudo ou nada: se algo falhar, nada fica gravado.
-- ============================================================================
begin;

do $guarda$
declare n bigint;
begin
  if to_regclass('public.demissoes_pendentes') is null then
    raise exception 'Rode antes o docs/ferias-banco-2.sql (a parte 2).';
  end if;
  if to_regclass('public.sar2g_ferias_trab') is not null then
    raise exception 'A parte 3 já foi rodada (sar2g_ferias_trab existe). Nada foi alterado.';
  end if;
  execute 'select count(*) from public.demissoes_pendentes' into n;
  if n > 0 then
    raise exception 'A demissoes_pendentes do Jarvis já tem % linha(s): confira antes de trocá-la. Nada foi alterado.', n;
  end if;
end $guarda$;

-- 1) Cópias de segurança do estado de hoje no Jarvis (só as tabelas que a carga vai substituir)
create table public.fe_bkp_20261202_funcionarios as select * from public.funcionarios;
create table public.fe_bkp_20261202_periodos as select * from public.periodos;
create table public.fe_bkp_20261202_afastamentos as select * from public.afastamentos;
create table public.fe_bkp_20261202_historico as select * from public.historico;
create table public.fe_bkp_20261202_lixeira_29_09 as select * from public.lixeira_29_09;
create table public.fe_bkp_20261202_aso as select * from public.aso;
create table public.fe_bkp_20261202_fechamento_prazos as select * from public.fechamento_prazos;
create table public.fe_bkp_20261202_usuarios as select * from public.usuarios;
alter table public.fe_bkp_20261202_funcionarios enable row level security;
alter table public.fe_bkp_20261202_periodos enable row level security;
alter table public.fe_bkp_20261202_afastamentos enable row level security;
alter table public.fe_bkp_20261202_historico enable row level security;
alter table public.fe_bkp_20261202_lixeira_29_09 enable row level security;
alter table public.fe_bkp_20261202_aso enable row level security;
alter table public.fe_bkp_20261202_fechamento_prazos enable row level security;
alter table public.fe_bkp_20261202_usuarios enable row level security;
revoke all on public.fe_bkp_20261202_funcionarios, public.fe_bkp_20261202_periodos, public.fe_bkp_20261202_afastamentos,
  public.fe_bkp_20261202_historico, public.fe_bkp_20261202_lixeira_29_09, public.fe_bkp_20261202_aso,
  public.fe_bkp_20261202_fechamento_prazos, public.fe_bkp_20261202_usuarios from anon, authenticated;
grant select on public.fe_bkp_20261202_funcionarios, public.fe_bkp_20261202_periodos, public.fe_bkp_20261202_afastamentos,
  public.fe_bkp_20261202_historico, public.fe_bkp_20261202_lixeira_29_09, public.fe_bkp_20261202_aso,
  public.fe_bkp_20261202_fechamento_prazos, public.fe_bkp_20261202_usuarios to service_role;

-- 2) demissoes_pendentes com as colunas do projeto antigo (a da parte 2 está vazia e é refeita)
drop table public.demissoes_pendentes;
create table public.demissoes_pendentes (
  id bigint generated always as identity primary key,
  codigo integer not null,
  nome text not null,
  empresa text,
  detectado_em date not null default current_date,
  arquivo text not null default 'GERAL + SERV CAMP + FACILITES 25/11/2026',
  status text not null default 'pendente' check (status in ('pendente', 'confirmada')),
  confirmado_por text,
  confirmado_em timestamptz
);
alter table public.demissoes_pendentes enable row level security;
revoke all on public.demissoes_pendentes from anon, authenticated;
grant select on public.demissoes_pendentes to fe_app;
grant select, insert, update, delete on public.demissoes_pendentes to service_role;
-- vê a fila quem pode demitir (a mesma regra da tela e do demitir())
create policy "demissoes_pendentes_le" on public.demissoes_pendentes as permissive for select to fe_app
  using (public.eh_dono() or public.pode('acoes', 'deletar'));

-- 3) A lista das férias trabalhadas lançadas no Sar2G (carregada da planilha GERAL pelo DP)
create table public.sar2g_ferias_trab (
  codigo integer primary key,
  nome text not null,
  inicio date not null,
  fim date not null,
  arquivo text not null default 'GERAL.xlsx 25/11/2026',
  carregado_em timestamptz not null default now()
);
alter table public.sar2g_ferias_trab enable row level security;
revoke all on public.sar2g_ferias_trab from anon, authenticated;
grant select on public.sar2g_ferias_trab to fe_app;
grant select, insert, update, delete on public.sar2g_ferias_trab to service_role;
create policy "sar2g_ferias_trab_le" on public.sar2g_ferias_trab as permissive for select to fe_app using (true);

-- 4) A regra do aviso: quem tem férias trabalhadas no Sar2G e ainda não lançou na programação
--    (a saída marcada cai de 31 dias antes do início até o fim do período do Sar2G, e o modo não é "trabalhadas")
create function public.sar2g_pendentes()
returns table(codigo integer, nome text, inicio date, fim date, data_saida date, modo text, periodo_id bigint)
language sql stable security definer set search_path to 'public' as $sar$
  select s.codigo, s.nome, s.inicio, s.fim, p.data_saida, p.modo, p.id
    from public.sar2g_ferias_trab s
    join public.funcionarios f on f.codigo = s.codigo
    join public.periodos p on p.funcionario_id = f.id
   where p.data_saida between s.inicio - 31 and s.fim
     and coalesce(p.modo, '') <> 'trabalhadas'
$sar$;
revoke all on function public.sar2g_pendentes() from public, anon, authenticated;
grant execute on function public.sar2g_pendentes() to fe_app, service_role;

-- 5) Carregador temporário: troca o conteúdo de uma tabela pelo do projeto antigo.
--    Roda numa transação só (se falhar, a tabela não muda), sem refazer histórico nem travas.
create function public.fe_substituir(p_tabela text, p_linhas jsonb, p_limpar boolean default true) returns integer
language plpgsql security definer set search_path to 'public' as $subs$
declare n integer := 0; s text;
begin
  if p_tabela not in ('funcionarios', 'periodos', 'afastamentos', 'historico', 'lixeira_29_09', 'aso',
      'demissoes_pendentes', 'sar2g_ferias_trab', 'fechamento_prazos', 'meses_abertos', 'config', 'turnos',
      'feriados', 'fin_param', 'fora_da_programacao', 'demissao_avisada', 'programacao_historica',
      'emails_autorizados', 'ativos_import', 'ferias_import', 'folha_13_import', 'rel_dic', 'rel_import') then
    raise exception 'tabela fora da carga: %', p_tabela;
  end if;
  execute format('alter table public.%I disable trigger user', p_tabela);
  -- 'where true': o PostgREST do Supabase recusa delete sem where
  if p_limpar then execute format('delete from public.%I where true', p_tabela); end if;
  if jsonb_array_length(p_linhas) > 0 then
    execute format('insert into public.%I overriding system value select * from jsonb_populate_recordset(null::public.%I, $1)', p_tabela, p_tabela) using p_linhas;
    get diagnostics n = row_count;
  end if;
  execute format('alter table public.%I enable trigger user', p_tabela);
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = p_tabela and column_name = 'id') then
    s := pg_get_serial_sequence('public.' || p_tabela, 'id');
    if s is not null then
      execute format('select setval(%L, coalesce((select max(id) from public.%I), 1), (select count(*) > 0 from public.%I))', s, p_tabela, p_tabela);
    end if;
  end if;
  return n;
end $subs$;
revoke all on function public.fe_substituir(text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.fe_substituir(text, jsonb, boolean) to service_role;

commit;

notify pgrst, 'reload schema';
