-- Correcao da migracao 7 (rodar DEPOIS dela, 15/12/2026).
-- Sintoma: ao demitir alguem com ferias em mes fechado, a Programacao mostrava DUAS linhas da
-- mesma ferias: a viva (periodos, clicavel) e a congelada (vw_historica, "Demitido", travada).
-- Correcao: a vw_escala volta a esconder o periodo do desligado quando a foto dele ja esta no
-- Historico e nao sobra nenhuma saida em mes aberto. Fica so a linha congelada.
-- Mesmas 43 colunas e mesma ordem da view de producao; nada nas tabelas e alterado.

begin;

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
