# Programação de Férias (Gestão)

A plataforma de férias que rodava num Supabase próprio, agora dentro do Jarvis, com as mesmas
regras e o mesmo desenho. Origem: pacote de migração de 24/11/2026 (`programacao-ferias-repositorio-25-11.zip`).

## Como está montado

- `ferias.html` — a plataforma inteira, aberta num iframe pela guia **Gestão → Programação de Férias**.
  Só mudou o que a ligava ao Supabase antigo: o cliente supabase-js agora fala com `/api/rh?modulo=ferias`
  (o caminho do PostgREST vai no cabeçalho `x-fe-path`), o login é o do Jarvis (`sessionStorage.authToken`),
  sem Trocar senha/Sair/Novo login, e sem as letras do Google (o CSP bloqueia; a Inter embutida cobre).
  O "quem mais está na tela" (Realtime) virou: a atualização sozinha olha só o Histórico.
- `api/_ferias.js` — descobre quem é o login do Jarvis em `usuarios.jarvis_user` (primeira vez: Consulta),
  e repassa ao PostgREST com a `SUPABASE_SERVICE_ROLE_KEY` de sempre e o id da pessoa no cabeçalho `x-fe-uid`.
  A função `public.fe_pre_request` (pré-pedido da API do Supabase) troca o pedido para o papel `fe_app` com esse id;
  sem o cabeçalho, nada muda para o resto do Jarvis. Não apague essa função: a API do Supabase a chama em todo pedido.
  O PostgREST do Jarvis devolve no máximo 1000 linhas por pedido e a página lê as tabelas inteiras: a rota busca
  página a página (desempatando pela chave de cada tabela), senão gente sumiria da Programação sem aviso.
  As políticas, travas de mês, permissões por campo e o Histórico continuam no banco e sabem quem é.
  Também faz o que a função de borda `usuarios` fazia (tela Usuários), com as mesmas regras.
- `docs/ferias-banco.sql` — o banco, gerado do `banco/schema.sql` do pacote, com os nomes originais
  (nenhum existia no Jarvis) e estas correções da reconstrução: sequência antes da tabela, chaves estrangeiras
  depois das primárias, `extensions.unaccent`, sem `auth.users`/`auth.uid()` (virou `public.fe_uid()`),
  `fe_app` no lugar de `authenticated`, nada para `anon`/`authenticated`, e `fe_carga()` para a carga.

- `docs/ferias-banco-2.sql` — a fila `demissoes_pendentes` e a `confirmar_demissao()`, que a tela já usava (pílula
  "Demissões a confirmar") mas nunca existiram no banco antigo. Quem some do relatório de ativos entra na fila
  (pela comparação da `regra-ausente-no-relatorio-de-ativos`); só sai da programação quando a dona confirma,
  pelo mesmo `demitir()` de sempre. Também apaga a `fe_carga`.

## Alinhamento com o projeto antigo (02/12/2026)

O zip foi exportado em 24/11 e a Joyce seguiu trabalhando no projeto antigo até 27/11. Comparado o catálogo inteiro
do projeto antigo com o do Jarvis: só faltavam 2 tabelas, 3 funções e 2 políticas; o resto era idêntico.

