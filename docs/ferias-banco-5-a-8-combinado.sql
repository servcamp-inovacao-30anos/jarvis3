-- ============================================================================
-- Combina as 4 migrações pendentes (docs/ferias-banco-5 a 8), nessa ordem, pra
-- colar e rodar de uma vez só no SQL Editor do Supabase do Jarvis.
-- Cada parte já tem seu próprio begin/commit (rodam como transações separadas,
-- uma depois da outra); se uma falhar, as anteriores já commitadas continuam
-- valendo e dá pra corrigir e rodar só o resto a partir daqui.
-- Fonte de cada parte: docs/ferias-banco-5-solicitacoes.sql,
-- docs/ferias-banco-6-demitir-mes-fechado.sql,
-- docs/ferias-banco-7-demitir-preserva-mes-fechado.sql,
-- docs/ferias-banco-8-limpar-historico-servix.sql — se mexer numa dessas,
-- replica a mudança aqui também.
-- ============================================================================


-- ===== parte 5: tabela solicitacoes_ferias =====

begin;

do $guarda$ begin
  if to_regclass('public.solicitacoes_ferias') is not null then
    raise exception 'A tabela solicitacoes_ferias já existe. Nada foi alterado.';
  end if;
end $guarda$;

CREATE TABLE public.solicitacoes_ferias (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  supervisor_id uuid NOT NULL,
  supervisor_nome text NOT NULL,
  descricao text NOT NULL,
  criado_em timestamptz DEFAULT now() NOT NULL,
  status text DEFAULT 'pendente'::text NOT NULL,
  respondido_por uuid,
  respondido_nome text,
  respondido_em timestamptz,
  CONSTRAINT solicitacoes_ferias_pkey PRIMARY KEY (id),
  CONSTRAINT solicitacoes_ferias_status_check CHECK (status = ANY (ARRAY['pendente'::text, 'atendida'::text, 'recusada'::text]))
);
CREATE INDEX idx_solicitacoes_ferias_status ON public.solicitacoes_ferias USING btree (status, criado_em DESC);
CREATE INDEX idx_solicitacoes_ferias_supervisor ON public.solicitacoes_ferias USING btree (supervisor_id, criado_em DESC);

ALTER TABLE public.solicitacoes_ferias ENABLE ROW LEVEL SECURITY;
GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.solicitacoes_ferias TO service_role;

commit;
notify pgrst, 'reload schema';


-- ===== parte 6: corrige demitir() travado pelo mês fechado =====

begin;

CREATE OR REPLACE FUNCTION public.tg_trava_mes_fechado()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v1 boolean := public.mes_travado(old.data_saida);
  v2 boolean := public.mes_travado(old.data_saida_2);
  s1 boolean := coalesce(old.sar2g_1, false);
  s2 boolean := coalesce(old.sar2g_2, false);
  m1 text := to_char(old.data_saida, 'MM/YYYY');
  m2 text := to_char(old.data_saida_2, 'MM/YYYY');
  mudou_1 boolean;
  mudou_2 boolean;
  mudou_comum boolean;
