-- Apaga do Histórico as linhas da sincronização automática de permissões (Servix) que já
-- foram gravadas antes da correção (commit d5c145f, 11/12/2026): a sincronização do
-- papel/permissões de cada pessoa a partir das marcas da Servix NÃO é uma alteração feita
-- na Programação/Afastados/ASO e não deveria nunca ter aparecido no Histórico.
--
-- O código que gravava essas linhas já foi tirado (api/_ferias.js, aplicarMarcasDaServix),
-- mas só impede GRAVAÇÕES NOVAS - as que já estavam na tabela continuam lá até serem
-- apagadas, que é o que esta migração faz.

begin;

delete from public.historico
 where tabela = 'usuarios'
   and registro_id = 0
   and campo = 'permissões (Servix)';

commit;
