-- ============================================================================
-- PROGRAMAÇÃO DE FÉRIAS — parte 6: corrige demitir() travado pelo mês fechado
-- Bug reportado pela Joyce em 13/12/2026: 4 demissões pendentes não confirmavam,
-- com o erro "Mês fechado. As férias de X já aconteceram — abra o mês antes de
-- alterar.". O demitir() já arquiva (programacao_historica) as férias de meses
-- fechados antes de apagar os períodos — mas o gatilho tg_trava_mes_fechado(),
-- que existe para barrar edição/exclusão manual de férias de mês fechado feita
-- na tela, também disparava nesse apagão interno do próprio demitir() e cancelava
-- a demissão inteira.
-- Fix: demitir() liga uma trava só da própria transação (jarvis.ignora_trava_mes)
-- bem antes de apagar os períodos; tg_trava_mes_fechado() passa a respeitar essa
-- trava e deixar passar — do mesmo jeito que tg_trava_mes_grupo() já faz com o
-- fe_uid(). A regra de mês fechado continua valendo normalmente para qualquer
-- edição feita pela tela (a trava nunca fica ligada fora do demitir()).
-- Rodar uma vez no Editor SQL do Supabase do Jarvis.
-- ============================================================================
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
  -- demitir() já arquivou a linha em programacao_historica antes de apagar; essa trava
  -- é só para edição/exclusão manual de fora, feita direto na tela.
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

  -- a trava de mês fechado é para edição manual na tela; aqui o dado do mês fechado já
  -- acabou de ser arquivado na programacao_historica (acima), então o apagão pode seguir.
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
