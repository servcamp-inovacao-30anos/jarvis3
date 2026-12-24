-- Solicitações dos supervisores: novo status "em_pauta".
-- Quem recebe a solicitação pode deixá-la "em pauta": ela fica pendente para a reunião do
-- operacional definir as férias (o supervisor vê "Em pauta na reunião") e depois é Aceita ou Recusada.
-- Só troca a regra (CHECK) da coluna status; não mexe em nenhuma solicitação já gravada.
-- Rodar no SQL Editor do projeto de produção (agahqqlhajwhklurcjlc) ANTES de usar o botão "Em pauta".

begin;

alter table public.solicitacoes_ferias drop constraint if exists solicitacoes_ferias_status_check;
alter table public.solicitacoes_ferias
  add constraint solicitacoes_ferias_status_check
  check (status = any (array['pendente'::text, 'em_pauta'::text, 'atendida'::text, 'recusada'::text]));

commit;
notify pgrst, 'reload schema';
