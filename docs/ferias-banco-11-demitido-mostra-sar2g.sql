-- Linha "Demitido" do Histórico/Programação mostra o quadradinho do Sar2G marcado, só para
-- mostrar que as férias foram lançadas no Sar2G na época (não dá para mexer nele).
--
--   1) programacao_historica ganha sar2g_1 e sar2g_2 (a foto congelada passa a guardar os quadradinhos).
--   2) Preenche as fotos que já existem a partir da cópia do período guardada em lixeira_29_09 no
--      momento da demissão (só as linhas com motivo "Demitido"; confere cadastro, início do período
--      aquisitivo e data de saída). Hoje isso pega só a linha da RE 382.
--   3) demitir() passa a gravar o Sar2G na foto (o resto da função é igual ao da migração 7).
--   4) vw_historica expõe sar2g_1/sar2g_2 (colunas novas no fim da view, então CREATE OR REPLACE vale).
--
-- Rodar no SQL Editor do projeto de produção (agahqqlhajwhklurcjlc). Não apaga nada.

begin;

alter table public.programacao_historica
  add column if not exists sar2g_1 boolean,
  add column if not exists sar2g_2 boolean;

update public.programacao_historica h
   set sar2g_1 = coalesce((lp.dados->>'sar2g_1')::boolean, false),
       sar2g_2 = coalesce((lp.dados->>'sar2g_2')::boolean, false)
  from public.funcionarios f, public.lixeira_29_09 lp
 where h.motivo = 'Demitido'
   and h.sar2g_1 is null and h.sar2g_2 is null
   and f.codigo = h.codigo
   and lp.origem = 'periodos'
   and (lp.dados->>'funcionario_id')::bigint = f.id
   and (lp.dados->>'inicio_aquisitivo')::date = h.inicio_aquisitivo
   and (lp.dados->>'data_saida')::date is not distinct from h.data_saida;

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
  -- Leva junto o quadradinho do Sar2G (sar2g_1/sar2g_2), para a linha "Demitido" mostrar que foi lançado na época.
  -- É só um registro paralelo para a aba Histórico: o período continua vivo em public.periodos
  -- (ver abaixo) e segue aparecendo normal no mês em que aconteceu.
  insert into public.programacao_historica
    (codigo,nome,funcao,cliente,supervisor,turno,escala,inicio_aquisitivo,fim_aquisitivo,
     dias_direito,abono_dias,modo,dias_bloco_1,data_saida,data_saida_2,cobertura,observacao,
     motivo,congelado_por,sar2g_1,sar2g_2)
  select f.codigo, f.nome, f.funcao, f.cliente, f.supervisor, f.turno, f.escala,
         p.inicio_aquisitivo, p.fim_aquisitivo, p.dias_direito, p.abono_dias, p.modo,
         p.dias_bloco_1, p.data_saida, p.data_saida_2, p.cobertura, p.observacao,
         'Demitido', p_quem, coalesce(p.sar2g_1,false), coalesce(p.sar2g_2,false)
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

create or replace view public.vw_historica as
 SELECT - id AS periodo_id,
    NULL::bigint AS funcionario_id,
    codigo,
    nome,
    NULL::date AS admissao,
    funcao,
    cliente,
    turno,
    escala,
    'desligado'::text AS situacao,
    supervisor,
    inicio_aquisitivo,
    fim_aquisitivo,
    fim_aquisitivo + 180 AS data_limite,
    (fim_aquisitivo + '1 year'::interval)::date AS prazo_legal,
    dias_direito,
    abono_dias,
    dias_direito - COALESCE(abono_dias, 0) AS dias_gozo,
    data_saida,
    EXTRACT(year FROM data_saida)::integer AS ano_saida,
    EXTRACT(month FROM data_saida)::integer AS mes_saida,
    cobertura,
    observacao,
        CASE
            WHEN turno = 'PD'::text THEN 'Portaria dia'::text
            WHEN turno = 'PN'::text THEN 'Portaria noite'::text
            WHEN turno = ANY (ARRAY['LF'::text, 'LM'::text]) THEN 'Limpeza'::text
            WHEN turno = ANY (ARRAY['SD'::text, 'SN'::text]) THEN 'Supervisão'::text
            WHEN turno = 'Z'::text THEN 'Zeladoria'::text
            WHEN turno = 'JA'::text THEN 'Jardinagem'::text
            WHEN turno IS NULL THEN 'Sem turno'::text
            ELSE 'Demais'::text
        END AS grupo,
    NULL::text AS alerta,
    true AS excecao_ok,
    NULL::date AS excecao_data,
    NULL::integer AS dias_ate_prazo,
    NULL::text AS feriado_nome,
    NULL::date AS feriado_data,
    modo,
    dias_bloco_1,
    data_saida_2,
        CASE
            WHEN modo = 'fracionado'::text AND dias_bloco_1 IS NOT NULL THEN dias_direito - COALESCE(abono_dias, 0) - dias_bloco_1
            ELSE NULL::integer
        END AS dias_bloco_2,
    EXTRACT(year FROM data_saida_2)::integer AS ano_saida_2,
    EXTRACT(month FROM data_saida_2)::integer AS mes_saida_2,
    NULL::date AS inicio_afastamento,
    NULL::text AS motivo_afastamento,
    true AS travado,
    true AS congelado,
    motivo AS motivo_congelado,
    COALESCE(sar2g_1, false) AS sar2g_1,
    COALESCE(sar2g_2, false) AS sar2g_2
   FROM programacao_historica h;

commit;
notify pgrst, 'reload schema';
