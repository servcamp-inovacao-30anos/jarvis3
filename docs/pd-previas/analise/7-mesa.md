# 7 · Mesa do Investigador: análise

## O que é
Uma mesa de investigação à noite, num painel de tela inteira com o mesmo esqueleto da Black List: barra do topo, linha de indicadores e três colunas (fila de prioridade, quadro das etapas e ficha do caso). Madeira escura com veio, mata-borrão de feltro com cantos de couro, pastas pardas com fibra, fotos instantâneas presas com clipe, grampo, fita, carimbo por etapa e a gaveta de aço trancada da Black List. Uma luminária só, acima e à esquerda: toda sombra cai para baixo e para a direita.

## Esqueleto do painel
- Topo: emblema (pasta e lupa em latão), título, subtítulo com a data; à direita, busca, filtro de prioridade, filtro de supervisor, Atalhos e a ação principal "Mover para…".
- Indicadores: Pedem decisão hoje, uma ficha por etapa (contagem e há quantos dias está o caso mais antigo) e a Black List. Clicar filtra o quadro; clicar de novo volta a mostrar tudo. As fichas de etapa e a da Black List também recebem cartões.
- Centro: a fila "Pedem decisão hoje" à esquerda, com rolagem própria e as setas trocando de caso; o quadro no feltro, com uma pasta por etapa (raia) e a gaveta da Black List embaixo; a ficha à direita, sempre visível, com rolagem própria e as ações fixas no rodapé.
- 1366x768: tudo cabe sem rolar a página (altura 100dvh); fila, quadro e ficha rolam por dentro, com barra fina. 1920x1080: as colunas crescem por clamp() e as raias dividem a altura que sobra. Abaixo de 900 px os painéis empilham e a página rola.

## Decisões de design
- Cor nunca sozinha: prioridade sempre com o texto de TOM; etapa sempre pelo nome. Sem barra ou borda lateral colorida: destaque por fundo, selo com borda inteira, anel neutro e profundidade.
- Fontes do base.css: Oswald em títulos, nomes e números; Plus Jakarta Sans na leitura; Courier Prime em RE, datas e etiquetas datilografadas; Roboto Condensed em rótulos e botões. Números tabulares.
- Texturas procedurais (feTurbulence em data-URI); sob texto, a do papel fica abaixo de 6% de contraste. Texto escuro sobre papel creme e pardo, claro sobre a madeira e o aço, sempre AA.
- Nada se mexe com o cursor. Só o clicável responde: sombra mais alta e fundo mais claro por opacidade (140 ms) e escala 0,98 ao pressionar (80 ms). A luz desliza (280 ms) até o cartão clicável sob o ponteiro ou em foco e volta ao caso aberto; não segue o ponteiro livre.
- Movimento só em transform e opacity, com uma curva expo-out. Abrir caso usa elemento compartilhado (foto e nome, 320 ms); sem a API ou no celular, troca de opacidade em 160 ms. Contadores interpolam 500 ms a partir do número que estava na tela. Com movimento reduzido, só opacidade.
- Primeira tela pronta: nada acima da dobra começa invisível.

## Como a lógica funciona
- Arrastar: interacoes.js (v3) faz o trabalho; a versão marca e estiliza. Cartões com data-pessoa na fila, no quadro e na foto da ficha. Alvos com data-etapa: as cinco raias, as fichas de etapa e da Black List e a gaveta. Começa com 6 px (toque: segurar 300 ms); Esc cancela e o cartão volta voando.
- Durante o arrasto: espaço tracejado no lugar do cartão, alvos com contorno âmbar e o rótulo "Soltar para mover para ‹Etapa›" dentro do próprio alvo; a etapa atual mostra "Já está aqui".
- Regras (seção 4, as mesmas do servidor) ficam no módulo: motivo com 10 letras, acordo com combinado e prazo, bloqueio depois de uma renegociação, revisão do alerta, Não recontratar, apoio da Black List e de Concluídos.
- Depois de confirmar: o módulo muda os dados e chama aoMudar dentro do FLIP. A versão redesenha tudo; a ficha abre a pessoa movida com a linha nova do histórico destacada; o pedido sai da fila; os contadores interpolam; o endereço vira #caso=RE (o voltar do navegador retorna ao caso anterior). Quem vai para a Black List sai das etapas e a gaveta soma 1.
- Desfazer: botão no aviso por 8 segundos ou Ctrl+Z; tudo volta, inclusive o pedido do dia.
- Navegação: busca com / (setas e Enter), filtros com "Limpar filtros", #caso=RE com voltar e avançar, ? para atalhos, dica da primeira visita (localStorage), trilha "Ponto de Decisão › Etapa › Nome", M move o cartão em foco ou o caso aberto, Esc fecha a busca e depois o caso.

## Conferido
- Capturas em 1366x768, 1920x1080 e 390x844 (emulação de celular), console limpo nas três.
- Roteiro no Chrome headless (cdp.mjs): arrastei Carlos Ribeiro da fila até "Em alerta", preenchi o motivo e confirmei. Em alerta foi de 1 para 2, Chamados para conversar de 3 para 2, a fila de 5 para 4, a ficha abriu Carlos com a linha "Em alerta: decisão de Raphael… Revisão em 06/01" e o cartão apareceu na raia. Desfazer voltou tudo. Filtro por indicador e / para a busca funcionaram.
- Não conferido: quadros longos (PerformanceObserver), 1024x768, movimento reduzido, leitor de tela e toque real.

## Sugestões de nível enterprise
Aplicadas:
1. Painel único sem troca de página: fila, quadro e ficha lado a lado, como a Black List.
2. Indicadores que filtram e também recebem cartões: decidir sem rolar até a etapa.
3. Pedido de decisão sai da fila ao decidir, com desfazer e Ctrl+Z.
4. Endereço do caso na URL e histórico do navegador; caso compartilhável por link.
5. "Mais antigo há N dias" em cada etapa, para ver onde o caso está parado.

Ficaram de fora (e por quê):
1. Gravar no servidor (validarMovimento já existe em api/_pd_regras.js): a prévia não tem API; na versão final, a confirmação espera o servidor e o desfazer vira uma segunda chamada.
2. Registrar conversa e Gerar termo: na prévia mostram só uma nota; dependem do fluxo real do SAC.
3. Seleção de vários cartões e mover em lote: útil com dezenas de casos; com 8 não se justifica agora.
4. Prazo por etapa (aviso quando passar de N dias) e ordenação configurável: precisa da regra da coordenação.
5. Registro de quem viu e quem decidiu (auditoria) e permissões por papel: decisão do produto e do servidor.
6. Atualização ao vivo quando outra pessoa mover um caso: precisa de canal no servidor.

## Limites conhecidos
- Em 1366x768 as raias Em alerta e Demitidos ficam abaixo e o quadro rola por dentro; em 1920 tudo aparece.
- O texto "mais antigo: N dias" quebra em duas linhas nos indicadores em 1366.
- Ao trocar o filtro, os cartões que saem somem sem o esmaecimento de 120 ms (o FLIP do módulo anima os que ficam e os que entram).
- A luz passa por baixo dos papéis: ilumina o entorno do caso aberto e do cartão sob o ponteiro, sem clarear o texto.
- Esc com o caso aberto fecha a ficha; pode surpreender quem só queria tirar o foco.
- Chrome headless com --window-size=390 desenha a página com largura mínima maior e corta a captura; para celular use a emulação do cdp.mjs (--mobile).
