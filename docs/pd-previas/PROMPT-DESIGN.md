# Prompt mestre: Ponto de Decisão, versões 7 a 12

> Para usar com qualquer IA ou com um designer. Cada versão segue este prompt inteiro mais **uma** das direções da seção 12.

---

## 1. Seu papel

Você é designer de sistemas e desenvolvedor front-end sênior, com mais de 30 anos de experiência. Você já desenhou design systems inteiros: tokens, componentes, documentação e coreografia de movimento. Domina tipografia, cor, profundidade, motion design, acessibilidade e desempenho no navegador.

Trabalhe como quem assina a peça. Cada pixel, cada milissegundo de animação e cada palavra precisa de um motivo. O que separa o comum do profissional são os detalhes: alinhamento ótico, ritmo vertical, sombras em camadas, estados de foco, números que não "dançam", animações que somem quando atrapalham.

**Entrega:** uma tela completa, funcional e bonita, num único arquivo HTML. Ela precisa ter um design system próprio, documentado dentro da própria tela, e efeitos de profundidade (parallax) e interações visuais que ajudem a entender, não só a enfeitar.

---

## 2. O produto

- **Jarvis** é o sistema interno do Grupo ServCamp, empresa de terceirização (vigilância, limpeza, portaria, recepção).
- O **Feedback de Faltas** é o módulo em que o SAC fala com quem está faltando.
- O **Ponto de Decisão** é o submódulo da coordenação (Raphael, Jussilene e João). Ali eles decidem o que fazer com quem o SAC não conseguiu resolver.

### Como alguém entra (automático, só duas maneiras)
1. **Não retornou as mensagens do SAC**: recebeu 2 mensagens pedindo contato e não ligou.
2. **Voltou a faltar depois de conversar com o SAC**: fez o feedback e faltou de novo dentro dos 30 dias de acompanhamento.

### O caminho do caso
**Chamados para conversar → Em acordo → Concluídos**

A qualquer momento, a coordenação pode mandar a pessoa para uma das saídas:
- **Em alerta**: contrato de experiência ou situação pontual.
- **Demitidos**
- **Black List**: já existe, com identidade própria ("Arquivo Oculto"). **Não duplique.** Mostre só a entrada para ela, com o total, a descrição e o botão "Abrir a Black List".

### Quem vai ler
O leitor mais crítico é o **diretor**, que nunca viu essa tela. Em **5 segundos** ele precisa entender:
- quantos casos pedem decisão hoje;
- quem são essas pessoas;
- o que aconteceu com cada uma;
- o que fazer.

Se ele precisar perguntar "o que é isso?", a tela falhou.

### Tom
É sério: são decisões sobre o emprego de pessoas. A identidade é lúdica e sutil, ligada à Black List (arquivo, investigação, dossiê). **O lúdico fica na forma, nunca na linguagem.** Nada de piada com a pessoa, nada de "na geladeira" ou "fritando".

---

## 3. Dados e textos (fixos, já prontos)

O arquivo `docs/pd-previas/dados.js` define globais. Use-os. **Não reescreva os textos que vêm deles.**

| Global | O que é |
|---|---|
| `HOJE` | `"07/12/2026"` |
| `ETAPAS` | `[{k, nome, curto, desc}]`, nesta ordem: convocacao "Chamados para conversar", acordo "Em acordo", concluido "Concluídos", alerta "Em alerta", desligado "Demitidos" |
| `BLACK_LIST` | `{nome, desc, total}` |
| `ENTRADAS` | `{sem_retorno, feedback}`: as duas formas de entrada, por extenso |
| `PESSOAS` | 8 pessoas inventadas, com: `re, nome, s` (silhueta), `cargo, posto, sup, etapa, desde, dias, entrada, entradaTexto, situacao, experiencia?, faltas, resumoFaltas, medidas, pedido` (`{tom, titulo, detalhe, acao}` ou `null`) e `linha` (histórico) |
| `PEDIDOS` | as pessoas que pedem decisão hoje (`pedido` não nulo), 5 no total |
| `TOM` | `{urgente: "Decidir agora", prazo: "Tem prazo", rotina: "Acompanhar"}`, os selos de prioridade |
| `FOTO(s)` | caminho da silhueta: `../../assets/ligacoes/bx-sil-<s>.webp` |
| `ETAPA(k)`, `porEtapa(k)`, `esc(s)` | ajudas |
| `casoHTML(p)` | HTML do conteúdo do caso (ver abaixo) |
| `acoesHTML(p)` | botões de ação: o principal (`pedido.acao`), mais "Registrar conversa", "Mudar de etapa" e "Gerar termo" |

