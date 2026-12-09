# Versão 10 · Território: análise e o que mudou

## Como funcionava (antes desta rodada)
- Página comprida: 5 cartões de pedido no topo, depois a carta com as regiões (etapas) e os alfinetes (pessoas), a prancheta à direita e a lista da etapa embaixo.
- Clicar num alfinete abria a ficha na prancheta; a carta dava um "voo" de 700 ms (escala 1 → 1,05 → 1 no mapa inteiro).
- Não havia como mover alguém: o botão "Mudar de etapa" não fazia nada.

## Problemas encontrados (com evidência no código antigo)
1. **Primeira tela demorava ~3 s:** `html.mov .rev{opacity:0}` + IntersectionObserver + contador de 800 ms. O conteúdo acima da dobra nascia invisível.
2. **Conteúdo se mexia com o cursor:** um laço `requestAnimationFrame` inclinava a carta (`rotateX/rotateY`), o botão principal era "magnético" e os cartões tinham brilho seguindo o mouse (`--mx/--my`).
3. **Prancheta acinzentada:** a folha usava `bx-papel.webp` com `multiply` sobre uma prancheta verde-escura.
4. **Transição pesada:** trocar de etapa redesenhava o mapa inteiro e animava o mapa todo; `aria-live` na lista lia a lista inteira a cada troca.
5. **Semântica errada:** `role="tablist"` com alfinetes (botões) dentro das abas.
6. **Alfinetes em 4 posições fixas:** com mais de 4 pessoas numa região, os alfinetes se sobrepunham.
7. **Texto inventado:** "Arquivo Oculto" não existe em `dados.js`.
8. **Navegação fraca:** sem busca, sem filtros, sem endereço do caso, sem atalhos e sem dica para quem chega.
9. **Armadilha do módulo:** `interacoes.js` faz `ETAPA("blacklist")` responder. Quem testava "é etapa?" com `ETAPA()` passaria a listar a Black List como etapa. Corrigido com `GRADE[k]`.

## O que foi aplicado
**Esqueleto da Black List (pedido do Raphael):** um painel de tela inteira (`100dvh`), sem coluna estreita.
- No topo: emblema, título e data à esquerda; busca, filtros e a ação principal à direita.
- Abaixo, uma linha de indicadores clicáveis: "Pedem decisão hoje", uma por etapa e a Black List.
- No meio, três colunas: fila de prioridade (rola por dentro), carta das etapas e prancheta sempre visível.
- Em 1920 o espaço a mais aparece: colunas maiores e regiões com descrição. Em 390, os painéis empilham e os indicadores rolam na horizontal.

**Lógica e navegação**
- A fila é o ponto de partida. Ela abre em "Pedem decisão hoje", em grupos por prioridade (Decidir agora, Tem prazo, Acompanhar, Sem pendência).
- Clicar num indicador ou numa região troca o que a fila mostra. Abrir um caso não mexe na fila, para não perder o lugar na triagem.
- **Mover:** arrastar um alfinete, um item da fila ou o cabeçalho da ficha até uma região ou um indicador. Todo o resto vem do `interacoes.js`: as regras do servidor, a janela, o desfazer e o histórico "por Raphael".
- **Sem mouse:** o botão "Mover para…" ou a tecla M. "Decidir o próximo passo" e "Revisar o caso" também abrem a janela.
- **Busca** (`/`) por nome, RE ou posto, sem diferenciar acentos. Escolhe com as setas e abre com Enter. Sem resultado, aparece: Nenhum caso com "termo".
- **Filtros** por prioridade e supervisor, com "Limpar filtros". A região mostra "2 de 3" enquanto há filtro.
- **Endereço do caso** (`#caso=RE`): voltar e avançar funcionam, e o link abre o caso direto.
- **Atalhos** (lista com `?`):
  - "Próximo caso" (N);
  - setas na fila trocam de pessoa;
  - Ctrl+Z desfaz enquanto o aviso aparece.
- Dica na primeira visita, que some com "Entendi" e não volta.
- Trilha na ficha: Ponto de Decisão › Etapa › Nome.
- Ações fixas no rodapé da ficha.

