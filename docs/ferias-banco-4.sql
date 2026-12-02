-- ============================================================================
-- PROGRAMAÇÃO DE FÉRIAS — parte 4: limpeza depois da carga (rodar só depois da parte 3 e da carga dos dados)
-- Apaga o carregador temporário (fe_substituir). As cópias de segurança fe_bkp_20261202_* ficam: podem ser
-- apagadas quando a Joyce confirmar que está tudo certo (drop table public.fe_bkp_20261202_...).
-- ============================================================================
begin;
do $guarda$ begin
  if to_regprocedure('public.fe_substituir(text,jsonb,boolean)') is null then
    raise exception 'O carregador já foi apagado (a parte 4 já foi rodada). Nada foi alterado.';
  end if;
end $guarda$;
drop function public.fe_substituir(text, jsonb, boolean);
commit;
notify pgrst, 'reload schema';
