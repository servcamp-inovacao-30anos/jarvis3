# Rodada 3: Ponto de Decisão (7 nova; 8 e 10 melhoradas)

Complementa o `PROMPT-DESIGN.md`. Onde as duas divergirem, **vale esta**.

## 0. O que o Raphael pediu
- Fazer a 7 (Mesa do Investigador).
- Ele gostou da **10 (Território)** e da **8 (Central de Comando)**: melhorar as duas.
- Fazer uma análise aprofundada da lógica de funcionamento de cada versão, com sugestões de nível enterprise e de design, e aplicar.
- **A fluidez e as transições não estão boas.**
- **Nenhum botão ou cartão se mexe com o cursor.** O mouse só provoca reação no que é clicável.
- **Arrastar os cartões das pessoas de uma etapa para outra, livremente.**
- A navegação tem que ser extremamente profissional, fácil, didática e intuitiva, sem complicação.
- **O principal:** beleza e riqueza de detalhes ímpares, hiper-realistas, e usabilidade com lógica, para a coordenação conseguir gerir e decidir.

## 1. Continua valendo do PROMPT-DESIGN.md
Valem as seções 2 a 5, 7, 8, 9 e 10 e a direção da versão na seção 12.

**Fica proibido** o que a seção 6 pedia sobre o ponteiro:
- parallax de ponteiro em conteúdo;
- inclinação;
- botão magnético;
- brilho que segue o mouse.

## 2. Movimento e fluidez (obrigatório)
1. **Nada que é conteúdo se mexe acompanhando o ponteiro.** Conteúdo é: cartão, botão, painel, ficha, alfinete, mostrador, região, mapa. O cenário puramente decorativo pode ter, no máximo, parallax de **rolagem**.
2. **Reação ao mouse só no clicável:**
   - hover: muda elevação, fundo ou borda inteira, em 120–160ms;
   - pressionado: `scale(.98)` por 80ms;
   - cursor: `pointer` no clicável e `grab`/`grabbing` em quem se arrasta;
   - o que não é clicável não reage.
3. **A primeira tela aparece pronta.** Nada acima da dobra começa invisível. Revelação ao rolar só abaixo da dobra, com no máximo 280ms, escalonamento de no máximo 30ms e até 6 itens.
4. **Trocar de etapa leva no máximo 240ms.** O que sai some em 120ms (opacidade) e o que entra aparece em 200ms. O que continua na tela se reposiciona com **FLIP** (WAAPI `element.animate`), sem piscar.
5. **Abrir e fechar caso** usa elemento compartilhado (View Transitions API):
   - `view-transition-name` só no cartão clicado e na ficha (foto e nome), e removido logo depois;
   - até 320ms, com curva expo-out;
   - sem flash branco;
   - sem a API: troca de opacidade em 160ms.
6. **Contadores** mudam por interpolação (400–600ms) quando alguém é movido, sem voltar do zero.
7. **Anima só `transform` e `opacity`.** Nunca width, height, top ou left. `will-change` só durante a animação ou o arrasto.
8. **Movimento como token:** uma curva principal e uma família de durações por versão. Sem quique exagerado.
9. **Meta de fluidez:** nenhum quadro longo (mais de 50ms) ao trocar de etapa, abrir caso ou arrastar. Meça no teste (seção 8).
10. Com `prefers-reduced-motion`, tudo vira troca de opacidade curta, e o arrasto continua funcionando sem a inclinação.

## 3. Arrastar e soltar (obrigatório)
O módulo compartilhado `docs/pd-previas/interacoes.js` faz o trabalho pesado. As versões só integram: marcam os elementos, chamam o módulo e dão o estilo.

