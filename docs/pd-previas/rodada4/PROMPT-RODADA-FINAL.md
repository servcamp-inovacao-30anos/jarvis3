# Rodada final do Ponto de Decisão: acordo, experiência e Excel conectado

Base: `docs/pd-previas/rodada4/v2b-campo-plus.html` (Mesa de campo), a versão escolhida.
Dados da prévia: `mock-pd.json` (HOJE = 2026-12-11). O que está aprovado e NÃO muda: a barrinha de 90 dias da tabela (`miniExp` / `.mex`), as silhuetas nas fotos, o calendário de faltas de 3 meses, a régua das portas e o cartão do mouse.

## Lacunas que o pedido não dizia e que este texto fecha

| Lacuna | Decisão |
|---|---|
| O que o gráfico responde em 3 segundos | Acordo: **como foi dia a dia**. Experiência: **quem avaliar nos próximos 15 dias**, com visão geral e quem tem problema na mesma área. |
| Codificação | Toda cor vem com formato ou texto (daltonismo e impressão). Nenhuma informação só na legenda: rótulo direto no elemento. |
| Escala do tempo | Unidade = dia real de calendário, com número do dia escrito. Nada de anel/pizza para tempo (ângulo não se lê em dias). |
| Estados do dado | Definir aparência para: sem dados, acordo recém-feito (dia 1), acordo vencido, cumprido, descumprido, pessoa sem escala, ninguém com porta em 15 dias. |
| Redundância | Indicador do acordo e "Linha do tempo do caso" viram **um bloco só** no Resumo; a linha do tempo completa fica no Histórico. |
| Fonte do dado | Folgas vêm da escala do Faltas x Medidas (`api/_faltas_regras.js`: `familiaEscala`, `folgasDaEscala`, `agenda`). Sem escala → não inventar folga; avisar "escala não cadastrada". |
| Acessibilidade | Navegação por setas, foco visível, `aria-label` por dia/pessoa, contraste AA, funciona no modo noturno e a 390px. |
| Teste | Conferir no navegador a 1366×768 e 1920×1080, noturno e 390px; sem sobreposição de rótulos (script de colisão); console sem erro. |

## 1. Acordo: calendário do período (substitui o anel)

- Os meses que o acordo cobre (normalmente 3: início, meio, fim), em calendário de verdade (seg…dom), número do dia em cada célula. Dias fora do período ficam vazios e apagados.
- Estados, cada um com cor **e** forma:
  - trabalhou (cumprido): verde claro preenchido
  - folga da escala: cinza com listras finas
  - falta sem justificativa: vermelho cheio com "✕"
  - abonada / atestado: círculo verde vazado
  - conversa / convocação / ocorrência registrada: ponto marrom no canto + dica com o texto
  - futuro: tracejado claro
  - hoje: anel escuro; início e fim do acordo: bandeirinhas "Início 14/11" e "Fim 13/01"
- Topo do bloco: frase-resumo ("Acordo de 60 dias, dia 27. 1 falta em 08/12, no dia 24: descumprido. Precisa decidir.") e 4 números lado a lado: dias cumpridos · faltas · abonadas · dias que faltam.
- Passar o mouse/foco num dia: data por extenso, estado e o registro do dia.
- Linha do tempo do caso sai do Resumo e vai para a aba Histórico.

## 2. Experiência: agenda de portas (substitui o gráfico de quadradinhos)

- **Linha de contagem** (clicável, filtra): "34 em experiência · 4 chegam à porta em 15 dias · 6 com faltas" + botão **"Só quem tem problema"** (faltas ou medidas).
- **Agenda dos próximos 15 dias**, por semana: "Esta semana · 11 a 17/12", "Próxima semana · 18 a 24/12", "Até 26/12". Vazio: "Ninguém chega a uma porta nos próximos 15 dias."
- Cada linha: silhueta · nome · posto · supervisor · "Porta dos 45 · 11/12 (hoje)" · selo de faltas e medidas · **sugestão do sistema** · botões **Efetivar** e **Desligar**.
  - Sugestão: sem faltas nem medidas → "Sem faltas: seguir"; com faltas → "N faltas: avaliar antes de dd/mm"; com medida → "Tem medida: avaliar".
  - Os botões gravam como a ficha já grava (`pd_mover`/`pd_registro`), pedem confirmação com o motivo e permitem desfazer por 8 s (padrão da tela).
- Abaixo, a tabela completa (34), ordenada por quem vence primeiro, como hoje.
- Caber em 1366×768 com a gaveta aberta mostrando pelo menos 4 linhas da agenda.

## 3. Excel conectado do Ponto de Decisão (substitui o CSV)

Seguir o mesmo mecanismo do Faltas x Medidas (`api/_faltas.js`: `chaveXlValida`, `verPlanilha`, `criarChaveExcel`, `revogarChavesExcel`; `api/_faltas_excel.js`: `montar`, `html`, `serial`): o arquivo puxa do Jarvis com uma chave que vence e pode ser cancelada; nenhuma regra nova, só o que o módulo já calcula.

- Abas:
  1. **Resumo**: título, "Atualizado em", seletor de supervisor (vale para todas as abas); casos por etapa, decisões pendentes hoje, acordos cumpridos/quebrados, tempo médio até decidir, portas da experiência em 15 dias.
  2. **Casos**: uma linha por pessoa: nome, RE, posto, supervisor, etapa, desde, como entrou, prioridade, o que decidir, prazo, faltas, medidas.
  3. **Experiência**: admissão, porta 45, porta 90, dia do contrato, faltas, medidas, sugestão.
  4. **Histórico**: cada movimento e registro: data, quem fez, de → para, motivo.
- Visual: cores de etapa e prioridade iguais às da tela, cabeçalho com título e data, primeira linha e coluna congeladas, filtro em cada coluna, datas como data do Excel, prioridade colorida.
- O botão "Exportar planilha" da tela passa a gerar o Excel conectado; o CSV sai.

## Fora do escopo

Publicar; mudar regras de negócio; mexer no Relevo.