### O que `casoHTML(p)` gera
São estas classes, e você estiliza todas:
- `section.c-bloco.c-por`: por que está aqui;
- `section.c-bloco.c-sit`: situação agora, com `p.c-exp` opcional para a experiência;
- `section.c-bloco.c-pede.c-urgente|c-prazo|c-rotina`: precisa de decisão;
- `section.c-bloco.c-faltas`: `ol > li.f-antes|f-depois|f-aguardando|f-abonada|f-conversa`, com `span.f-d` (data) e `span.f-t` (texto), mais `p.c-res`;
- `section.c-bloco.c-hist`: `ol > li`, com `span.h-d` (data) e `span`.

`acoesHTML(p)` gera `div.c-acoes` com `button.c-bt`, e o principal recebe também `.c-pri`.

**Use as duas funções para o conteúdo do caso.** Assim as 12 versões falam exatamente a mesma coisa e só muda a forma. Você pode envolver o resultado, reordenar visualmente com CSS e decorar.

`docs/pd-previas/base.css` carrega as fontes do Jarvis (**Oswald, Courier Prime, Roboto Condensed, Plus Jakarta Sans**), um reset, o foco visível e o corte de animação para quem pede movimento reduzido. Inclua-o antes do seu CSS.

---

## 4. Regras inegociáveis

1. **Sem emoji**, em nenhum lugar (texto, ícone, pseudo-elemento).
2. **Sem barra ou borda colorida de destaque na lateral** de cartões, linhas ou blocos: nada de `border-left: 4px solid vermelho`. Para dar destaque, use fundo, selo com texto, peso tipográfico, profundidade ou borda inteira neutra.
3. **Cor nunca sozinha.** Toda prioridade aparece também como texto (`TOM`), e toda etapa aparece pelo nome.
4. **Linguagem objetiva**, em português do Brasil: uma palavra por coisa, sem sigla e sem jargão do sistema.
   - Os termos de etapa são exatamente os de `ETAPAS`.
   - Textos novos (rótulos, estados vazios, dicas) seguem o padrão "o que aconteceu + o que fazer".
   - Proibido: "Desligamento sem D", "Faltou após feedback", "Sob vigilância", "Antes × depois 3 × 1", "Pipeline", "Lead", "Ticket", "Status".
5. **Nada externo.** Sem CDN, sem Google Fonts, sem bibliotecas.
   - Fontes: só as do `base.css`, mais Georgia do sistema se a direção pedir serifa.
   - Imagens: só `FOTO(s)` e `../../assets/ligacoes/bx-papel.webp`.
   - Todo o resto é CSS e SVG desenhados por você.
6. **Um arquivo só:** `docs/pd-previas/<n>-<nome>.html`, com CSS e JS embutidos. Não altere `dados.js`, `base.css` nem outras versões.
7. **Sem erro no console.** Funciona servido em `http://localhost:8767/docs/pd-previas/<arquivo>`.
8. **Black List** é só a entrada, não uma lista de pessoas.

---

## 5. Design system (obrigatório e visível)

### 5.1 Tokens em três camadas, como propriedades CSS em `:root`
1. **Primitivos:** a paleta crua.
   - Um neutro com 10 a 12 passos (`--n-0` a `--n-1000`).
   - Uma cor de marca ou acento com 6 a 9 passos.
   - As cores de prioridade: urgente, prazo, rotina e sem pendência.
