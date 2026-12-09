# 12 · Fluxo Vivo: análise e o que foi aplicado

## Como funcionava antes
- Página vertical e centralizada (largura máxima de 1280px): número grande, faixa de boias, quadro de canais e, no fim, lista e ficha. Para decidir um caso era preciso rolar três telas.
- Nada mudava de etapa na tela: o botão "Mudar de etapa" não fazia nada e não havia arrastar.
- Movimento ligado ao cursor: ímã no botão principal, cena que inclinava com o mouse, brilho que seguia o ponteiro e cartões que subiam 2px no hover.
- Três camadas fixas de pontos e ondas atrás de todo o texto; gotas em SVG movidas a cada quadro, sem pausa fora da tela.
- Itens escondidos até a revelação ao rolar; contadores começando do zero.

## Problemas encontrados (com evidência)
1. Lógica: a fila de pedidos era uma cópia ordenada feita ao carregar (`PEDIDOS.slice()`), então não mostraria uma decisão tomada na tela.
2. Navegação: sem busca, sem filtro, sem endereço do caso; recarregar perdia o caso aberto; sem atalhos.
3. Fluidez: a troca de etapa esperava 120ms de saída para só depois desenhar a lista; a ficha piscava.
4. Visual: a seta de "Decidir o próximo passo" quebrava de linha; "Gerar termo" caía para outra linha; o canal principal passava por trás das comportas; o ícone de nascente parecia um olho.
5. Layout: verticalizado, diferente da Black List, que já é um painel de tela inteira.

## O que foi aplicado
- Painel de tela inteira (100dvh) no esqueleto da Black List: topo com emblema da comporta, título em aço, busca, filtro e "Mover para…"; indicadores clicáveis (Pedem decisão hoje, um por etapa com tanque de nível, Black List em preto com contorno duplo); três colunas: fila de prioridade com rolagem própria, fluxo no centro e ficha sempre visível à direita.
- Fluxo em duas colunas: caminho principal à esquerda (Chamados para conversar, Em acordo, Concluídos) e saídas à direita (Em alerta, Demitidos, Black List). As duas nascentes deságuam na primeira comporta.
- Água e metal: canais com margem, leito, água e reflexo pela mesma luz (de cima e da esquerda); comporta de aço escovado com rebites; eclusa cujo nível de água é a contagem; régua gravada (sulco escuro e borda clara); folha de metal que sobe quando a comporta está aberta e sobe toda quando uma pessoa é arrastada sobre ela.
- Partículas: um canvas e um laço rAF, só nos vãos entre as peças (nunca atrás de texto), pausados fora da tela, com a aba oculta e com movimento reduzido.
- Arrastar e soltar com `interacoes.js?v=3`: itens da fila e cabeçalho da ficha com `data-pessoa`; comportas, indicadores, entrada da Black List e uma doca de alvos (só em telas até 1100px) com `data-etapa`. A comporta que recebe faz uma ondulação; contadores interpolam do valor anterior.
- Navegação: busca por nome, RE ou posto com setas e Enter; filtro por prioridade ou supervisor, com "Limpar filtros" nos estados vazios; `#caso=RE` com voltar e avançar; setas na fila trocam de pessoa; atalhos `/`, `?`, `M`, `Esc`, `Ctrl+Z`; dica de primeira visita com "Entendi"; trilha "Ponto de Decisão › Etapa › Nome".
- Movimento: nada reage ao cursor fora do que é clicável (hover muda sombra e borda; pressionado `scale(.98)`). Troca de etapa: o que sai some em 120ms enquanto o novo entra em 200ms, com FLIP do módulo. Abrir caso: View Transitions na foto e no nome (320ms); sem a API, opacidade em 160ms.
- Ficha: ações fixas no rodapé em grade 2x2, então "Gerar termo" tem célula própria e a seta não quebra mais.
- Estado na fila em vez de cópia: tudo é redesenhado a partir de `PESSOAS`, `PEDIDOS` e `BLACK_LIST` quando o módulo avisa.

## Conferência (Chrome headless)
- 1366x768: página sem rolagem (altura 768) e quadro inteiro visível (489 de 489px). 1920x1080: idem (801 de 801px). Console limpo.
- 390x844: painéis empilhados, sem rolagem lateral.
- Arrastar Ana Prado até o indicador Em acordo, preencher e confirmar: contagem 2 para 3, pedidos 5 para 4, histórico "Acordo firmado com Raphael, prazo até 05/02…". Desfazer volta tudo.

## Ficou de fora, e por quê
1. Quadros longos: no headless sem GPU, 23 quadros passaram de 50ms durante arrastar e confirmar (maior: 489ms). Medir numa máquina real; se repetir, trocar a sombra larga do fantasma por uma camada pronta e pausar o canvas durante o arrasto.
2. No teste sintético a fila rolou sozinha durante o arrasto. Conferir com mouse real.
3. "Registrar conversa", "Gerar termo", "Antecipar a conversa" e "Cobrar o RH" só avisam que ficam para a versão do Jarvis: precisam de fluxo próprio no servidor.

## Sugestões de nível enterprise (próximas)
1. Prazo de decisão por caso (por exemplo, 48h para "Decidir agora"), com texto e cor, e ordenação da fila por prazo vencido.
2. Permissão por perfil: só a coordenação move para Demitidos e Black List; supervisor só registra conversa.
3. Trilha de auditoria imutável de cada movimento (quem, quando, motivo), com filtro por coordenador.
4. Decisão em lote para casos iguais e exportação da fila do dia.
5. Design: legenda do nível da água na primeira visita, modo de alto contraste e miniatura "antes e depois da conversa com o SAC" na ficha.
