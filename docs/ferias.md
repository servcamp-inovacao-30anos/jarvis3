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

## Permissões: 100% da Servix (dezembro/2026)

A Programação de Férias é da Servix. **Não existe mais a barra lateral nem a tela Usuários da plataforma**; quem vê e quem edita cada tela
vem das guias de cada pessoa (Configurações › 👁️ Guias) e da lista de administradores da Servix. A rota (`api/_ferias.js`,
`aplicarMarcasDaServix`) põe a linha da pessoa na tabela `usuarios` da plataforma no papel certo a cada pedido (leitura renovada a cada 15 s):
`Administrador` ou `Consulta`, com `permissoes.servix = true`. O banco (políticas e travas de coluna) continua sendo quem barra de verdade.
A dona (`dono`) e os `Master` nunca são mexidos. A rota `/functions/v1/usuarios` responde 410.

**Ver** (abas da plataforma): guias `ferias`, `feriasafast`, `asoferias` (padrão: todos veem) e `feriashist` (padrão: só administrador).
**Editar** (✏️ Pode editar): administrador da Servix edita tudo por padrão; a marca da pessoa, ligada ou desligada, vale por cima.
- `editferias` → campos `datas, dias, abono, cobertura, supervisor, escala, turno, funcao, cliente` + a ação `sar2g` (marcar o Sar2G).
- `editafast` → campos `situacao` e `retorno` (as políticas de `afastamentos` exigem `situacao`).
- `editdemissoes` → a ação `deletar`: concluir demissão (`confirmar_demissao`/`demitir`), reativar demitido e apagar afastamento.
- `editmeses` → a ação `fechar_mes`: fechar e reabrir mês na Programação (administrador da Servix tem por padrão).
- `editaso` → editar a data do **último periódico** do ASO. A tabela `aso` só tem leitura no banco, então a gravação passa pela rota `POST /api/rh?modulo=ferias&t=aso-ultimo` (chave de serviço), que confere a marca (administrador da Servix, dono e Master têm por padrão), valida a data (real, entre 2000 e hoje), zera `exemplo` da linha, não mexe em `carregado_em` e grava no histórico (`tabela=aso`, campo `ultimo_exame`). A marca não muda o papel da pessoa na Programação. Se o ASO for recarregado de uma planilha fora desta plataforma e vier outra data, a carga pode sobrescrever a edição.
**Financeiro**: a guia `finferias` ligada de propósito (`usuarios.financeiro`); ser administrador não dá acesso. Padrão: só a Joyce.
`fechar_mes` agora também vem da marca da Servix (quem tinha essa ação e não tem a marca perde). `gerenciar_usuarios` acabou com a tela Usuários; se alguém ainda a tem na tabela, fica parada, sem efeito.

## Montar (uma vez)

1. Supabase do Jarvis → SQL Editor → colar `docs/ferias-banco.sql` → Run. (Feito em 25/11/2026.)
2. Carga dos dados do pacote (`dados/*.json`) pela `fe_carga` com service_role, funcionários primeiro;
   (feito em 25/11/2026: 13.294 linhas); depois rodar `docs/ferias-banco-2.sql`.
3. Ligar os logins: `usuarios.jarvis_user` = joyce, jussilenealmeida, carlos, amauri (Consulta); Marcelo novo (Administrador).

## ASO — importar o relatório em Excel
Botão **Importar relatório** na aba do ASO (só para quem pode editar o ASO: dono, administrador da Servix ou quem tem a marca "ASO" em Pode editar).
- Rota: `POST /api/rh?modulo=ferias&t=aso-importar`, corpo `{ arquivo: <xlsx em base64>, simular: true|false }`. Sem `simular:false` ela só simula (nada é gravado).
- Lê só **Código**, **Nome do Funcionario** e **Últ.Exame** (o cabeçalho se repete a cada cliente; o resto do relatório é ignorado). Código repetido no arquivo: vale a data mais recente.
- Casa pelo **código + nome** (sem acento/maiúscula; nome cortado também vale). Código que existe com outro nome, ou que não existe, não é alterado e aparece na conferência.
- Regra de data: só grava se a do relatório for **mais nova** que a do sistema (ou se o colaborador não tinha ASO). Igual ou mais antiga é ignorada. Datas no futuro ou antes de 2000 são recusadas.
- Cada data gravada entra no Histórico (campo `ultimo_exame`), igual à edição manual, e passa a `exemplo=false`. A tela mostra a conferência (quem muda, quem já está igual, quem não foi achado) e só grava no "Atualizar".