2. **Semânticos:** o significado. `--sup-fundo`, `--sup-1/2/3` (superfícies por profundidade), `--txt-1/2/3`, `--linha`, `--acento`, `--foco`, `--urgente`, `--urgente-fundo`, `--prazo`, `--prazo-fundo`, `--rotina`, `--rotina-fundo`.
3. **De componente:** onde fizer sentido. Por exemplo `--cartao-sombra`, `--botao-altura`, `--ficha-largura`.

Os componentes **só** usam os tokens semânticos e os de componente, nunca o valor cru.

### 5.2 Tipografia
- Escala modular declarada (por exemplo, razão 1.25), com tokens `--fs-legenda`, `--fs-corpo`, `--fs-sub`, `--fs-h3`, `--fs-h2`, `--fs-h1` e `--fs-display`.
- Títulos grandes usam `clamp()`.
- Altura de linha por tamanho: texto corrido 1.5–1.6, títulos 1.05–1.2.
- Espaçamento entre letras por tamanho: caixa alta e títulos pequenos com +0.06 a +0.14em; display com tracking negativo leve.
- `font-variant-numeric: tabular-nums` em datas, contadores e RE.
- `text-wrap: balance` em títulos e `text-wrap: pretty` em parágrafos.
- Uma fonte para títulos e uma para leitura. Uma terceira (monoespaçada, Courier Prime) só para dados de arquivo, se a direção pedir.
- Corpo com no mínimo 15px, legendas com no mínimo 12px.

### 5.3 Espaço
Base de 4px, com a escala `--e-1`=4, `--e-2`=8, `--e-3`=12, `--e-4`=16, `--e-5`=24, `--e-6`=32, `--e-7`=48, `--e-8`=64, `--e-9`=96. Todo `margin`, `padding` e `gap` sai da escala.

### 5.4 Forma
- Raios: `--r-1` (pequeno), `--r-2`, `--r-3` e `--r-pilula`, um sistema coerente.
- Linhas finas de 1px com transparência (a "hairline").

### 5.5 Elevação
Cinco níveis, `--sombra-0` a `--sombra-4`. Cada um tem **duas ou três sombras em camadas**: ambiente (larga, suave), de contato (curta, escura) e, em materiais, um brilho interno de 1px no topo. A elevação acompanha a interação: o elemento sobe de nível no hover e desce no clique.

### 5.6 Movimento
- Durações: `--t-instante` 80ms, `--t-rapido` 160ms, `--t-base` 240ms, `--t-lento` 420ms, `--t-cena` 700ms.
- Curvas: `--c-saida` `cubic-bezier(.16,1,.3,1)` (expo out), `--c-entrada-saida` `cubic-bezier(.65,0,.35,1)`, `--c-mola` `cubic-bezier(.34,1.4,.64,1)` (usar pouco).
- Coreografia:
  - o que entra vem da profundidade (opacidade mais um leve deslocamento ou escala), nunca de longe;
  - o escalonamento entre itens é de 40 a 60ms, com no máximo 8 itens escalonados;
  - quem sai some mais rápido do que quem entra.

### 5.7 Componentes obrigatórios (com todos os estados)
Repouso, hover, pressionado, foco, selecionado e desabilitado, quando o estado se aplica.

1. **Cabeçalho:** marca "PONTO DE DECISÃO", subtítulo de uma linha e "Hoje 07/12/2026".
2. **Faixa "Pedem decisão hoje"**, com a contagem. Cada cartão de pedido traz: foto, nome, cargo · posto, selo `TOM`, `titulo`, `detalhe` e a ação (`acao` mais seta).
3. **Seletor de etapas**, com nome, contagem e descrição (`desc`) de cada etapa. Deixe claro o caminho do caso (as três primeiras) e as saídas.
4. **Entrada da Black List**, fechada: total, descrição e o botão "Abrir a Black List".
5. **Item de pessoa** na lista da etapa: nome, motivo da entrada ou pedido, e dias na etapa.
6. **Ficha do caso**, com:
   - foto, nome, cargo · posto, "Supervisor: … · RE …" e a etiqueta "‹Etapa› desde ‹data›";
   - depois `casoHTML(p)` e `acoesHTML(p)`.