1. **O que se arrasta e onde se solta.** Pega o cartão de uma pessoa (`[data-pessoa="RE"]`), onde quer que ele apareça: lista da etapa, mapa, faixa de pedidos ou ficha. Solta em qualquer elemento que representa uma etapa (`[data-etapa="convocacao|acordo|concluido|alerta|desligado|blacklist"]`): aba, mostrador, região do mapa, coluna ou a entrada da Black List.
2. **Quando começa.** Depois de **6px** de movimento; no toque, segurando **300ms**. Um clique sem movimento continua abrindo o caso.
3. **Durante o arrasto:**
   - o cartão "sai da mesa": sombra mais alta, `scale(1.03)` e uma leve inclinação pela velocidade (no máximo 3°), que volta a 0 quando para;
   - no lugar dele fica um espaço tracejado neutro;
   - cada etapa vira alvo com o rótulo **"Soltar para mover para ‹Etapa›"**;
   - a etapa atual da pessoa mostra **"Já está aqui"**;
   - a página rola sozinha perto das bordas;
   - **Esc** cancela, e o cartão volta voando para o lugar.
4. **Ao soltar** abre o diálogo **"Mover ‹Nome› para ‹Etapa›"**, com o que a regra pede (seção 4).
   - **Cancelar:** o cartão volta.
   - **Confirmar:** o cartão voa para a nova etapa (FLIP), os contadores mudam e a ficha e o histórico ganham a linha nova. Aparece o aviso **"‹Nome› foi para ‹Etapa›."**, com **Desfazer** por 8 segundos.
5. **Sem mouse (obrigatório):** o botão **"Mover para…"** na ficha, ou a tecla **M** com o cartão em foco, abre o mesmo diálogo com a escolha da etapa.
6. **Leitor de tela:** cada passo é anunciado em `aria-live`.

## 4. Regras do movimento
São as mesmas do servidor (`api/_pd_regras.js`, `validarMovimento`).

| Para onde | O que o diálogo pede | Bloqueio ou erro |
|---|---|---|
| Qualquer etapa | **Motivo**, com pelo menos 10 letras | "Escreva o motivo (pelo menos 10 letras)." |
| A mesma etapa (exceto Em acordo e Em alerta) | Nada: não abre o diálogo | O cartão volta, com o aviso "‹Nome› já está em ‹Etapa›." |
| Em acordo | **O que foi combinado** (mínimo 5 letras) e **Prazo** (data futura, sugestão de hoje + 60 = 05/02/2027) | Se a pessoa já teve 2 acordos (acordo + 1 renegociação): "Já houve uma renegociação. Agora é decidir: Em alerta, Demitidos ou Black List.", com esses 3 destinos como botões |
| Em alerta | **Data de revisão** (futura, sugestão de hoje + 30) | "Escolha a data de revisão do alerta (data futura)." |
| Demitidos | Caixa **Não recontratar** e o apoio "A demissão fica como decidida até aparecer na planilha do RH." | — |
| Black List | O apoio "Entra no arquivo restrito: não recontratar. Sai do Ponto de Decisão." | — |
| Concluídos | O apoio "Encerra o caso. O histórico continua guardado." | — |
| Chamados para conversar | Só o motivo | — |

**Acordos anteriores:** contam as linhas de `linha` que começam com "Acordo firmado" ou "Acordo renegociado".

**Depois de mover:**
- o pedido do dia dessa pessoa sai de "Pedem decisão hoje", porque a decisão foi tomada;
- "desde" vira 07/12 e "dias" vira 0;
- a situação e o histórico ganham a linha do que foi decidido, com "por Raphael";
- quem vai para a Black List sai das etapas, e o total da Black List sobe 1.

## 5. Navegação de nível enterprise (o mínimo; a análise pode acrescentar)
- **Busca** por nome, RE ou posto (atalho `/`), com resultados navegáveis pelas setas e Enter para abrir.
- **Filtros** por prioridade e por supervisor, com "Limpar filtros".
- **Endereço do caso na URL** (`#caso=RE`): voltar e avançar do navegador funcionam, e o link abre o caso.
- **Atalhos:**
  - `/` busca;
  - `Esc` fecha;
  - `M` move;
  - `?` mostra a lista de atalhos.
- **Dica didática na primeira visita:** "Arraste o cartão de uma pessoa até uma etapa para mover. Ou abra o caso e use Mover para…". Fecha com **Entendi** e não volta (localStorage).
- **Trilha na ficha:** "Ponto de Decisão › ‹Etapa› › ‹Nome›".
- **Ações da ficha sempre à vista**, num rodapé fixo da ficha.
- **Estados:**
  - vazio: "Ninguém nesta etapa.";
  - busca sem resultado: "Nenhum caso com ‹termo›.";
  - erro de validação junto do campo.

