# Prompt de design — Território refinado, rodada de polimento (11/12/2026)

## Papel
Você é um(a) designer de produto sênior + engenheiro(a) front-end obcecado(a) por acabamento — o tipo que confere cada borda em 2x de zoom. Seu trabalho será colocado lado a lado com outras duas propostas e julgado pelo dono do produto, que disse literalmente: "o design está MUITO genérico, no cru não dá; precisa ser lindo, MUITO lindo, extremamente detalhado e polido, cada borda e cada botão pensado, não jogado de qualquer jeito".

## Ponto de partida (obrigatório ler, nesta ordem)
1. `docs/pd-previas/rodada4/BRIEF.md` — fluxo, dados, regras, restrições (tudo continua valendo).
2. `docs/pd-previas/rodada4/v2-territorio.html` — a versão aprovada como DIREÇÃO. Você parte DELA (copie para o seu arquivo e evolua). Mantenha o conceito: carta topográfica no centro (Caminho do caso + Saídas + Black List escura), prancheta/ficha à direita, Em experiência numa gaveta inferior, topo escuro #1e251f, papel creme, acento terracota #b4561c.
3. `docs/pd-previas/rodada4/mock-pd.json` — dados (formato real da API).

## Defeitos confirmados que DEVEM sumir
1. **Ficha espremida (o pior):** em 1366×768 a área das abas fica com ~234px de 621px — cabeçalho (etapa, nome, cargo, RE, supervisor), barra "Decidir agora" e 4 botões comem o resto. Ao rolar, o conteúdo mal aparece. Solução esperada: ao abrir um caso a ficha GANHA ESPAÇO (ex.: ~42–48% da largura, o mapa recua/encolhe com transição), cabeçalho compacto que COLAPSA ao rolar (vira uma barra fina fixa com foto pequena + nome + ação principal), ações secundárias num grupo discreto/menu "Mais ações", e as abas com a rolagem na ficha inteira (não numa caixinha interna). Nunca uma rolagem dentro de outra rolagem.
2. **Falta detalhamento na ficha:** mostre de verdade o dossiê: foto/silhueta grande com moldura, dados do funcionário em grade bem tipografada (RE, cargo, posto, supervisor, admissão, tempo de casa), quadro de faltas como calendário/heatmap dos últimos 60–90 dias (injustificadas × abonadas, com legenda), medidas com tipo e data, acordo como "cartão de compromisso" (o que foi combinado, prazo com contagem regressiva e barra), alerta com data de revisão, convocação (forma + data), linha do tempo vertical rica no Histórico (ícone por tipo de evento, quem fez, quando, motivo), e um resumo "O que decidir agora" com o pedido e as opções possíveis.
3. **Genérico:** botões, chips e cartões com cara de template. Cada componente precisa ter personalidade coerente com a carta topográfica (ver direção visual abaixo).
4. **Errinhos a caçar e corrigir:** sobreposição/corte de textos nos alfinetes; contagens que não batem entre topo, mapa e gaveta; foco do teclado perdido ao abrir/fechar a ficha; inclinação 3D deixando o clique fora do lugar (o alvo precisa ser exatamente onde o alfinete aparece); estados de hover que mexem em área não clicável; textos em CAIXA ALTA longos; números sem unidade; qualquer "undefined"/"NaN"/data inválida; rolagem horizontal escondida; contraste baixo em texto pequeno sobre papel.

## Processo obrigatório (use as skills — não é opcional)
1. **Antes de codar:** rode a skill `design:design-system` para definir tokens (escala tipográfica com 2 famílias no máximo das fontes locais em /assets/fonts/, escala de espaçamento em 4/8px, raios, 3–4 níveis de elevação com sombras em camadas, cores com estados hover/active/focus/disabled, espessura de bordas/hairlines, durações e curvas de animação). Escreva esses tokens como variáveis CSS no topo do arquivo e use SÓ eles.
2. Rode `design:ux-copy` para revisar todos os textos (botões com verbo, estados vazios que orientam, erros que dizem o que fazer, pt-BR simples para coordenador/diretor).
3. **Durante:** construa componente por componente (alfinete, chip de prioridade, botão primário/secundário/terciário/ícone, campo, select, aba, cartão de etapa, gaveta, ficha, diálogo, toast) — cada um com todos os estados desenhados (repouso, hover, pressionado, foco visível, desabilitado, carregando quando couber).
4. **Depois:** abra no navegador e rode `design:design-critique` E `design-review` sobre screenshots em 1366×768 e 1920×1080 (com a ficha fechada, aberta em cada aba, e com a gaveta Em experiência aberta). Rode também `design:accessibility-review`. Corrija TUDO que for relevante e repita a crítica até não haver pontos importantes. Faça zoom (action zoom) em botões, bordas e chips para conferir o acabamento pixel a pixel.

## Padrão de acabamento (checklist que o julgador vai usar)
- Alinhamento em grade; nenhuma margem "no olho"; ritmo vertical consistente.
- Hierarquia tipográfica clara (no máx. 5 tamanhos); números tabulares nas contagens e datas.
- Bordas: hairlines de 1px com cor própria (não preto puro), cantos coerentes por nível; sombras em camadas suaves (nada de sombra única dura).
- Ícones: um só traço/estilo, mesmo tamanho óptico, alinhados à linha de base do texto.
- Microinterações com propósito (150–250ms, easing natural), tudo desligado em prefers-reduced-motion.
- Profundidade/3D só em toques (papel, sombra do alfinete, leve inclinação que se endireita), sem comprometer leitura nem o alvo do clique.
- Tela cheia sem rolagem da página em 1366×768 e 1920×1080; empilha bem em 390px.
- Tudo funciona: todos os fluxos que a v2 já tinha (marcar conversa simples e em lote, registrar conversa, não compareceu, ocorrência, mover por arrastar/botão/tecla M, acordo, alerta, demitir com não recontratar, Black List, medida em PDF impressa e bem diagramada, planilha CSV com BOM e ";"), `carregar()` e `salvar(rota, corpo)` com os corpos do BRIEF.
- Zero erros no console.

## Regras de trabalho
- Use as ferramentas do navegador embutido numa ABA SUA (tabs_create e sempre esse tabId; não chame preview_start; não mexa nas outras abas). Servidor já roda em http://localhost:8767 (raiz = worktree). Ao final, resete sua aba com preset desktop.
- Crie SÓ o seu arquivo; não edite nenhum outro; não faça commit.
- Responda com: caminho do arquivo, o que mudou de mais visível (6–10 linhas), lista dos errinhos que encontrou e corrigiu, o que as skills de crítica apontaram e o que você fez, e limitações.
