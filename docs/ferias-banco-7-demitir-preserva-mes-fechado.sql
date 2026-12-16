-- Redesenho do demitir(): a ferias que ja aconteceu (mes fechado) nao pode mais sumir
-- da programacao so porque a pessoa foi desligada depois.
--
-- Pedido da Joyce (13/12/2026): "nao pode apagar algo que de fato ja aconteceu, o que nao
-- pode acontecer e ele estar na programacao futura (...) se em novembro saiu 40
-- funcionarios, ao demitir ele, nao pode aparecer que saiu 39 (...) mantem ele na
-- programacao que ja aconteceu (ja foi flegada com o Sar2g, ninguem apaga, ninguem muda
-- nada) e ao mesmo tempo apaga da programacao futura". Ela tambem confirmou que o
-- Historico deve continuar recebendo o registro de quem foi desligado, junto com isso.
--
-- O que muda:
--   1) funcionarios ganha a situacao 'desligado' (antes so ativo/afastado/maternidade) -
--      o cadastro nao e mais apagado ao demitir, so marcado.
--   2) demitir(): por periodo, o que ja aconteceu (mes fechado, com ou sem Sar2G) fica
--      intacto em public.periodos e continua aparecendo normal no mes dele; so sai da
--      programacao o que ainda nao aconteceu (numa ferias fracionada, so a saida que
--      ainda esta aberta). Continua tambem gravando a foto no Historico
--      (programacao_historica), como ja fazia.
--   3) vw_escala: recriada com as MESMAS 43 colunas da producao e com o filtro dos demitidos
--      (esconde o periodo vivo de quem foi desligado quando a foto dele ja esta no Historico:
--      so a linha congelada "Demitido" aparece no mes fechado, uma vez so).
--   4) reativar_demitido(): quando o cadastro ainda existe (desligado no modelo novo),
--      so volta a situacao para 'ativo'. O caminho antigo (restaurar da lixeira) continua
--      valendo para quem foi desligado antes dessa correcao, quando o cadastro foi mesmo
--      apagado.
--
-- Isso substitui o comportamento do demitir()/tg_trava_mes_fechado() da migracao anterior
-- (docs/ferias-banco-6-demitir-mes-fechado.sql): rode as duas, nessa ordem (6 e depois 7).
-- Ainda nao foi rodado em producao - Joyce vai rodar na outra maquina dela.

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

  -- Guarda uma foto no Histórico de toda saída que já aconteceu (mês fechado), fracionada ou não.
  -- É só um registro paralelo para a aba Histórico: o período continua vivo em public.periodos
  -- (ver abaixo) e segue aparecendo normal no mês em que aconteceu.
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

  -- a trava de mês fechado é para edição manual na tela; aqui é o próprio demitir() arrumando
  -- a programação futura de quem saiu, com o que já aconteceu preservado linha por linha abaixo.
  perform set_config('jarvis.ignora_trava_mes', 'on', true);

  -- Período por período: o que já aconteceu (mês fechado, com ou sem Sar2G marcado) fica
  -- exatamente como está — não é tocado. Só sai da programação futura o que ainda não
  -- aconteceu; numa férias fracionada, se só uma das saídas já ocorreu, tira-se só a outra.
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

  -- Desde a correção de 13/12/2026 o demitir() não apaga mais o cadastro (só marca
  -- situacao = 'desligado'): reativar é só voltar para 'ativo'. O caminho pela lixeira
  -- abaixo continua valendo para quem foi desligado antes dessa correção.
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