## 6. Detalhe hiper-realista
- **Luz:** uma fonte por cena, de cima e um pouco da esquerda. Toda sombra obedece a ela, com três partes: contato (curta e escura), ambiente (larga e suave) e oclusão no encontro de objetos.
- **Materiais** com textura procedural em SVG (`feTurbulence` em data-URI), não imagem: papel com fibra, madeira com veio, vidro com reflexo na borda de cima, metal escovado com faixa de brilho, tinta de carimbo com falhas.
- **Objetos físicos:** bisel de 1px, claro em cima e escuro embaixo.
- **Tipografia:**
  - tracking ótico por tamanho;
  - números tabulares;
  - travessão e aspas corretos;
  - contraste AA mesmo sobre textura (a textura fica abaixo de 6% de contraste debaixo de texto).
- **Micro-detalhes que contam a história:** grampo, furo de fichário, marca de dobra, etiqueta datilografada, régua com marcações, coordenadas.
- **Nenhum detalhe atrapalha a leitura.**

## 7. Escopo por versão
- **7 · Mesa do Investigador** (nova). Segue o `PROMPT-DESIGN.md` (direção 7) e esta rodada.
  - A luz da luminária ilumina o caso aberto e **desliza até o cartão clicável sob o ponteiro**. Ela não segue o ponteiro livre.
  - Os objetos da mesa **não se mexem** com o mouse.
- **8 · Central de Comando** (melhorar e manter a identidade: mostradores, vidro fumê, colchetes de mira).
  - Mostradores, colunas e Black List viram alvos de soltar.
  - Aplicar a análise e esta rodada.
- **10 · Território** (melhorar e manter a identidade: carta topográfica, regiões, alfinetes, prancheta).
  - Alfinetes e cartões são arrastáveis entre regiões.
  - A prancheta deixa de ficar acinzentada.
  - A carta não inclina com o mouse.
  - A primeira tela aparece sem esperar animação.

## 8. Como testar (obrigatório)
- **Chrome headless controlado pelo script do núcleo:** arrastar uma pessoa para outra etapa, preencher e confirmar o diálogo, conferir contagem, pedidos e histórico, e desfazer.
- **Também:** trocar de etapa, abrir caso, buscar e voltar pelo histórico do navegador.
- **Screenshots** no meio do arrasto e depois.
- **Quadros longos medidos** (`PerformanceObserver` com `long-animation-frame` ou `longtask`).
- **Console limpo** em 1366×900, 1024×768 e 390×844.

## 9. Interface do módulo `interacoes.js` (fixa: o módulo e as versões são feitos em paralelo contra ela)
```html
<script src="dados.js"></script>
<script src="interacoes.js"></script>  <!-- define window.PD_MOVER -->
<script>/* a versão */</script>
```
- `PD_MOVER.iniciar({ usuario: "Raphael", aoMudar: function (ev) { render(); } })`
  - `ev = { tipo: "mover" | "desfazer", pessoa, de, para }`.
  - Antes de chamar `aoMudar`, o módulo **já atualizou** `PESSOAS`, `PEDIDOS` (no próprio array) e `BLACK_LIST.total`.
  - O módulo embrulha a chamada em FLIP: mede `[data-pessoa]` e `[data-flip]` antes, chama `aoMudar` e anima de onde estavam para onde ficaram. O cartão movido sai do ponto em que foi solto.
- `PD_MOVER.abrirMover(re, para?)`: abre o diálogo. Sem `para`, mostra a escolha da etapa.
- `PD_MOVER.validar(pessoa, para, dados)` devolve `{ ok: true }` ou `{ erro, campo }`, com as regras da seção 4.
- `PD_MOVER.flip(fn)`: mede, roda `fn()` (que re-renderiza) e anima as diferenças. Use ao trocar de etapa, filtrar ou reordenar.
- `PD_MOVER.anunciar(texto)`: escreve em `aria-live`.

