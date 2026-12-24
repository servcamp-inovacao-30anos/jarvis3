# Ajustes pedidos pelo dono do produto (14/12/2026) — gráficos e cartão flutuante

Ele olhou as versões elevadas (2C+ e 2B+) e apontou 5 problemas. Corrija TODOS no seu arquivo, sem mudar o resto. Princípio: **informativo antes de ilustrativo** — cada gráfico precisa deixar o coordenador tirar uma conclusão em 3 segundos, com datas e números escritos no próprio gráfico (rótulo direto), não escondidos em legenda. Use a skill `dataviz` antes de redesenhar. Silhuetas continuam (nunca iniciais).

## 1. Linha do tempo do caso (aba Resumo, abaixo do cartão de compromisso) — "parece ilustrativo, não informa"
Hoje: uma trilha com bolinhas e uma legenda embaixo. Refazer para responder "onde o caso está e o que vem":
- Eixo com marcas de mês/semana e datas legíveis.
- Fases como faixas rotuladas no próprio eixo: "Aguardando decisão (N dias)", "Em acordo · dia X de Y", "Prazo restante: N dias" — com a duração escrita.
- Cada evento rotulado direto no ponto (data + o que foi), alternando acima/abaixo para não colidir: Entrou, Conversa marcada, Acordo feito, Prazo, Revisão.
- Faltas como marcas com a data ao passar/focar, e contagem escrita por fase ("0 faltas durante o acordo · 1 antes").
- "Hoje" com a data.
- Frase-resumo em cima: ex. "Acordo no dia 15 de 60, sem faltas desde que foi feito. Prazo em 28/01 (faltam 48 dias)."
- Legenda só se ainda precisar.

## 2. Calendário de faltas ("Últimas 13 semanas") — "está errado, os meses se sobrepõem aos dias do mês atual"
O rótulo do mês fica sobre colunas que ainda são do mês anterior e os dias futuros/vazios confundem. Trocar por **3 mini calendários mensais de verdade** (ex.: out · nov · dez), lado a lado, cada um com o nome do mês, cabeçalho seg…dom e o NÚMERO do dia em cada célula; dias fora do mês em branco; dias futuros esmaecidos e claramente diferentes; hoje com anel; falta sem justificativa, abonada, medida e "depois de entrar no caso" como estados da célula (cor + forma, e o número continua legível). Tooltip/foco por dia. Mantenha a frase-resumo embaixo e a lista de faltas. Precisa caber na ficha em 1366×768 (se apertar, 2 meses + seta para ver o anterior).

## 3. Régua das portas (experiência 0→45→90) — "gostei, mas dá para deixar mais bonito e organizado"
Hoje os rótulos de baixo (Admissão 28/09, 45 dias 11/11, 90 dias 26/12) colidem com a linha de legenda, o alfinete "Hoje" fica solto e a legenda está espremida. Organizar:
- Duas faixas rotuladas no próprio trilho: "1º período (45 dias)" e "2º período (45 dias)", a cumprida preenchida, a atual com o restante claro.
- Portas bem desenhadas e alinhadas ao trilho, com a data e "dia 45 / dia 90" numa linha de rótulos própria, com espaço.
- Hoje: marcador preso ao trilho com "Hoje · dia 75 · faltam 15 dias para a porta".
- Faltas e medidas marcadas sobre o trilho na data.
- Legenda numa linha separada com respiro (ou eliminada com rótulo direto).

## 4. Cartão flutuante ao passar o mouse no nome/alfinete — "bonito, mas não consigo tirar conclusão; e some quando passo o mouse nele"
- BUG: o cartão some ao levar o mouse até ele. Ele precisa permanecer enquanto o ponteiro está no gatilho OU no cartão (ponte invisível entre os dois + atraso de ~250ms para fechar), em TODOS os gatilhos: alfinete do mapa, nome na tabela de experiência, ponto do gráfico. Teste movendo o mouse real devagar do nome até o cartão.
- Conteúdo objetivo, em linhas de "rótulo: valor": Etapa e desde quando (N dias); O que decidir (o pedido, em palavras claras); Prazo/porta com data e "faltam N dias"; Faltas: N nos últimos 30 dias × N nos 30 anteriores (com seta melhorou/piorou); Última falta: data; Medidas: N (última: tipo e data); Posto · Supervisor. Para experiência: dia X de 90, próxima porta e data. Um botão "Abrir ficha". Sem mini gráfico decorativo que não informa.

## 5. "Dia do contrato de cada pessoa" (gráfico de pontos na gaveta Em experiência) — "confuso, melhorar a estética"
Pontos empilhados sem nome não informam. Refazer como:
- Eixo 0→90 com as duas portas (45 e 90) e uma faixa sombreada "Janela de decisão" nos 10 dias antes de cada porta (35–45 e 80–90), rotulada.
- Pessoas agrupadas em colunas de 5 dias, empilhadas como quadradinhos (sem sobreposição), cor pela situação (texto da legenda com a CONTAGEM de cada cor).
- Rótulo direto: quem está dentro das janelas de decisão aparece com o primeiro nome ao lado/acima; os demais mostram o nome no cartão flutuante (item 4).
- Frase-resumo acima: ex. "4 pessoas chegam à porta dos 45 dias nos próximos 10 dias (2 com faltas). 3 chegam à porta dos 90."
- Clicar abre a ficha; teclado navega.

## Regras
- Mexa só no seu arquivo. Sem commit. Aba SUA no navegador embutido (tabs_create; nunca preview_start). Servidor em http://localhost:8767 (se cair: `python -m http.server 8767` na raiz do worktree, em segundo plano).
- Confira em 1366×768 e 1920×1080 (sem rolagem da página, nada sobreposto, nada cortado), modo dia e noite, e 390px. Zero erros no console. Faça zoom nos 5 componentes para conferir colisões de texto.
- Rode design:design-critique nos 5 componentes e corrija.
- Salve ao fim de cada item.
- Resposta: o que mudou em cada item 1–5, o que testou, limitações.
