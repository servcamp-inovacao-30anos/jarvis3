# Versão 8 · Central de Comando: análise e o que foi aplicado

## Como funciona agora
- **Painel de tela inteira, no esqueleto da Black List.** Topo com emblema, título e subtítulo; à direita, busca, filtro por supervisor, a ação principal "Mover o caso aberto", atalhos e a data. Abaixo, a linha de indicadores e três colunas: fila de prioridade, quadro das etapas e ficha do caso.
- **Indicadores que filtram:** "Pedem decisão hoje" deixa na fila só quem pede decisão; cada mostrador de etapa conta os casos, filtra a fila por aquela etapa e recebe o cartão solto; a Black List recebe o cartão e, no clique, avisa que o arquivo abre fora da prévia.
- **Fila:** primeiro quem pede decisão (Decidir agora, Tem prazo, Acompanhar), depois os demais por dias na etapa. As barras de prioridade mostram a contagem e filtram. As setas trocam de caso, como na Black List.
- **Quadro:** o caminho do caso em cima (3 raias) e as saídas embaixo (Em alerta, Demitidos e a entrada da Black List). Cada raia é alvo de soltar.
- **Ficha:** trilha "Ponto de Decisão › Etapa › Nome", cabeçalho arrastável, conteúdo de `casoHTML`, fita das faltas e rodapé fixo com as ações, incluindo "Mover para…".
- **Dados:** tudo sai de `PESSOAS`, `PEDIDOS` e `BLACK_LIST`. O `interacoes.js` valida, grava e chama `render()`, embrulhado em FLIP.
- **Navegação:** `#caso=RE` na URL, com voltar e avançar; busca com `/`, setas e Enter; `?` abre os atalhos; `M` move; `Ctrl+Z` desfaz; a dica da primeira visita fecha com "Entendi" e não volta.

## Problemas encontrados, com evidência
1. **Arquivo incoerente:** o agente anterior parou no meio. O JS lia `--desloca-*` e `--inclina-max`, que já não existiam (NaN), e o ímã do botão e o brilho que seguia o mouse continuavam ativos.
2. **Lógica com o módulo:** a tela usava `p.pedido` para "pede decisão" e `ETAPA(p.etapa)` para "está nas etapas". O módulo zera `p.pedido`, recalcula `PEDIDOS` e faz `ETAPA("blacklist")` responder. Quem fosse para a Black List continuaria contado nas etapas. Agora a tela usa `PEDIDOS.includes(p)` e `ETAPAS.some(...)`.
3. **Navegação vertical:** página longa, ficha só no fim, sem busca, sem filtro e sem endereço do caso. Para decidir, a coordenação rolava e perdia o contexto.
4. **Fluidez:** os contadores da primeira tela começavam do zero. As classes `.saindo` e `.trocando` não tinham CSS, então a troca de etapa piscava. O topo tinha `view-transition-name` fixo.
5. **Layout:** no teste a 390 px, a linha do cabeçalho da ficha (etapa, dias e "Arraste para mover") empurrava a página para 469 px; na ficha estreita do painel, gerava barra horizontal. Corrigido com quebra de linha.
6. **Estado escondido:** `hidden` não escondia `.bt` (o "Limpar filtros" aparecia sempre). Corrigido com `[hidden]{display:none!important}`.
7. **Desempenho:** no Chrome headless sem GPU apareceram quadros de 1 a 3 s na carga e na View Transition. O número não vale para máquina real, mas indica o custo do vidro desfocado. O desfoque ficou só no topo e no rodapé da ficha.

## Sugestões de nível enterprise
**Aplicadas**
- Painel único sem troca de página: fila, quadro e ficha sempre à vista em 1366x768 e em 1920x1080; cada painel rola por dentro.
- Indicadores clicáveis como filtro e contagem "N de M", com "Limpar filtros" e estado vazio que diz o que fazer.
- Busca por nome, RE ou posto, com lista navegável e "Nenhum caso com ‹termo›."
- Caso endereçável (`#caso=RE`) e histórico do navegador funcionando.
- Mover por arrasto, pelo botão do topo, pelo "Mover para…" da ficha e pela tecla M, sempre pelo mesmo diálogo com a regra do servidor e com Desfazer.
- Contadores que vão do valor anterior ao novo, em 520 ms, sem voltar do zero.

**Ficaram de fora, e por quê**
- **Mover em lote:** precisa de regra e de desfazer em lote no servidor.
- **Filtros na URL:** é fácil de fazer (`?sup=&tom=`), mas aumentaria a prévia sem mudar a decisão de layout.
- **Contagem regressiva de prazo:** dias até o fim da experiência ou até a revisão do alerta. O `dados.js` não traz essas datas em campo próprio.
- **Auditoria por caso com autor e hora, e permissão por perfil:** só Raphael pode mandar para Demitidos ou Black List. As duas dependem do servidor.
- **Conflito de edição:** dois coordenadores movendo o mesmo caso. Precisa de versão do registro no servidor.
- **Atalhos 1 a 5 para mover direto** e **abrir o arquivo real da Black List** pelo indicador.

## Design
**Aplicado**
- Título com gravação metálica e emblema do horizonte artificial.
- Indicadores em vidro fumê com reflexo na borda de cima.
- Mostradores com face afundada, aro de metal escovado e uma marca por caso.
- Raias como poços, teclas físicas nos atalhos, régua gravada sob o topo e listra de risco na Black List.
- Colchetes de mira que se fecham no caso aberto e no alvo sob o cartão arrastado.
- Uma luz só, de cima. Nada se mexe com o ponteiro; o hover só muda o fundo e a borda do que é clicável.

**Fora**
- Metal fresado com textura mais rica.
- Números gravados no aro dos mostradores.
- Versão clara.

## Conferência (Chrome headless, CDP)
- **1366x768 e 1920x1080:** `scrollHeight` igual à altura da janela, sem nada cortado embaixo e sem barra horizontal na ficha.
- **390x844 com emulação móvel:** `scrollWidth` de 390 e os painéis empilhados.
- **Console:** limpo nas três medidas.
- **`data-pessoa`:** 8 na fila, 8 nas raias e 1 no cabeçalho da ficha.
- **`data-etapa`:** 5 mostradores e a Black List nos indicadores; 5 raias e a Black List no quadro.
- **Arrasto de Ana Prado até Em alerta**, com PointerEvent sintético:
  - o alvo ganhou `.mv-sobre` e a etapa atual mostrou "Já está aqui";
  - o diálogo abriu e a confirmação levou "Pedem decisão hoje" de 5 para 4;
  - o histórico ganhou "Em alerta: decisão de Raphael…" e o aviso apareceu com Desfazer;
  - o Desfazer voltou tudo ao estado anterior.
- **Busca "jard" + Enter:** abriu Ana Prado (`#caso=51877`); o voltar do navegador abriu Marcos Alves (`#caso=39004`).
- **Indicador Em acordo:** a fila mostrou "2 de 8", a raia ficou destacada e "Limpar filtros" apareceu.

## Defeitos conhecidos
- O arrasto foi testado com eventos sintéticos, e antes do último ajuste visual (CSS e o cartão das raias). Falta conferir com mouse real.
- Os quadros longos foram medidos sem GPU. Falta medir em máquina real.
- Em 1366x768, com a dica da primeira visita aberta, a raia "Chamados para conversar" rola por dentro. Depois de "Entendi", os cartões cabem.
- **Observação sobre o módulo, sem defeito:** `interacoes.js` troca `ETAPAS.find`, então `ETAPA(k)` não serve mais para saber se alguém está nas etapas.