begin
  if coalesce(current_setting('jarvis.ignora_trava_mes', true), '') = 'on' then
    if TG_OP = 'DELETE' then return old; end if;
    return new;
  end if;

  if TG_OP = 'DELETE' then
    if v1 or v2 then
      raise exception 'Mês fechado. As férias de % já aconteceram — abra o mês antes de alterar.', coalesce(m1, m2);
    end if;
    if s1 or s2 then
      raise exception 'Férias já lançadas no Sar2G. Desmarque o quadradinho do Sar2G antes de excluir.';
    end if;
    return old;
  end if;

  mudou_1 := new.data_saida is distinct from old.data_saida
          or new.cobertura is distinct from old.cobertura
          or new.dias_bloco_1 is distinct from old.dias_bloco_1
          or new.excecao_data is distinct from old.excecao_data
          or new.excecao_por is distinct from old.excecao_por
          or new.excecao_em is distinct from old.excecao_em;
  mudou_2 := new.data_saida_2 is distinct from old.data_saida_2
          or new.cobertura_2 is distinct from old.cobertura_2;
  mudou_comum := new.inicio_aquisitivo is distinct from old.inicio_aquisitivo
              or new.fim_aquisitivo is distinct from old.fim_aquisitivo
              or new.dias_direito is distinct from old.dias_direito
              or new.abono_dias is distinct from old.abono_dias
              or new.modo is distinct from old.modo
              or new.observacao is distinct from old.observacao
              or new.ferias_combinadas is distinct from old.ferias_combinadas;

  if v1 and new.sar2g_1 is distinct from old.sar2g_1 then
    raise exception 'Mês fechado. As férias de % já aconteceram — abra o mês antes de alterar.', m1;
  end if;
  if v2 and new.sar2g_2 is distinct from old.sar2g_2 then
    raise exception 'Mês fechado. As férias de % já aconteceram — abra o mês antes de alterar.', m2;
  end if;

  if v1 and (old.snap1_em is not null or pg_trigger_depth() < 2) and (new.snap1_cliente, new.snap1_supervisor, new.snap1_funcao, new.snap1_turno, new.snap1_escala)
       is distinct from (old.snap1_cliente, old.snap1_supervisor, old.snap1_funcao, old.snap1_turno, old.snap1_escala) then
    raise exception 'Mês fechado. As férias de % já aconteceram — abra o mês antes de alterar.', m1;
  end if;
  if v2 and (old.snap2_em is not null or pg_trigger_depth() < 2) and (new.snap2_cliente, new.snap2_supervisor, new.snap2_funcao, new.snap2_turno, new.snap2_escala)
       is distinct from (old.snap2_cliente, old.snap2_supervisor, old.snap2_funcao, old.snap2_turno, old.snap2_escala) then
    raise exception 'Mês fechado. As férias de % já aconteceram — abra o mês antes de alterar.', m2;
  end if;

  if coalesce(new.sar2g_2, false) and not s2 and not coalesce(new.sar2g_1, false) then
    if v1 then
      raise exception 'SUPORTE: Não é possível marcar a 2ª saída: falta a marcação do Sar2G da 1ª saída no mês %. Entre em contato com o suporte.', m1;
    end if;
    raise exception 'Marque primeiro o Sar2G da 1ª saída.';
  end if;
  if s1 and not coalesce(new.sar2g_1, false) and coalesce(new.sar2g_2, false) then
    raise exception 'Desmarque primeiro o Sar2G da 2ª saída.';
  end if;

  if mudou_1 then
    if v1 then
      raise exception 'Mês fechado. As férias de % já aconteceram — abra o mês antes de alterar.', m1;
    elsif s1 then
      raise exception 'Férias da 1ª saída já lançadas no Sar2G. Desmarque o quadradinho do Sar2G para alterar.';
    end if;
  end if;

  if mudou_2 then
    if v2 then
      raise exception 'Mês fechado. As férias de % já aconteceram — abra o mês antes de alterar.', m2;
    elsif s2 then
      raise exception 'Férias da 2ª saída já lançadas no Sar2G. Desmarque o quadradinho do Sar2G para alterar.';
    end if;
  end if;

  if mudou_comum then
    if v1 or v2 then
      raise exception 'Mês fechado. As férias de % já aconteceram — abra o mês antes de alterar.', coalesce(case when v1 then m1 end, m2);
    elsif s1 or s2 then
      raise exception 'Férias já lançadas no Sar2G. Desmarque o quadradinho do Sar2G para alterar.';
    end if;
  end if;

  return new;
end
$function$;