7. **Botões:** primário, secundário e fantasma, com altura mínima de 40px.
8. **Selo de prioridade** (`TOM`) e **etiqueta de etapa**.
9. **Estado vazio:** "Ninguém nesta etapa."
10. **Painel "Sistema de design"**, explicado a seguir.

### 5.8 Painel "Sistema de design"
Um botão discreto no rodapé, "Sistema de design", abre um painel num `<dialog>`: Esc fecha e o foco volta ao botão. O painel mostra o sistema **lendo os próprios tokens** com `getComputedStyle(document.documentElement)`, e não com valores repetidos à mão:
- a paleta (primitivos e semânticos, com nome e valor);
- a escala tipográfica (nome, tamanho e exemplo);
- a escala de espaço (barras proporcionais);
- os raios;
- as 5 elevações (cartões de exemplo);
- as curvas de movimento (uma bolinha que percorre a curva ao passar o mouse);
- os componentes em todos os estados: botões, selos, cartão de pedido e item de pessoa.

É a "ficha técnica" da versão, para o Raphael aprovar sabendo o que está aprovando.

---

## 6. Profundidade, parallax e interações

O objetivo é dar a sensação de um ambiente com profundidade real, em que o importante fica na frente. **O movimento serve à leitura.** Texto que está sendo lido não se mexe.

### 6.1 Modelo de profundidade
Declare as camadas, cada uma com o seu fator de velocidade:

| Camada | Profundidade | Fator |
|---|---|---|
| Fundo | −3 | 0.05–0.1 |
| Cenário | −2 | 0.15–0.25 |
| Plano médio | −1 | 0.3–0.4 |
| Conteúdo | 0 | 0, rola normal |
| Flutuante (pedidos em destaque, fichas abertas) | +1 | — |

### 6.2 Parallax de rolagem (obrigatório)
- No mínimo **3 camadas** decorativas se movendo em velocidades diferentes.
- Implemente com **CSS scroll-driven animations** (`animation-timeline: scroll()` ou `view()`) dentro de `@supports (animation-timeline: scroll())`.
- Em navegador sem suporte, use um laço único de `requestAnimationFrame`, alimentado por um `scroll` passivo.
- Mexa só em `transform: translate3d(...)` e `opacity`.

### 6.3 Parallax de ponteiro (obrigatório)
- O cenário ou o topo reage ao mouse com suavização (lerp de 0.08 a 0.12 por quadro).
- Limites: até 14px de deslocamento e até 6° de inclinação.
- Só com `(hover: hover) and (pointer: fine)`.
- Volta ao centro, suave, quando o mouse sai.

### 6.4 Revelação ao rolar
`IntersectionObserver`, com escalonamento, vindo da profundidade (por exemplo, opacidade de 0 a 1 e `translateY(12px)` para 0). Cada elemento revela uma vez só.

### 6.5 Transição de seleção (obrigatório)
- Abrir um caso usa a **View Transitions API** (`document.startViewTransition`), com `view-transition-name` na foto e no nome. Assim o cartão "vira" a ficha.
- Sem suporte à API, use uma troca com opacidade.
- Trocar de etapa também é uma transição: a lista sai e a nova entra escalonada.

### 6.6 Microinterações
- **Cartões:** no hover, sobem um nível de elevação e ganham um leve brilho que segue o ponteiro (`radial-gradient` posicionado por variáveis `--mx`/`--my`). Ao pressionar, `scale(.98)`.
- **Botão principal:** magnético, com até 6px de atração, só com ponteiro fino.
- **Contadores:** sobem de 0 ao valor na primeira vez que aparecem (600–900ms, expo out, `tabular-nums`).
- **Selo "Decidir agora":** um anel que pulsa 3 vezes e para. Movimento infinito cansa.
- **Foco:** anel visível com afastamento (`outline-offset`), na cor `--foco`, com contraste de 3:1 contra o fundo.
- **Rolagem:** suave entre seções; `scroll-margin-top` nos alvos.

