-- Aniversários de quem NUNCA entra na Programação (tabela fora_da_programacao)
-- Rodar no SQL Editor do Supabase do Jarvis. Pode rodar mais de uma vez (if not exists).
-- A leitura já está liberada para a tela (policy fora_leitura + grant select), então só entram as colunas novas.
-- Regra: aniversario = true  → a pessoa aparece nos Aniversariantes (RH) com nascimento/empresa guardados aqui.
--        aniversario = false → continua fora da Programação e fora dos Aniversários.
alter table public.fora_da_programacao add column if not exists nascimento date;
alter table public.fora_da_programacao add column if not exists sexo text;
alter table public.fora_da_programacao add column if not exists empresa text;
alter table public.fora_da_programacao add column if not exists aniversario boolean not null default false;
