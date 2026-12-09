# Ponto de Decisão: prompt de implementação (rascunho, 07/12/2026)

Submódulo do Feedback de Faltas, só da coordenação. Rascunho para discutir com o Raphael: os itens marcados **[A CONFIRMAR]** ainda não foram decididos. Nada disso está implementado.

---

## 1. Papel e contexto

Você vai criar o **Ponto de Decisão** dentro do módulo Feedback de Faltas do Jarvis. Antes de escrever código, leia:

- `docs/feedback-faltas.md`: regras do SAC, situações, monitoramento de 30 dias, acordo com prazo, Black List;
- `api/_lig_painel.js` (`montarPainel`, situação `base` = "Com a coordenação") e `api/_lig_regras.js` (`blacklistAtual`, `podeBaixar`);
- `api/ligacoes.js` (rotas da Black List: `historicoBL`, `ativosDaUltimaPlanilha`, `dadosDoAtivo`);
- `assets/ligacoes/` (tela e identidade visual da Black List).

**Não mude o que já existe.** Fila do SAC, Monitoramento 30 dias, Desempenho, Histórico e Black List continuam funcionando como hoje. O Ponto de Decisão lê o que eles produzem e acrescenta as etapas da coordenação.

## 2. Objetivo

Dar à coordenação um lugar só para:

1. decidir o destino de quem o SAC não conseguiu resolver;
2. acompanhar o que foi combinado com cada colaborador até o fim do prazo;
3. vigiar quem está no contrato de experiência, para decidir **antes** de ele vencer.

Toda decisão fica registrada, com quem decidiu, quando e por quê. O histórico nunca se apaga.

## 3. Quem acessa

Só a coordenação (`L.podeBaixar` / `MD.ehCoordenacao`: Raphael, Jussilene e João). Entrada por um botão-placa no cabeçalho do módulo, ao lado do botão da Black List. O servidor confere a permissão em todas as rotas.

## 4. Etapas

Cada pessoa está em **uma etapa ativa por vez**. A chave é a mesma da Black List: `RE|PRIMEIRONOME`.

| Etapa | Quem entra | O que se registra ao entrar | Sai quando |
|---|---|---|---|
| **Convocação** | Pelas duas maneiras da seção 4.0 | Forma (conversa na base ou ligação), data marcada, responsável | A coordenação registra a conversa e escolhe o destino |
| **Acordo firmado** | Saiu da convocação com combinado | O que foi combinado (texto livre e itens prontos), prazo (**[A CONFIRMAR]** padrão 60 dias), quem conversou, termo para assinar (melhoria 7) | O prazo acaba sem quebra (vai para Concluído) ou o acordo é quebrado |
| **Concluído** | Cumpriu o prazo do acordo | Nada: o sistema registra sozinho, a coordenação só confirma | Não sai: a ficha fica guardada |
| **Alerta** | Automático: admitido em contrato de experiência. Manual: situação pontual | Motivo e data de revisão (pontual); datas de vencimento da experiência (automático) | Experiência vencida sem problema, revisão feita ou decisão de desligar / Black List |
| **Desligados** | Decisão da coordenação, de qualquer etapa; ou código `D` na planilha enquanto a pessoa estava no Ponto de Decisão | Motivo, origem (decisão da coordenação ou RH) e "não recontratar" (sim/não) | Não sai: é arquivo |
| **Black List** | Decisão da coordenação, de qualquer etapa | Usa a inclusão que já existe (evento `LIG_BLACKLIST`) | Regras da Black List atual |

### 4.0 Entrada (decidido com o Raphael em 07/12/2026)

Só duas maneiras, as duas automáticas:

1. **Não respondeu:** o SAC mandou mensagem pedindo que ligasse, a pessoa faltou de novo, recebeu a segunda mensagem e também não ligou. É a situação `base` de hoje.
2. **Fez o feedback e continuou faltando:** teve conversa registrada com o SAC e faltou sem justificativa dentro dos 30 dias de monitoramento.

**Falta esperando a decisão (Raphael, 07/12):** quem continua faltando dentro do Ponto de Decisão antes de alguém decidir tem essas faltas contadas no histórico como prova a mais. A ficha mostra "faltas desde a entrada" (riscadas na faixa de 30 dias), e na Convocação aparece em "Pedem decisão hoje" como "Faltou N vezes esperando a decisão". A falta continua na cobrança normal (o Ponto de Decisão não mexe em `I`/`T`).

### 4.1 Convocação

- Resultado da convocação: **compareceu** ou **não compareceu**. Quem compareceu sai com uma decisão: Acordo firmado, Alerta, Desligados ou Black List.
- Quem não compareceu vai para "Pedem decisão hoje".

### 4.2 Acordo firmado: quebra

| O que aconteceu dentro do prazo | O que o sistema faz |
|---|---|
| Falta injustificada (`I` ou `T`) | Marca **acordo quebrado** e coloca em "Pedem decisão" |
| Ocorrência registrada pela coordenação | Marca **acordo quebrado** |
| Falta abonada, atestado, licença (A/J/L) | Não quebra sozinho: o card mostra "analisar" e a coordenação decide (melhoria 1) |
| Afastamento (AF) | Pausa o prazo; não quebra |