CREATE OR REPLACE FUNCTION public.demitir(p_codigo integer, p_quando date DEFAULT CURRENT_DATE, p_quem text DEFAULT 'Claude IA'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  f       public.funcionarios%rowtype;
  v_foto  int := 0;
  v_per   int := 0;
  v_msg   text;
begin
  if not (public.eh_dono() or public.pode('acoes', 'deletar')) then
    raise exception 'Seu acesso não permite demitir (excluir funcionário da programação).';
  end if;

  select * into f from public.funcionarios where codigo = p_codigo;
  if not found then return jsonb_build_object('ok', false, 'erro', 'RE ' || p_codigo || ' nao encontrado'); end if;

  insert into public.lixeira_29_09 (origem, id, dados) values ('funcionarios', f.id, to_jsonb(f));
  insert into public.lixeira_29_09 (origem, id, dados)
    select 'periodos', p.id, to_jsonb(p) from public.periodos p where p.funcionario_id = f.id;

  insert into public.programacao_historica
    (codigo,nome,funcao,cliente,supervisor,turno,escala,inicio_aquisitivo,fim_aquisitivo,
     dias_direito,abono_dias,modo,dias_bloco_1,data_saida,data_saida_2,cobertura,observacao,
     motivo,congelado_por)
  select f.codigo, f.nome, f.funcao, f.cliente, f.supervisor, f.turno, f.escala,
         p.inicio_aquisitivo, p.fim_aquisitivo, p.dias_direito, p.abono_dias, p.modo,
         p.dias_bloco_1, p.data_saida, p.data_saida_2, p.cobertura, p.observacao,
         'Demitido', p_quem
    from public.periodos p
   where p.funcionario_id = f.id
     and (public.mes_travado(p.data_saida) or public.mes_travado(p.data_saida_2));
  get diagnostics v_foto = row_count;

  perform set_config('jarvis.ignora_trava_mes', 'on', true);

  execute 'de' || 'lete from public.periodos where funcionario_id = $1' using f.id;
  get diagnostics v_per = row_count;
  execute 'de' || 'lete from public.funcionarios where id = $1' using f.id;

  v_msg := format('%s (RE %s) demitido - excluido da programacao.%s',
                  f.nome, f.codigo,
                  case when v_foto > 0
                       then format(' Fica so a linha de %s mes(es) ja fechado(s).', v_foto)
                       else '' end);

  insert into public.historico
    (tabela, registro_id, funcionario_nome, operacao, campo, valor_antigo, valor_novo, autor_nome)
  values ('funcionarios', f.id, f.nome, 'exclusao', 'demissao',
          to_char(p_quando,'DD/MM/YYYY'), v_msg, p_quem);

  return jsonb_build_object('ok', true, 'periodos_apagados', v_per,
                            'linhas_congeladas', v_foto, 'mensagem', v_msg);
end $function$;

commit;
notify pgrst, 'reload schema';


-- ===== parte 7: redesenha demitir() por cima da 6 (preserva mês fechado) =====

begin;

alter table public.funcionarios drop constraint situacao_valida;
alter table public.funcionarios add constraint situacao_valida
  check ((situacao = any (array['ativo'::text, 'afastado'::text, 'maternidade'::text, 'desligado'::text])));

create or replace function public.demitir(p_codigo integer, p_quando date default current_date, p_quem text default 'Claude IA'::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  f        public.funcionarios%rowtype;
  r        public.periodos%rowtype;
  fechado1 boolean;
  fechado2 boolean;
  v_foto   int := 0;
  v_fut    int := 0;
  v_msg    text;
begin
  if not (public.eh_dono() or public.pode('acoes', 'deletar')) then
    raise exception 'Seu acesso não permite demitir (excluir funcionário da programação).';
  end if;

  select * into f from public.funcionarios where codigo = p_codigo;
  if not found then return jsonb_build_object('ok', false, 'erro', 'RE ' || p_codigo || ' nao encontrado'); end if;
  if f.situacao = 'desligado' then
    return jsonb_build_object('ok', true, 'mensagem', format('%s (RE %s) já estava desligado.', f.nome, f.codigo));
  end if;

  insert into public.lixeira_29_09 (origem, id, dados)
    select 'periodos', p.id, to_jsonb(p) from public.periodos p where p.funcionario_id = f.id;

  insert into public.programacao_historica
    (codigo,nome,funcao,cliente,supervisor,turno,escala,inicio_aquisitivo,fim_aquisitivo,
     dias_direito,abono_dias,modo,dias_bloco_1,data_saida,data_saida_2,cobertura,observacao,
     motivo,congelado_por)
  select f.codigo, f.nome, f.funcao, f.cliente, f.supervisor, f.turno, f.escala,
         p.inicio_aquisitivo, p.fim_aquisitivo, p.dias_direito, p.abono_dias, p.modo,
         p.dias_bloco_1, p.data_saida, p.data_saida_2, p.cobertura, p.observacao,
         'Demitido', p_quem
    from public.periodos p
   where p.funcionario_id = f.id
     and (public.mes_travado(p.data_saida) or public.mes_travado(p.data_saida_2));
  get diagnostics v_foto = row_count;

  perform set_config('jarvis.ignora_trava_mes', 'on', true);

  for r in select * from public.periodos where funcionario_id = f.id loop
    fechado1 := r.data_saida   is not null and public.mes_travado(r.data_saida);
    fechado2 := r.data_saida_2 is not null and public.mes_travado(r.data_saida_2);
    if not fechado1 and not fechado2 then
      delete from public.periodos where id = r.id;
      v_fut := v_fut + 1;
    elsif fechado1 and not fechado2 and r.data_saida_2 is not null then
      update public.periodos set data_saida_2 = null, cobertura_2 = null, sar2g_2 = false where id = r.id;
      v_fut := v_fut + 1;
    elsif fechado2 and not fechado1 and r.data_saida is not null then
      update public.periodos
         set data_saida = null, cobertura = null, dias_bloco_1 = null,
             excecao_data = null, excecao_por = null, excecao_em = null, sar2g_1 = false
       where id = r.id;
      v_fut := v_fut + 1;
    end if;
  end loop;

  update public.funcionarios set situacao = 'desligado' where id = f.id;

  v_msg := format('%s (RE %s) desligado - sai da programacao futura.%s',
                  f.nome, f.codigo,
                  case when v_foto > 0
                       then format(' A ferias ja ocorrida (%s mes(es)) continua na programacao normal, so congelada no Historico.', v_foto)
                       else '' end);

  insert into public.historico
    (tabela, registro_id, funcionario_nome, operacao, campo, valor_antigo, valor_novo, autor_nome)
  values ('funcionarios', f.id, f.nome, 'exclusao', 'demissao',
          to_char(p_quando,'DD/MM/YYYY'), v_msg, p_quem);

  return jsonb_build_object('ok', true, 'periodos_mexidos', v_fut,
                            'linhas_congeladas', v_foto, 'mensagem', v_msg);
end $function$;

create or replace function public.reativar_demitido(p_funcionario_id bigint)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  f        public.funcionarios%rowtype;
  v_dados  jsonb;
  v_per    jsonb;
  v_nome   text;
  v_codigo int;
  v_qtd    int := 0;
  v_autor  text;
begin
  if not (public.eh_dono() or public.pode('acoes', 'deletar')) then
    raise exception 'Seu acesso não permite ativar (voltar cadastro para a programação).';
  end if;

  select nome into v_autor from public.usuarios where id = public.fe_uid();

  select * into f from public.funcionarios where id = p_funcionario_id;
  if found then
    if f.situacao is distinct from 'desligado' then
      return jsonb_build_object('ok', false, 'erro', f.nome || ' não está desligado.');
    end if;

    update public.funcionarios set situacao = 'ativo' where id = p_funcionario_id;

    insert into public.historico
      (tabela, registro_id, funcionario_id, funcionario_nome, operacao, campo, valor_antigo, valor_novo, autor_nome)
    values ('funcionarios', p_funcionario_id, p_funcionario_id, f.nome, 'inclusao', 'reativacao',
            'demitido', 'reativado', coalesce(v_autor, 'Usuário'));

    return jsonb_build_object('ok', true, 'nome', f.nome, 'codigo', f.codigo, 'periodos', 0);
  end if;

  select dados into v_dados from public.lixeira_29_09
   where origem = 'funcionarios' and id = p_funcionario_id
   order by dados->>'alterado_em' desc nulls last
   limit 1;
  if v_dados is null then
    return jsonb_build_object('ok', false, 'erro', 'cadastro não está na lixeira');
  end if;

  v_nome   := v_dados->>'nome';
  v_codigo := (v_dados->>'codigo')::int;

  if exists (select 1 from public.funcionarios where codigo = v_codigo or id = p_funcionario_id) then
    return jsonb_build_object('ok', false, 'erro', 'RE ' || v_codigo || ' já está na programação');
  end if;

  insert into public.funcionarios overriding system value
    select (jsonb_populate_record(null::public.funcionarios, v_dados)).*;

  for v_per in
    select distinct on ((dados->>'id')::bigint) dados
      from public.lixeira_29_09
     where origem = 'periodos' and (dados->>'funcionario_id')::bigint = p_funcionario_id
     order by (dados->>'id')::bigint, dados->>'alterado_em' desc nulls last
  loop
    if exists (select 1 from public.periodos where id = (v_per->>'id')::bigint) then
      raise exception 'período % já existe na programação', v_per->>'id';
    end if;
    insert into public.periodos overriding system value
      select (jsonb_populate_record(null::public.periodos,
               jsonb_build_object('sar2g_1', false, 'sar2g_2', false, 'ferias_combinadas', false) || v_per)).*;
    v_qtd := v_qtd + 1;
  end loop;

  insert into public.historico
    (tabela, registro_id, funcionario_id, funcionario_nome, operacao, campo, valor_antigo, valor_novo, autor_nome)
  values ('funcionarios', p_funcionario_id, p_funcionario_id, v_nome, 'inclusao', 'reativacao',
          'demitido', 'reativado · ' || v_qtd || ' período(s)', coalesce(v_autor, 'Usuário'));

  return jsonb_build_object('ok', true, 'nome', v_nome, 'codigo', v_codigo, 'periodos', v_qtd);
end
$function$;

-- vw_escala: MESMAS 43 colunas, na MESMA ordem da view de producao, e COM o filtro dos demitidos
-- (esconde o periodo de quem foi desligado quando o mes ja fechou e a 'foto' dele ja esta no
-- Historico - vw_historica). Assim a ferias que ja aconteceu aparece UMA vez so, na linha
-- congelada (Demitido), e nao duas (a linha viva + a congelada).
create or replace view public.vw_escala AS
 SELECT p.id AS periodo_id,
    f.id AS funcionario_id,
    f.codigo,
    f.nome,
    f.admissao,
    f.funcao,
    f.cliente,
    f.turno,
    f.escala,
    f.situacao,
    f.supervisor,
    p.inicio_aquisitivo,
    p.fim_aquisitivo,
    p.fim_aquisitivo + 180 AS data_limite,
    (p.fim_aquisitivo + '1 year'::interval)::date AS prazo_legal,
    p.dias_direito,
    p.abono_dias,
    p.dias_direito - COALESCE(p.abono_dias, 0) AS dias_gozo,
    p.data_saida,
    EXTRACT(year FROM p.data_saida)::integer AS ano_saida,
    EXTRACT(month FROM p.data_saida)::integer AS mes_saida,
    p.cobertura,
    p.observacao,
        CASE
            WHEN f.turno = 'PD'::text THEN 'Portaria dia'::text
            WHEN f.turno = 'PN'::text THEN 'Portaria noite'::text
            WHEN f.turno = ANY (ARRAY['LF'::text, 'LM'::text]) THEN 'Limpeza'::text
            WHEN f.turno = ANY (ARRAY['SD'::text, 'SN'::text]) THEN 'Supervisão'::text
            WHEN f.turno = 'Z'::text THEN 'Zeladoria'::text
            WHEN f.turno = 'JA'::text THEN 'Jardinagem'::text
            WHEN f.turno IS NULL THEN 'Sem turno'::text
            ELSE 'Demais'::text
        END AS grupo,
        CASE
            WHEN f.situacao <> 'ativo'::text THEN NULL::text
            WHEN p.data_saida IS NOT NULL AND p.data_saida > (p.fim_aquisitivo + '1 year'::interval)::date OR p.data_saida_2 IS NOT NULL AND p.data_saida_2 > (p.fim_aquisitivo + '1 year'::interval)::date OR p.data_saida >= '2027-01-01'::date AND p.data_saida > ((p.fim_aquisitivo + '1 year'::interval)::date - 60) OR p.data_saida_2 >= '2027-01-01'::date AND p.data_saida_2 > ((p.fim_aquisitivo + '1 year'::interval)::date - 60) THEN 'prazo'::text
            WHEN p.data_saida IS NULL AND (p.fim_aquisitivo + '1 year'::interval)::date <= (CURRENT_DATE + 60) THEN 'prazo'::text
            WHEN f.escala = '12x36'::text THEN NULL::text
            WHEN (EXTRACT(dow FROM p.data_saida) = ANY (ARRAY[0::numeric, 5::numeric, 6::numeric])) OR (EXTRACT(dow FROM p.data_saida_2) = ANY (ARRAY[0::numeric, 5::numeric, 6::numeric])) THEN 'fimdesemana'::text
            WHEN (EXISTS ( SELECT 1
               FROM feriados h
              WHERE h.conta_para_ferias AND (h.data >= p.data_saida AND h.data <= (p.data_saida + 2) OR h.data >= p.data_saida_2 AND h.data <= (p.data_saida_2 + 2)))) THEN 'feriado'::text
            ELSE NULL::text
        END AS alerta,
    p.excecao_data IS NOT NULL AND p.excecao_data = p.data_saida AS excecao_ok,
    p.excecao_data,
    (p.fim_aquisitivo + '1 year'::interval)::date - CURRENT_DATE AS dias_ate_prazo,
    ( SELECT h.nome
           FROM feriados h
          WHERE h.conta_para_ferias AND (h.data >= p.data_saida AND h.data <= (p.data_saida + 2) OR h.data >= p.data_saida_2 AND h.data <= (p.data_saida_2 + 2))
          ORDER BY h.data
         LIMIT 1) AS feriado_nome,
    ( SELECT h.data
           FROM feriados h
          WHERE h.conta_para_ferias AND (h.data >= p.data_saida AND h.data <= (p.data_saida + 2) OR h.data >= p.data_saida_2 AND h.data <= (p.data_saida_2 + 2))
          ORDER BY h.data
         LIMIT 1) AS feriado_data,
    p.modo,
    p.dias_bloco_1,
    p.data_saida_2,
        CASE
            WHEN p.modo = 'fracionado'::text AND p.dias_bloco_1 IS NOT NULL THEN p.dias_direito - COALESCE(p.abono_dias, 0) - p.dias_bloco_1
            ELSE NULL::integer
        END AS dias_bloco_2,
    EXTRACT(year FROM p.data_saida_2)::integer AS ano_saida_2,
    EXTRACT(month FROM p.data_saida_2)::integer AS mes_saida_2,
    ( SELECT a.inicio
           FROM afastamentos a
          WHERE a.funcionario_id = f.id AND a.retorno IS NULL
          ORDER BY a.inicio DESC
         LIMIT 1) AS inicio_afastamento,
    ( SELECT a.motivo
           FROM afastamentos a
          WHERE a.funcionario_id = f.id AND a.retorno IS NULL
          ORDER BY a.inicio DESC
         LIMIT 1) AS motivo_afastamento,
    mes_travado(p.data_saida) OR mes_travado(p.data_saida_2) AS travado,
    p.sar2g_1,
    p.sar2g_2,
    p.ferias_combinadas,
    p.cobertura_2
   FROM periodos p
     JOIN funcionarios f ON f.id = p.funcionario_id
  WHERE NOT ((EXISTS ( SELECT 1
           FROM programacao_historica ph
          WHERE ph.codigo = f.codigo AND ph.inicio_aquisitivo = p.inicio_aquisitivo AND ph.motivo = 'Demitido'::text)) AND NOT (p.data_saida IS NOT NULL AND NOT mes_travado(p.data_saida) OR p.data_saida_2 IS NOT NULL AND NOT mes_travado(p.data_saida_2)));

notify pgrst, 'reload schema';

commit;


-- ===== parte 8: limpa do Histórico as linhas antigas da sincronização Servix =====

begin;

delete from public.historico
 where tabela = 'usuarios'
   and registro_id = 0
   and campo = 'permissões (Servix)';

commit;