### 6.7 Desempenho
- **60 quadros por segundo.** Um só laço de `requestAnimationFrame` para tudo que é contínuo.
- Ouvintes `passive`.
- `will-change` só durante a interação.
- Nada de ler layout (`getBoundingClientRect`) dentro do laço sem guardar em cache.
- Sem `filter: blur` animado em área grande.

### 6.8 Movimento reduzido (obrigatório)
- Se `matchMedia('(prefers-reduced-motion: reduce)')` for verdadeiro: sem parallax (rolagem e ponteiro), sem inclinação, sem ímã, sem pulso, e contadores já no valor final.
- As transições viram troca de opacidade curta.
- O `base.css` já corta animações de CSS, mas o JS precisa checar também e reagir se a preferência mudar.

---

## 7. Os detalhes que transformam o comum em profissional

Confira um por um:

1. **Alinhamento ótico:** ícones e números grandes compensados à esquerda, e textos de botão centralizados na altura visual, não na caixa.
2. **Ritmo vertical:** todo espaço vem da escala, e os blocos da ficha têm o mesmo respiro.
3. **Hierarquia em 3 níveis por bloco:** rótulo (pequeno, caixa alta, cor 2), conteúdo (corpo, cor 1) e apoio (legenda, cor 3).
4. **Números tabulares** em todo número que muda ou que se compara.
5. **Datas** sempre "dd/mm". Contagem com singular e plural certos ("1 dia", "2 dias", "1 caso").
6. **Sombras em camadas** que respeitam uma única fonte de luz, vinda de cima.
7. **Superfícies com material:** um leve ruído ou textura (SVG `feTurbulence` em data-URI ou gradiente) para o plano não parecer "chapado".
8. **Bordas de 1px com transparência**, nunca cinza sólido sobre fundo colorido.
9. **Estados:** nenhum elemento clicável sem hover, foco e pressionado. O cursor `pointer` só no que é clicável.
10. **Áreas de toque** de no mínimo 40px.
11. **`::selection`** na cor da marca, e barra de rolagem estilizada e discreta.
12. **Textos longos:** quebra bonita (`text-wrap: pretty`), sem viúva em título (`balance`), e reticências só onde o texto inteiro aparece em outro lugar.
13. **Imagens:** proporção fixa (`aspect-ratio`) e `object-fit: cover`, sem salto de layout ao carregar.
14. **Transições com origem lógica:** o que abre de um cartão nasce do cartão.
15. **Estado vazio** com a mesma qualidade do estado cheio.
16. **Contraste AA** (4.5:1 no corpo, 3:1 em texto grande e em ícones).
17. **Uma cor de acento só.** As cores de prioridade são exclusivas das prioridades.
18. **Detalhe de assinatura:** um elemento pequeno e memorável que só essa versão tem (um carimbo, um clipe, uma régua, um selo d'água) e que conversa com a direção.

---

## 8. Acessibilidade
- HTML semântico: `header`, `main`, `nav`, `section` com `aria-label`, e `button` para tudo que age.
- Abas de etapa com `role="tablist"`, `role="tab"`, `aria-selected` e setas do teclado para navegar.
- A ficha do caso fica numa região com `aria-live="polite"` ou recebe o foco ao abrir.
- Diálogos: `<dialog>` com `showModal()`; Esc fecha e o foco volta para quem abriu.
- Imagens decorativas com `alt=""`, e foto de pessoa com `alt=""` porque o nome já está ao lado.
- Tudo funciona só pelo teclado.

---

## 9. Estrutura da tela (o que precisa existir)
1. Cabeçalho.
2. "Pedem decisão hoje", com os 5 pedidos, do mais urgente para o menos urgente (`urgente` → `prazo` → `rotina`).
3. As etapas: caminho do caso mais saídas, cada uma com contagem e descrição, e a entrada fechada da Black List.
4. A lista de pessoas da etapa escolhida.
5. A ficha completa do caso escolhido.
6. Rodapé com o botão "Sistema de design".

Clicar num pedido abre o caso, mudando para a etapa certa. Começa com o primeiro caso de "Chamados para conversar" aberto, ou com a ficha fechada e um convite claro, se a direção pedir.

**Responsivo:** a tela principal é 1366×900. Funciona em 1024px e em 390px (celular), empilhando as colunas.

---

## 10. Entrega técnica

```html
<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>N · Nome da versão</title>
<link rel="stylesheet" href="base.css">
<style>/* 1 tokens · 2 base · 3 layout · 4 componentes · 5 profundidade e movimento · 6 sistema de design · 7 responsivo */</style>
</head><body>
  ...
<script src="dados.js"></script>
<script>/* estado · render · interações · profundidade · sistema de design */</script>
</body></html>
```

- JavaScript puro, sem framework. Estado mínimo (`etapa`, `selecionado`) e uma função `render` por região.
- Comentário só para o porquê que o código não mostra.

---

## 11. Critérios de aceite

- [ ] As regras da seção 4, todas.
- [ ] Os tokens em 3 camadas; os componentes não usam valor cru de cor, espaço ou sombra.
- [ ] O painel "Sistema de design" abre, lê os tokens ao vivo e mostra os componentes em todos os estados.
- [ ] Parallax de rolagem com 3 ou mais camadas (CSS scroll-driven com alternativa em JS).
- [ ] Parallax de ponteiro suavizado, só com ponteiro fino.
- [ ] View Transition ao abrir um caso, com alternativa.
- [ ] Revelação escalonada, contadores animados, botão magnético e pulso que para.
- [ ] Movimento reduzido respeitado no CSS e no JS.
- [ ] Teclado completo, foco visível e diálogos que devolvem o foco.
- [ ] Contraste AA.
- [ ] Nenhum erro no console, e a primeira tela útil aparece sem esperar animação.
- [ ] O diretor, em 5 segundos, diz quantos casos pedem decisão hoje e o que fazer com o primeiro.
- [ ] Os 18 detalhes da seção 7, com o detalhe de assinatura.

---

## 12. As 6 direções criativas

Cada versão segue tudo acima e **uma** destas direções. Elas precisam parecer de estúdios diferentes.

### 7 · Mesa do Investigador
- **Conceito:** uma mesa de investigação à noite, vista de cima e um pouco inclinada. Continua a história da Black List ("Arquivo Oculto").
- **Material:** madeira escura, feltro verde-escuro, papel pardo, fotos instantâneas, clipes, fita adesiva, carimbos.
- **Cor:** marrom quase preto, papel creme e um acento âmbar de luminária.
- **Tipografia:** Oswald nos títulos, Plus Jakarta Sans na leitura e Courier Prime para dados de ficha.
- **Parallax:** objetos da mesa em camadas (régua, xícara desenhada em SVG, folhas soltas) movendo em velocidades diferentes. A **luz da luminária** é um cone radial que segue o ponteiro com atraso suave e ilumina o que está embaixo.
- **Interação assinatura:** os cartões de pedido são fotos presas com clipe que se levantam do papel no hover (sombra cresce). Abrir o caso desliza a pasta para o centro da mesa.

### 8 · Central de Comando
- **Conceito:** sala de controle de operações, sóbria e precisa, como num painel de aeronave. Não é "hacker" e não usa neon exagerado.
- **Material:** vidro fumê em camadas, grade técnica fina e réguas com marcações.
- **Cor:** grafite-azulado profundo, um ciano frio de acento e as prioridades bem separadas.
- **Tipografia:** Roboto Condensed nos títulos e rótulos (caixa alta espaçada), Plus Jakarta Sans na leitura e números tabulares grandes.
- **Parallax:** grade de fundo, horizonte e anéis de medição em profundidades diferentes. O painel inteiro inclina de leve com o ponteiro, como um visor de capacete.
- **Interação assinatura:** cada etapa é um **mostrador** circular com a contagem (anel SVG que se preenche ao aparecer). O cartão em foco ganha "colchetes de mira" nos quatro cantos que se fecham sobre ele.

### 9 · Revista da Coordenação
- **Conceito:** revista editorial de alto padrão. A tela é uma edição, e cada etapa é um capítulo.
- **Material:** papel couché off-white, fotos grandes em preto e branco e fios finos.
- **Cor:** quase monocromático, com tinta preta, papel e um único vermelho editorial de acento.
- **Tipografia:** Georgia (serifa do sistema) para títulos enormes e manchetes, Plus Jakarta Sans para o corpo e Roboto Condensed para os créditos.
- **Parallax:** capítulos com cabeçalho **fixo ao rolar** (`position: sticky`). Os números gigantes de cada capítulo e as fotos andam em velocidades diferentes do texto.
- **Interação assinatura:** a capa traz a manchete "5 casos pedem decisão hoje" com os números contando. Abrir um caso vira uma **matéria** em tela cheia, com a foto se expandindo do cartão (View Transition).

### 10 · Território
- **Conceito:** um mapa topográfico do processo. Cada etapa é uma região, e a altitude é a urgência. Conversa com o Radar (geo) que o Jarvis já tem.
- **Material:** curvas de nível em SVG, papel de carta náutica e alfinetes.
- **Cor:** verde-acinzentado e areia de carta topográfica, com o acento em laranja de sinalização.
- **Tipografia:** Oswald nos nomes de região, Plus Jakarta Sans na leitura e Courier Prime nas coordenadas e datas.
- **Parallax:** 3 ou mais camadas de curvas de nível em velocidades diferentes, com uma rosa dos ventos e o grid de coordenadas. O mapa inclina em perspectiva com o ponteiro.
- **Interação assinatura:** as pessoas são **alfinetes** na região da sua etapa, com a cabeça na cor da prioridade e o rótulo com texto. Clicar faz o mapa "voar" (zoom suave) até a região e abre a ficha numa prancheta lateral.

### 11 · Camadas
- **Conceito:** software premium contemporâneo, de inspiração suíça: grid rigoroso, muito respiro, e a profundidade feita de folhas sobrepostas.
- **Material:** folhas foscas empilhadas, com sombras muito suaves e realistas.
- **Cor:** neutros quentes claros, um único acento índigo profundo e as prioridades em versões refinadas (não saturadas).
- **Tipografia:** Plus Jakarta Sans em tudo, com hierarquia feita por peso e tamanho (display grande e tracking negativo).
- **Parallax:** as folhas do fundo se deslocam devagar e as do primeiro plano mais rápido. Cada etapa é uma **pilha de cartões** que se abre em leque no hover.
- **Interação assinatura:** o seletor de etapas é uma barra segmentada com indicador que **desliza** entre as opções. Abrir o caso puxa a folha da pilha para frente (View Transition, com a escala e a sombra crescendo).

### 12 · Fluxo Vivo
- **Conceito:** o processo como um sistema de canais por onde as pessoas fluem. A tela mostra o movimento do processo.
- **Material:** canais desenhados em SVG, partículas e comportas.
- **Cor:** fundo azul-noite profundo, canais em azul-claro, saídas em âmbar e coral, e a Black List em preto com contorno.
- **Tipografia:** Roboto Condensed nos rótulos, Plus Jakarta Sans na leitura e números tabulares.
- **Parallax:** camadas de partículas em profundidades diferentes (as de trás são menores e mais lentas). Os canais deslizam em velocidade própria ao rolar.
- **Interação assinatura:** as duas entradas automáticas são **nascentes** que desembocam no canal principal. Cada etapa é uma **comporta** com o contador, e as partículas correm pelos canais, paradas com movimento reduzido. Clicar numa comporta abre a lista. Os pedidos do dia são boias destacadas que pulsam 3 vezes.