Acordo quebrado fica parado em "aguardando decisão" até a coordenação escolher Alerta, Desligados ou Black List. No máximo uma renegociação (um segundo acordo); a segunda quebra obriga a decidir entre Alerta, Desligados ou Black List (melhoria 8).

### 4.3 Concluído

- Prazo acabou sem quebra → o card mostra "pronto para concluir" e a coordenação confirma com um clique.
- A ficha fica guardada: se a pessoa voltar a entrar por uma das duas maneiras, o acordo antigo e como ele terminou aparecem junto (melhoria 9).

### 4.4 Alerta

- **Experiência:** lista automática de quem tem admissão (coluna `ADMISSAO` da última planilha) dentro do contrato de experiência. **[A CONFIRMAR]** modelo da empresa: 45 + 45 dias, 30 + 60 ou outro.
- Mostra as duas datas (fim do 1º período e fim do contrato) e abre a **janela de decisão** 10 dias antes de cada uma.
- Só quem já tem falta sem justificativa ou medida aparece destacado (melhoria 6). Os demais ficam numa lista recolhida, para a aba não virar uma lista gigante.
- **Pontual:** a coordenação inclui qualquer pessoa com motivo e data de revisão. Revisão vencida vai para "Pedem decisão".

### 4.5 Desligados

Duas fases, porque o Jarvis não demite ninguém, só registra a decisão:

1. **Desligamento decidido:** a coordenação decidiu; a pessoa ainda pode estar trabalhando.
2. **Desligamento confirmado:** apareceu `D` na planilha ou no relatório de demissão do SAR2G.

Decidido há mais de **[A CONFIRMAR]** 7 dias sem confirmação vai para "Pedem decisão". A marca "não recontratar" avisa quando uma admissão nova tiver o mesmo nome (aviso para conferir, nunca bloqueio: pode haver homônimo).

### 4.6 Black List

O Ponto de Decisão **não duplica** a Black List. Mandar para a Black List usa a mesma inclusão de hoje, e a etapa só mostra o atalho para a ficha. Atenção: a Black List hoje só aceita quem está na lista de ativos, então quem já foi desligado não entra nela.

## 5. Movimentos

- A coordenação move qualquer pessoa de qualquer etapa para qualquer etapa, a qualquer momento.
- Todo movimento pede **motivo** (mínimo de 10 caracteres) e grava: quem, quando, de onde, para onde, motivo.
- Errou? Faz outro movimento. Nada se apaga; a linha do tempo mostra tudo.

## 6. Integração com o que existe

| Parte | Regra |
|---|---|
| Fila do SAC | Quem está no Ponto de Decisão sai de "Enviar mensagem": o SAC não manda WhatsApp para quem a coordenação está tratando (melhoria 3). Sem isso, no 31º dia depois do feedback as faltas novas voltariam para a fila do SAC. O card "Com a coordenação" ganha o atalho "Abrir no Ponto de Decisão". |
| Monitoramento 30 dias | O card de quem quebrou o monitoramento ganha a marca "No Ponto de Decisão"; o veredito continua sendo calculado. |
| Cobrança e baixa | O Ponto de Decisão não mexe em `I`/`T`. A conversa da coordenação pode dar a baixa pelo mecanismo que já existe. |
| Medidas disciplinares | A ficha mostra as medidas (o mesmo histórico da Black List). O Ponto de Decisão não gera medida; o botão abre o "Gerar medida" do módulo atual. |

## 7. Dados

- **Sem tabela nova.** Eventos em `fm_auditoria`, como o resto do módulo: `PD_ETAPA` (movimento: `{ re, nome, de, para, motivo, ... }`), `PD_CONVOCACAO`, `PD_ACORDO`, `PD_OCORRENCIA`.
- Regras puras em `api/_pd_regras.js` (etapa atual, quebra de acordo, renegociação, datas da experiência, "pedem decisão", números), com teste em `test/`.
- Rotas em `api/ligacoes.js` (`?acao=pd`, `?acao=pd_mover`, ...), com permissão conferida no servidor.
- A tela vai em `assets/` (o `index.html` tem limite de tamanho conferido por teste).

## 8. Tela (estrutura; o visual vem depois)

- Topo: faixa **Pedem decisão hoje** (acordo quebrado, experiência na janela de decisão, revisão de alerta vencida, convocado que não compareceu, desligamento não confirmado).
- Abaixo, as etapas como abas com contador: Convocação · Acordo firmado · Concluídos · Alerta · Desligados · Black List (atalho).
- Cards compactos, de 24 em 24, busca por nome ou RE, filtro por supervisor e posto.
- Clicar no card abre a **ficha**: etapa atual e prazo, linha do tempo única (faltas, mensagens do SAC, conversas, movimentos, medidas, ocorrências), o combinado e as ações.
- Resumo copiável da ficha, como o do panorama.
- Aba **Números** (melhoria 10), seção 8.1.
- Regras do Raphael: sem emoji, sem barra ou borda colorida, linguagem objetiva, uma palavra para cada coisa, ações principais sempre visíveis.

