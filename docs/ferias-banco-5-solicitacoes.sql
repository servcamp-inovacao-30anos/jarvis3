-- ============================================================================
-- PROGRAMAÇÃO DE FÉRIAS — parte 5: Solicitações dos supervisores
-- Tabela nova para o supervisor mandar um pedido de férias (escrito ou falado — a
-- fala já chega transcrita em texto pelo navegador, antes de sair da tela) para
-- alguém da equipe dele. Quem já pode EDITAR a Programação de Férias (Configurações ›
-- Usuários › 👁️ Guias › Pode editar › "Programação de Férias" — ex.: Jussilene e Marcelo)
-- vê todos os pedidos e marca Atendida/Recusada; o supervisor só vê os que ele mesmo mandou.
-- A API do Jarvis (api/_ferias.js) lê e grava direto com a chave de serviço, e é
-- ela quem decide quem vê o quê: fe_app não tem política aqui, mesmo padrão da
-- tabela aso (sem acesso direto da tela via PostgREST).
-- Rodar uma vez no Editor SQL do Supabase do Jarvis.
-- ============================================================================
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
-- Sem política para fe_app (mesmo padrão da tabela aso): só a API, com a chave de
-- serviço, fala com esta tabela.
GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.solicitacoes_ferias TO service_role;

commit;
notify pgrst, 'reload schema';