**Movimento**
- Nada se mexe com o cursor. O hover muda só elevação ou fundo (por opacidade, 140 ms) e o clique faz `scale(.98)`.
- O "voo" agora é uma moldura de mira com cantos que desliza até a região em 280 ms. O mapa fica parado.
- A troca da fila leva 100 ms saindo e 140 ms entrando.
- Abrir um caso transforma foto e nome em 320 ms (View Transitions), sem piscar a página.
- Os contadores interpolam do valor anterior.
- Com `prefers-reduced-motion`, tudo vira troca de opacidade.

**Material**
- **Carta:** papel com fibra e grão, régua no esquadro, marca de dobra e quadrícula fina.
- **Relevo:** curvas de nível finas, com as curvas mestras mais marcadas, e uma tinta leve no topo dos morros. Cada alfinete levanta o próprio morro, medido onde ele está.
- **Alfinetes:** cabeça com brilho, agulha metálica, sombra de contato na ponta e sombra projetada. A luz vem sempre de cima e da esquerda.
- **Prancheta:** madeira clara com veio, clipe de metal escovado com rebites e folha clara com pilha de folhas embaixo. Deixou de ficar acinzentada.
- **Black List:** área restrita hachurada.
- **Rosa dos ventos** detalhada, com o norte em laranja de sinalização.

## Sugestões de nível enterprise que ficaram de fora (e por quê)
1. **Prazo visível** ("faltam 3 dias para a revisão") e ordem por vencimento. Os dados não trazem o prazo como campo, só no texto.
2. **Concorrência:** dois coordenadores movendo o mesmo caso. Precisa de versão por caso no servidor (409 ao salvar).
3. **Permissão por destino:** por exemplo, só a coordenação geral envia para a Black List. Depende do perfil de acesso.
4. **Ações em lote:** por exemplo, encerrar vários acordos cumpridos de uma vez.
5. **Filtro salvo por usuário** e **visões salvas** ("meus supervisores").
6. **Indicadores de gestão:** tempo médio até a decisão e reincidência depois do acordo.
7. **Aviso ao supervisor** quando o caso muda de etapa.
8. **Zoom e arraste do mapa:** desnecessário com 6 regiões fixas.

## Conferência
- Chrome headless, 1366x768 e 1920x1080: cabe sem rolar a página e nada fica cortado embaixo. A fila e a ficha rolam por dentro.
- Em 390x844, conferido com emulação de celular (`cdp.mjs --mobile`). Sem ela, o Chrome headless força uma janela mais larga.
- Console sem erro da página. Só os avisos de fonte do modo headless e o favicon 404 do servidor.
- Marcação:
  - 14 elementos `data-pessoa`: 8 alfinetes, 5 itens da fila e o cabeçalho da ficha;
  - alvos `data-etapa`: cada etapa na região e no indicador, mais a Black List nos dois lugares.
- Arrastar de verdade (CDP), levando Carlos Ribeiro para Em alerta:
  1. a janela abriu e o motivo foi preenchido;
  2. ao confirmar, a etapa virou "alerta", o histórico ganhou "Em alerta: decisão de Raphael. ... Revisão em 06/01", os pedidos foram de 5 para 4 e o indicador de Em alerta foi de 1 para 2;
  3. Desfazer voltou tudo.

## Defeitos e limites conhecidos
- O aviso do módulo diz "Carlos Ribeiro foi para a etapa Em alerta." A RODADA3 pede "‹Nome› foi para ‹Etapa›." O texto está no `interacoes.js`.
- Em 1366x768 as regiões são estreitas: os alfinetes ficam um por linha. Com mais de 3 pessoas numa região, a área dos alfinetes rola por dentro.
- Algumas ações não fazem nada na prévia:
  - "Registrar conversa", "Gerar termo", "Antecipar a conversa" e "Cobrar o RH";
  - o indicador Black List só leva a mira até a área, não abre o arquivo.
- Ficaram sem conferir: a medição de quadros longos e a tela em 1024x768.