- `docs/ferias-banco-3.sql` — cria `sar2g_ferias_trab` e `sar2g_pendentes()` (o aviso "Férias trabalhadas no Sar2G
  não lançadas na programação", regra copiada do projeto antigo), refaz `demissoes_pendentes` com as colunas do
  antigo, guarda cópias `fe_bkp_20261202_*` do que havia no Jarvis e cria o carregador temporário `fe_substituir`.
- Carga dos dados atuais do antigo (funcionários, períodos, afastamentos, histórico, lixeira de demitidos, ASO,
  fila de demissões, lista do Sar2G e demais tabelas), pela API com `SUPABASE_SERVICE_ROLE_KEY`. `usuarios` não é
  trocado (guarda a ligação com o login do Jarvis).
- `docs/ferias-banco-4.sql` — apaga o carregador. As cópias podem ser apagadas depois que a Joyce conferir.
- A página hospedada na Netlify é mais antiga que a do pacote (não tem o aviso do Sar2G nem a confirmação de
  demissões): a `ferias.html` do Jarvis, vinda do pacote de 23/11, é a versão completa.
- Combinar com a Joyce: daqui em diante só se edita pelo Jarvis; o projeto antigo fica só para consulta.

## O que a plataforma antiga já tinha pela metade (continua igual)

- Dentro do Jarvis a página não consulta o Histórico (atualização sozinha) enquanto a guia está fechada.

## Onde ficaram RH, Financeiro e ASO (dezembro/2026)

A barra lateral da Programação de Férias não tem mais as abas **RH**, **Financeiro** e **ASO**. As duas telas continuam no
`ferias.html` e são abertas sozinhas por dentro do Jarvis (`ferias.html?so=rh`, `?so=fin` e `?so=aso`: sem barra lateral,
sem os avisos da Programação):

- **RH** → menu RH › Aniversariantes (cartão modelo, aniversariantes, colaboradores). Mesma permissão `rh` dos outros itens do RH.
- **Financeiro** → menu Diretoria › Financeiro. Só aparece para a Joyce (`navOk.finferias`, no `index.html`); outra pessoa
  entra ligando a guia `finferias` na Configuração. Dentro da tela, `EU.financeiro` e o RLS do banco conferem de novo.
- **ASO** → menu Gestão, logo abaixo da Programação de Férias. Sem `data-perm` (como a Programação): quem não tem a aba ASO lá
  vê o aviso e o item some do menu (a tela avisa o Jarvis por `postMessage`).

## Quem edita: as marcas da Servix (dezembro/2026)

Em Configurações › 👁️ Guias › ✏️ Pode editar, a dona marca, pessoa a pessoa, quem edita a **Programação de Férias** (`editferias`),
os **Afastados** (`editafast`) e o **ASO** (`editaso`). As marcas ficam em `app_users.perms.guias`. Administrador da Servix edita por padrão;
a marca da pessoa (ligada ou desligada) vale por cima. Quem continua como Consulta na plataforma passa a editar só por essas marcas.

A rota (`api/_ferias.js`, `aplicarMarcasDaServix`) põe a linha da pessoa na tabela `usuarios` da plataforma no papel certo a cada pedido
(leitura renovada a cada 15 s): com marca, `Administrador` + os campos de cada tela, com `permissoes.servix = true`; sem nenhuma marca,
volta a `Consulta`. O banco (políticas e travas de coluna) continua sendo quem barra de verdade.

- `editferias` libera os campos `datas, dias, abono, cobertura, supervisor, escala, turno, funcao, cliente`.
- `editafast` libera `situacao` e `retorno` (as políticas de `afastamentos` exigem `situacao`).
- `editaso`: o ASO ainda não tem edição na plataforma; a marca só fica guardada.
- Não entram nessas marcas as ações `sar2g`, `deletar`, `fechar_mes` e `gerenciar_usuarios` (continuam pela tela Usuários da plataforma).
- Nunca são mexidos: a dona, os Master e os Administradores que a própria plataforma configurou (sem a marca `servix`).

## Quem vê e quem edita

Todos do Jarvis veem. Editam só Joyce (Master, dona dos logins), Jussilene e Marcelo (Administrador).
Quem manda nisso é a tabela `usuarios` da plataforma: a Joyce muda pela tela **Usuários → 🔐 Permissões**.
Supervisor (nome igual ao da coluna supervisor) vê só a própria equipe no ASO, como antes.

## Montar (uma vez)

1. Supabase do Jarvis → SQL Editor → colar `docs/ferias-banco.sql` → Run. (Feito em 25/11/2026.)
2. Carga dos dados do pacote (`dados/*.json`) pela `fe_carga` com service_role, funcionários primeiro;
   (feito em 25/11/2026: 13.294 linhas); depois rodar `docs/ferias-banco-2.sql`.
3. Ligar os logins: `usuarios.jarvis_user` = joyce, jussilenealmeida, carlos, amauri (Consulta); Marcelo novo (Administrador).
