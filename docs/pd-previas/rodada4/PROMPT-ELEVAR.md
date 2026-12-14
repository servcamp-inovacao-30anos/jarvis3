# Prompt — Elevar o Relevo (2C) e a Mesa de campo (2B) · 11/12/2026

O dono do produto achou as duas "lindas" e quer ELEVAR mais: gráficos mais ricos, interações que dão vida, acabamento de produto premiado. Ele aprovou TODOS os itens abaixo. Implemente todos, com o mesmo cuidado de acabamento exigido em `PROMPT-V2-POLIMENTO.md` (leia-o: o padrão de acabamento, as regras de trabalho e o uso obrigatório das skills continuam valendo) e respeitando `BRIEF.md`.

Você parte do SEU arquivo base (copie para o novo nome e evolua; não altere o base).

## A. Gráficos (os que existem, melhorados) — ambas
1. **Calendário de faltas**: dias da semana na lateral (seg–dom), meses no topo (estilo calendário de contribuições), tooltip acessível ao passar/focar no dia ("Sex 05/12 · Falta sem justificativa · Hospital São Lucas"), linha vertical marcando o dia do feedback/conversa/acordo, e uma frase automática embaixo ("3 faltas nos 30 dias antes do acordo e 1 depois").
2. **Antes × depois (novo)**: duas barras "30 dias antes" e "30 dias depois" da conversa/acordo/feedback, com seta e texto "melhorou/piorou/igual". Se não houver marco, explique por que não há comparação.
3. **Prazo do acordo**: anel de progresso (SVG) com "faltam N dias" no centro, cor que vai de verde → âmbar → terracota conforme se aproxima; cada falta durante o acordo é um tique no anel. Mesma linguagem para a revisão do alerta.
4. **Experiência 0→45→90**: régua com as duas "portas" desenhadas (dia 45 e 90), a pessoa como alfinete andando nela, faltas marcadas. Na gaveta Em experiência, um gráfico de enxame (beeswarm) com as 34 pessoas no seu dia do contrato, cor pela urgência, clicável, com a tabela continuando disponível.
5. **Números da diretoria**: mini linha de tendência (sparkline) das últimas 8 semanas ao lado de cada número (gere série plausível derivada do mock, marcada no código como `shortcut: série simulada na prévia`); clicar abre um painel com o gráfico maior, eixos legíveis e explicação em uma frase.
Use a skill `dataviz` antes de desenhar os gráficos (cores, marcas, tooltips, acessibilidade).

## B. Interações — ambas
6. **Abrir o caso com movimento**: o alfinete "voa" até a ficha e vira a foto (View Transitions API com fallback FLIP); ao fechar, volta.
7. **Mover com consequência visível**: as contagens das duas regiões animam (rolagem de dígitos) e o terreno/papel reage onde o alfinete pousou.
8. **Desfazer de verdade**: depois de mover/registrar, toast no rodapé "Movido para Em alerta · Desfazer" por 8s com barra de tempo; só então chama `salvar()`. Desfazer restaura o estado anterior sem gravar.
9. **Prévia ao passar o mouse/focar**: após ~500ms sobre um alfinete, cartão flutuante com foto, pedido, prazo e mini calendário; some ao sair; não aparece durante arraste; acessível por foco.
10. **Paleta de comandos (Ctrl+K)**: busca única — pessoas (abre o caso), filtros ("acordo vencendo", "experiência"), ações ("exportar planilha", "começar o dia"). Setas, Enter, Esc.
11. **Modo foco do dia**: botão "Começar o dia" percorre um a um os casos que pedem decisão, em tela ampla, com contador "3 de 8", ações direto ali, "Pular" e "Próximo"; ao zerar, tela "Tudo decidido hoje" bonita.

## C. Acabamento — ambas
12. **Fotos**: manter SEMPRE a silhueta (bx-sil-*) com moldura bonita. NUNCA trocar por iniciais do nome (decisão do dono do produto).
13. **Carregamento elegante**: esqueleto/papel "se desenhando" enquanto `carregar()` resolve (simule ~600ms na prévia).
14. **Som opcional**: cliques de papel/carimbo gerados via Web Audio (sem arquivos), DESLIGADO por padrão, chave no menu "?".
15. **Modo noturno**: alternância no topo (lembrar no localStorage, respeitar prefers-color-scheme na primeira vez). Na 2C: mapa noturno com linhas de relevo em luz suave; na 2B: mesa com luz de abajur (vinheta quente). Contraste AA nos dois modos.

## D. Específico — só da sua versão
**2C · Relevo** (base `v2c-relevo.html` → novo `v2c-relevo-plus.html`):
- Terreno vivo: quem pede decisão hoje levanta um morro mais alto no relevo; casos em dia deixam o terreno plano.
- Luz que muda com a hora: manhã luz quente do leste, tarde a sombra muda de lado (sutil; desliga com reduced-motion).
- Regiões sobem 2px com sombra crescendo ao passar o mouse (só regiões que aceitam ação).
- Barra fixa da ficha em vidro fosco real (backdrop-filter) com o relevo desfocado atrás.

**2B · Mesa de campo** (base `v2b-campo.html` → novo `v2b-campo-plus.html`):
- Prancheta virando as folhas ao trocar de aba (dobra suave).
- Carimbo "batendo" quando muda de etapa (leve tremor, tinta assentando).
- Gaveta desliza com leve balanço; fichas de cartolina em pé com abas coloridas pela urgência.
- Black List: ao soltar alguém, a pasta abre, a ficha entra e o cadeado fecha.
- CORRIGIR: etiquetas dos alfinetes cortadas no mapa quando a prancheta está aberta (hoje "Faltou de no…", "Descumpriu o…"): legíveis sem corte em 1366×768.

## Regras extras
- Tudo com prefers-reduced-motion respeitado e alternativa por teclado.
- Nenhuma animação acima de ~400ms (exceto a tela "Tudo decidido"); nada que atrase o trabalho.
- Zero erros no console; sem rolagem da página em 1366×768 e 1920×1080 (inclusive em modo noturno e modo foco); 390px empilha.
- Atualize `index.html` NÃO — o coordenador faz isso.
- Ao final, rode de novo design:design-critique e design:accessibility-review nas telas novas (modo foco, paleta, noturno, prévia flutuante, gráficos) e corrija.
- Resposta final: arquivo, o que entrou (por item A1…D), o que testou, limitações.