### Segundo modelo aceito: "Convocação de Exames"
Colunas **Empresa**, **Nome** e **Refazer em** (as demais são ignoradas). O sistema reconhece o modelo pelo cabeçalho.
- Casa por **empresa + nome** (sem acento/maiúscula). Empresa do relatório com "Facilities" → FACILITES; as demais "Serv Camp" → SERV CAMP. Nome que só existe em outra empresa não é alterado.
- Último periódico = **Refazer em − 365 dias** (o ASO vence 365 dias depois do último). Ex.: refazer em 23/10/2027 → último 23/10/2026. "sem histórico" é ignorado.
- Mesmas regras: só grava data mais nova que a do sistema, conferência antes, histórico depois.

## Migrações pendentes (ainda não rodadas em produção, 13/12/2026)

Este Claude Code (nesta sessão) não tem acesso ao projeto Supabase de produção (`agahqqlhajwhklurcjlc`) —
só a outros dois projetos sem relação. Por isso as migrações abaixo ficaram só preparadas na branch
`fix/historico-so-programacao-afastados-aso`, para a Joyce rodar na outra máquina dela (que tem acesso
completo).

Dá pra colar tudo de uma vez: `docs/ferias-banco-5-a-8-combinado.sql` já junta as 4 partes, na ordem
certa, cada uma com seu próprio `begin`/`commit` (se uma falhar no meio, as anteriores já commitadas
continuam valendo). Ou rodar **separado, nesta ordem**, cada uma no SQL Editor do Supabase do Jarvis:

1. `docs/ferias-banco-5-solicitacoes.sql` — tabela `solicitacoes_ferias` (supervisor pede férias de alguém
   da equipe, texto ou áudio transcrito no navegador; quem já pode editar a Programação vê e marca
   Aceita/Recusada). Sem essa tabela, `GET /api/rh?modulo=ferias&t=solicitacoes-listar` responde 500.
2. `docs/ferias-banco-6-demitir-mes-fechado.sql` — corrige a trava "Mês fechado" bloqueando o `demitir()`
   quando a pessoa tem férias gravada em mês fechado (ela arquiva no Histórico antes de apagar, mas a
   trava de edição manual disparava também nesse apagão interno).
3. `docs/ferias-banco-7-demitir-preserva-mes-fechado.sql` — redesenha o `demitir()` por cima da correção
   acima: a férias que já aconteceu (mês fechado, com ou sem Sar2G) deixa de ser apagada e continua
   aparecendo normal no mês dela; só a parte futura sai da programação. O cadastro vira `situacao =
   'desligado'` em vez de ser excluído; o Histórico continua recebendo o registro da demissão. Recria a `vw_escala` com as mesmas 43 colunas da produção (com o filtro dos demitidos, para a férias de mês fechado aparecer uma vez só). Depende da
   migração 6 já ter rodado (reaproveita a mesma trava `jarvis.ignora_trava_mes`).
4. `docs/ferias-banco-8-limpar-historico-servix.sql` — apaga do Histórico as linhas da sincronização
   automática de permissões (Servix) ("ALTEROU registro 0 · permissões (Servix)") já gravadas antes da
   correção do código (commit `d5c145f`, 11/12/2026). Essa correção **também ainda não foi publicada em
   main** — até a branch ser mesclada, a produção continua gravando linhas novas desse tipo a cada
   sincronização. Pode rodar a qualquer momento, independente das outras três.

5. `docs/ferias-banco-9-vw-escala-esconde-demitido.sql` — correção da 7 (15/12/2026): sem o filtro, o desligado
   com férias em mês fechado aparecia em **duas linhas** na Programação (a viva e a congelada "Demitido").
   Quem já rodou a 7 antes dessa correção roda só este arquivo.

Depois de rodar as quatro, conferir uma demissão de teste (RE com férias em mês fechado) e reativar pelo
Histórico, para ver se a situação volta para "Ativo" sem precisar restaurar nada; e conferir que a
sincronização de permissões da Servix não volta a aparecer no Histórico.

## Aniversariantes de quem está fora da Programação
Quem está em `fora_da_programacao` nunca entra na Programação (nem no ASO, Financeiro ou Afastados). Se a linha tiver `aniversario = true`
(com `nascimento` e `empresa` preenchidos), a pessoa aparece em RH › Aniversariantes mesmo assim. Colunas criadas por `docs/fora-da-programacao-aniversario.sql`.
Enquanto as colunas não existirem no banco, a tela ignora a consulta e mostra só quem está na Programação.