### 8.0 Design aprovado: "Sala de Investigação" (07/12/2026)

A Black List é o arquivo frio (preto, prata, vermelho-sangue). O Ponto de Decisão é a sala onde o caso ainda está aberto: madeira, cortiça, papel pardo, luz de mesa amarelada. As duas telas são a mesma delegacia; ir para a Black List é descer ao arquivo. Fixo nos dois temas, como a Black List.

- **Estrutura igual à da Black List:** cabeçalho com emblema (distintivo dourado em vez do cadeado), fila à esquerda, dossiê à direita, setas do teclado trocam de pessoa.
- **Cabeçalho:** "PONTO DE DECISÃO" (Oswald, "DECISÃO" em dourado), linha "Sala da coordenação · acesso restrito", busca por nome ou RE. Botão de entrada no módulo: placa de madeira com o distintivo, ao lado da placa da Black List.
- **Quadro de cortiça "Pedem decisão hoje":** fotos (silhuetas da Black List) presas com alfinete, levemente tortas, com nome e motivo embaixo. Só o que exige ação.
- **Etapas como separadores de pasta:** papel pardo com contador; a ativa fica clara. A última é preta, "BLACK LIST", e abre a Black List existente.
- **Fila:** nome, maneira de entrada ("Não respondeu" / "Faltou após feedback") e dias na etapa.
- **Dossiê = pasta parda aberta:** número do caso e RE (Courier Prime), nome (Oswald), cargo e posto, carimbo da etapa, dados (entrada, feedback, antes x depois, medidas), selo de experiência, ações sempre visíveis: Registrar conversa, Mover para, Gerar termo.
- **Cor de etapa só na tinta do carimbo** (sem barra ou borda colorida): CONVOCADO azul · ACORDO FIRMADO preto com assinatura à mão · CASO ENCERRADO verde · SOB VIGILÂNCIA âmbar · ARQUIVADO vermelho.
- **Momentos lúdicos:** abrir (a luz acende, as fotos caem no quadro); mover (formulário de despacho com o motivo; ao confirmar, o carimbo bate na pasta); acordo (termo datilografado recebe a assinatura em Homemade Apple); Black List (a pasta é lacrada e desce ao arquivo).
- **Reaproveitado da Black List:** fontes (Oswald, Courier Prime, Homemade Apple, Roboto Condensed), silhuetas `bx-sil-*.webp`, fila com teclado, regra de desempenho (hover só em transform e opacity), `prefers-reduced-motion`.
- Texturas novas (madeira, cortiça, papel pardo) em `assets/ligacoes/pd-*.webp`, no mesmo esquema das `bx-*.webp`.

### 8.1 Números da coordenação

Uma aba, como o Desempenho, com filtro por supervisor e posto:

- % de acordos cumpridos;
- tempo médio entre entrar no Ponto de Decisão e ter decisão;
- quantos voltaram a entrar depois de concluir;
- desligamentos dentro da experiência e depois dela.

## 8.2 Melhorias aprovadas (07/12/2026)

Para não errar:

1. Atestado não quebra o acordo sozinho: só sinaliza "analisar" (4.2).
2. Desligado em dois passos, decidido e confirmado (4.5).
3. O SAC para de mandar mensagem para quem está no Ponto de Decisão (6).
4. Motivo obrigatório em toda mudança de etapa (5).

Para gerir melhor:

5. Faixa "Pedem decisão hoje" no topo (8).
6. Experiência com as duas datas e aviso 10 dias antes de cada uma; destaque só para quem tem falta ou medida (4.4).
7. Termo do acordo para assinar, com a assinatura do módulo de Medida.
8. No máximo uma renegociação por acordo (4.2).
9. Ficha anterior sempre junto (4.3).
10. Números da coordenação (8.1).

## 9. Critérios de aceite

1. Quem fica em `base` no painel aparece em Convocação sem ninguém incluir.
1b. Quem teve conversa com o SAC e faltou sem justificativa dentro dos 30 dias de monitoramento aparece em Convocação sem ninguém incluir.
2. Falta injustificada dentro do prazo do acordo marca "acordo quebrado" na próxima planilha.
3. Acordo que chega ao fim do prazo sem quebra aparece como "pronto para concluir".
4. Admitido em experiência aparece no Alerta com as duas datas certas.
5. "Desligamento decidido" vira "confirmado" quando o `D` chega.
6. Mandar para a Black List cria a mesma inclusão da Black List atual (sem segunda lista).
7. Usuário fora da coordenação recebe 403 em todas as rotas.
8. Falta com atestado dentro do prazo do acordo não quebra o acordo; o card mostra "analisar".
9. A segunda quebra de acordo não oferece renegociar: só Alerta, Desligados ou Black List.
10. Quem está no Ponto de Decisão não aparece em "Enviar mensagem" do SAC.
11. Nenhuma outra tela ou regra antiga do módulo muda de comportamento (os testes atuais continuam passando).