**Marcação:**
- **Arrastável:** qualquer elemento com `data-pessoa="RE"`. Pode ser um `<button>`; clique sem arrastar continua sendo clique.
- **Alvo:** qualquer elemento com `data-etapa="convocacao|acordo|concluido|alerta|desligado|blacklist"`. Pode haver vários alvos para a mesma etapa.
- **Não inicia arrasto a partir de:** `input`, `textarea`, `select`, `a`, `[data-sem-arrasto]`, nem de botões dentro do cartão (só do próprio cartão).

**Classes que o módulo aplica (a versão estiliza):**
- `html.mv-arrastando` enquanto arrasta.
- `.mv-fantasma`: cópia que segue o ponteiro, fixa e com `pointer-events: none`.
- `.mv-origem`: o cartão original, que vira espaço reservado.
- `.mv-alvo` em todo alvo; `.mv-sobre` no alvo sob o ponteiro; `.mv-aqui` na etapa atual da pessoa.
- `data-mv-rotulo` no alvo, com "Soltar para mover para ‹Etapa›" ou "Já está aqui" (para usar em `::after`).
- Diálogo:
  - `dialog.mv-dialogo` contém `.mv-cab` (`.mv-titulo`, `.mv-pessoa`, `.mv-de-para`), `.mv-corpo` e `.mv-acoes`;
  - `.mv-corpo` contém `.mv-destinos`, `.mv-campo`, `.mv-rotulo`, `.mv-ajuda`, `.mv-erro` e `.mv-apoio`;
  - `.mv-acoes` contém `.mv-bt` e `.mv-bt-pri`.
- Aviso com desfazer: `.mv-aviso` com o botão `.mv-desfazer`.

**Variáveis CSS** que o módulo lê (todas com valor padrão): `--mv-fundo`, `--mv-texto`, `--mv-texto-2`, `--mv-linha`, `--mv-acento`, `--mv-acento-texto`, `--mv-erro`, `--mv-raio`, `--mv-sombra`, `--mv-sombra-arrasto`, `--mv-fonte`, `--mv-fonte-titulo`, `--mv-duracao`, `--mv-curva`.

**Teclas do módulo:** `M` (com o cartão em foco) abre o diálogo; `Esc` cancela o arrasto ou fecha o diálogo.

**Textos do histórico depois de mover** (neutros, sem gênero):

| Destino | Texto |
|---|---|
| Em acordo | "Acordo firmado com Raphael, prazo até dd/mm: ‹combinado›" ("renegociado" se já houve acordo) |
| Em alerta | "Em alerta: decisão de Raphael. ‹motivo›. Revisão em dd/mm" |
| Demitidos | "Demissão decidida por Raphael: ‹motivo›" (mais ". Não recontratar" se marcado) |
| Black List | "Black List: decisão de Raphael. ‹motivo›" |
| Concluídos | "Caso encerrado por Raphael: ‹motivo›" |
| Chamados para conversar | "Chamados para conversar: decisão de Raphael. ‹motivo›" |

`situacao` é reescrita no mesmo tom.

## 10. Ferramenta de teste `cdp-teste.mjs` (no rascunho, feita pelo agente do núcleo)
Comando: `node cdp-teste.mjs <url> <roteiro.json> [pasta-de-saída]`. Sem dependências: usa o `WebSocket` e o `fetch` do Node 26 e o Chrome headless com `--remote-debugging-port`.

O roteiro é uma lista de passos:
- `{ "tamanho": [1366, 900] }`
- `{ "esperar": 500 }`
- `{ "foto": "nome" }`
- `{ "clicar": "seletor" }`
- `{ "arrastar": ["seletorDe", "seletorPara"], "passos": 24, "fotoNoMeio": "nome" }`
- `{ "teclar": "Escape" }`
- `{ "digitar": ["seletor", "texto"] }`
- `{ "avaliar": "expressão JS" }`

Imprime um JSON com `{ erros, quadrosLongos, avaliacoes, fotos }`, em que `erros` reúne console e exceções.
