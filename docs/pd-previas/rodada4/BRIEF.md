# Ponto de Decisão — Rodada 4 (11/12/2026): 3 versões profissionais

## O que é
Submódulo do Jarvis (sistema interno do Grupo ServCamp, terceirização de vigilância e limpeza) usado só pela COORDENAÇÃO, dentro de "Feedback de Faltas". Recebe funcionários que o SAC não resolveu e acompanha todos os funcionários em contrato de experiência (90 dias = 45+45). A coordenação decide o destino de cada um. Usuário: coordenador e diretor, pt-BR, não técnico; palavras simples, sem siglas nem jargão.

## Fluxo (já decidido, não mudar)
- **Novos casos**: entram sozinhos (não responderam as mensagens do SAC, ou faltaram de novo nos 30 dias depois do feedback). Ninguém agiu ainda.
- **Chamados para conversar**: só depois que a coordenação marca a conversa (data + forma: na base ou por ligação).
- **Em acordo** (combinado + prazo; 1 renegociação no máximo) → **Concluídos**.
- Saídas a qualquer momento: **Em alerta** (com data de revisão), **Demitidos** (opção "não recontratar"), **Black List** (arquivo restrito, já existe no Jarvis).
- **Em experiência**: região própria, TODOS os funcionários em experiência (hoje ~34), só monitoramento. Mostra dias que faltam para o fim do período (1º aos 45 dias, 2º aos 90), faltas e medidas desde a admissão. Ninguém é arrastado PARA dentro dela; dela se move para Em alerta ou Demitidos.
- Mover exige motivo (mín. 10 letras); acordo pede combinado + prazo futuro; alerta pede data de revisão futura.

## Dados
`docs/pd-previas/rodada4/mock-pd.json` tem EXATAMENTE o formato da resposta real `GET /api/ligacoes?acao=pd` (9 casos em todas as etapas + 34 em experiência). Nomes vêm EM MAIÚSCULAS do banco: exibir em formato de nome ("Iris Gonçalves Lopes"; preposições da/de/do/dos minúsculas). Campos principais por pessoa: chave, re, nome, cargo, posto, supervisor, etapa, desde, motivo, entrada.porta (sem_retorno|feedback), pedidos[] (textos do que precisa de decisão), injustificadas[], abonadas[[data,cod]], medidas[{data,tipo,motivo}], linha[] (histórico: em, por, tipo, para, texto), acordo{combinado,prazo,status}, alerta{revisao,vencida}, desligado{confirmado,nao_recontratar}, convocacao{forma,data}. Experiência: experiencia{admissao,dia,fim1,fim2,proximo,faltam,janela}, sinal (tem falta/medida).
Gravação real (simule na prévia, mas mantenha a função isolada e com estes corpos): `POST /api/ligacoes?acao=pd_mover` {chave | re+nome, para, motivo, combinado?, prazo?, revisao?, nao_recontratar?}; `POST /api/ligacoes?acao=pd_registro` {chave, tipo: convocacao|nao_compareceu|conversa|ocorrencia, texto?, forma?, data?}. Registrar convocação num caso de Novos casos move para Chamados para conversar.

## O que está ruim hoje (corrigir em TODAS as versões)
Tela atual para referência: `assets/ligacoes/pd/territorio.html` (+ dados-reais.js, interacoes.js, base.css). Problemas:
1. Restos de protótipo: link "Sistema de design", coordenadas "22°54′S 47°03′O", códigos "Quadro A1/B1/C2". Remover.
2. 9 indicadores espremidos, nomes cortados. Reorganizar: um destaque "Precisa de ação hoje" + etapas compactas com nome inteiro.
3. Mesma pessoa em fila, alfinete e ficha sem hierarquia clara: definir UM lugar principal de trabalho.
4. Em experiência com 34 pessoas não cabe como alfinetes: lista/tabela ordenável (dias que faltam, faltas), com destaque para quem vence em ≤10 dias e tem ocorrência.
5. Nomes em maiúsculas cortando; usar formato de nome e truncar com elegância (title no hover).
6. Números sem rótulo ("44 dias"): sempre dizer o quê ("44 dias no caso", "faltam 7 dias").
7. Cores de prioridade dependem de legenda escondida: o rótulo deve ser texto + cor + ícone.
8. Ficha repete "Entrou por" e "Por que está aqui"; ficha em abas (Resumo · Faltas e medidas · Histórico), ação principal sempre visível no topo.
9. Dica "Arraste o cartão…" fixa ocupando a fila: virar dica discreta/descartável uma vez.
10. Fechar: botão X claro no topo direito da tela; Esc fecha.
11. Botões que fingem funcionar: Registrar conversa, Marcar conversa (forma+data), Não compareceu, Ocorrência avulsa devem ter formulário de verdade chamando as rotas acima (simulado na prévia). Desfazer só se for claro que desfaz a gravação; senão remover.
12. Estados vazios que orientam ("Ninguém aqui. Entra quem…").

## Funcionalidades a incluir
- Linha do tempo do caso (entrada, conversa marcada, acordo, prazo, hoje, faltas como marcas) e a da experiência (admissão → 45 → 90, hoje, faltas).
- Contagem regressiva de prazos com cor conforme se aproxima (acordo, revisão do alerta, fim de experiência).
- Quem fez o quê e quando no histórico.
- Ações em lote em Novos casos (ex.: marcar conversa para vários).
- Busca por nome/RE/posto, filtros por supervisor, porta de entrada e prioridade.
- Medida/termo em PDF (impressão bem formatada) e exportar planilha.
- Números para a diretoria (tempo médio até decidir, acordos cumpridos/quebrados, desligados na experiência) — compactos, sem roubar a tela.
- Arrastar e soltar entre etapas continua (sem nada se mexendo só pelo cursor passar; só o clicável reage), com janela de motivo; teclado: M para mover, setas na lista, Esc.

## Restrições
- Tela cheia sem rolagem da página em 1366×768 e 1920×1080 (rolagem só dentro dos painéis); empilha em 390px.
- Acessível: contraste AA, foco visível, aria nos controles, prefers-reduced-motion respeitado.
- HTML/CSS/JS puro, sem dependências novas, sem CDN. Fontes locais em /assets/fonts/ (ver base.css). Silhuetas: /assets/ligacoes/bx-sil-h1..h4.webp e bx-sil-f1..f2.webp (variante pelo RE; feminino pelo final do primeiro nome).
- Identidade: mesma família do Jarvis/Black List (topo escuro #1e251f, creme #f4efe2/#fffdf7, acento laranja-terracota #b4561c); a Black List é escura.
- Profundidade/3D só em toques (sombra, leve inclinação/paralaxe no mapa, cartões com relevo); nada que atrapalhe leitura.
- Carregar dados com fetch assíncrono (sem XHR síncrono) e uma função `carregar()` trocável entre mock e API real.
