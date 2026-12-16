# Rodada de gestão do Ponto de Decisão (decisões do Raphael, 14/12/2026)

Regra de texto: tudo que o usuário lê se explica sozinho (ver memória feedback-termos-autoexplicativos). Sem "porta", sem jargão. **Sem e-mail em nenhum ponto.**

## Combinado
1. **Prazo para decidir:** caso parado há mais de **3 dias úteis** numa etapa que pede decisão (Novos casos, Chamados para conversar, Em alerta com revisão vencida) está "atrasado". Efeitos: sobe para o topo da fila (Começar o dia e ordenação) e gera aviso. Mostrar o texto "Atrasado há N dias úteis".
2. **Responsável:** a **Jussilene** é a responsável por todos os casos. A ficha mostra "Responsável: Jussilene". Sem tela de distribuição.
3. **Motivo:** texto livre escrito pela coordenação, obrigatório (mínimo uma frase) em toda mudança de etapa, inclusive demitir. Sem lista. Conferir se já é assim e corrigir só o que faltar.
4. **Resultados** (por supervisor e por posto): acordos cumpridos, acordos quebrados, pessoas que voltaram a faltar depois do acordo, tempo médio até decidir, casos abertos. Painel "Resultados" no Ponto de Decisão + aba "Resultados" no Excel conectado.
5. **Aviso por WhatsApp para a Jussilene (+55 19 98166-1320)**, pelo WhatsApp do SAC, em dois casos: (a) um caso passou do prazo; (b) alguém em experiência está a 15 dias do fim do período (dia 45 ou 90). **Limite real:** o programa do WhatsApp roda num computador do SAC (`LIG_WA_LOCAL`, ver `waLocal` em `assets/ligacoes/ligacoes.js`), o servidor não envia. Portanto: o servidor calcula "avisos pendentes" (cada aviso uma vez só, registrado em `fm_auditoria`); a tela do Jarvis aberta no computador do SAC, com o WhatsApp conectado, envia e registra. Reaproveitar o fluxo de envio que já existe (`ACAO_ZAP_ENVIO`). Se o computador estiver desligado, o aviso espera e sai quando ligar. Texto curto, claro, com nome, o que decidir e desde quando.
6. **Segunda aprovação:** Demitir e Black List decididos pelo **Raphael** ficam **"Aguardando confirmação"** até a Jussilene confirmar ou recusar (fila com os botões Confirmar e Recusar, e o motivo da recusa). O que a **Jussilene** decide vale na hora. Quem é quem: usuários `raphaelvictor` e o da Jussilene (descobrir no cadastro, `L.NOMES` em `api/_ligacoes*.js`).
7. **Cobrança do RH:** demitido sem baixa no RH há mais de 3 dias úteis aparece em destaque ("Sem baixa no RH há N dias úteis") e entra na contagem do resumo.

Fora: resumo semanal por e-mail (recusado).

## Formato da API (`GET /api/ligacoes?acao=pd`) que as duas partes seguem
- por caso, campos novos: `responsavel` ("Jussilene"), `atraso_dias` (dias úteis acima do prazo; 0 se no prazo), `pendente_confirmacao` (`null` ou `{para, por, em, motivo}`), `rh_sem_baixa_dias` (`null` ou número).
- `resumo` novos: `atrasados`, `aguardando_confirmacao`, `rh_sem_baixa`.
- `resultados`: `{ supervisores: [{nome, casos_abertos, acordos_cumpridos, acordos_quebrados, voltaram_a_faltar, tempo_medio_dias}], postos: [...mesmos campos com nome do posto] }`.
- `avisos_pendentes`: `[{id, tipo: "atraso"|"fim_periodo", chave, texto}]`.
- rotas novas: `POST pd_confirmar {chave, decisao: "confirmar"|"recusar", motivo}` e `POST pd_aviso_enviado {id}`.

## Lacunas fechadas
- Dia útil = segunda a sexta sem feriado (há feriados em `api/_faltas_regras.js`/feriados nacionais).
- Aviso nunca duplica: uma vez por caso e por tipo; se a pessoa mudar de etapa, o aviso antigo some.
- Sem o computador do SAC conectado o aviso fica pendente e a tela mostra "N avisos esperando o WhatsApp do SAC".
- Desfazer (8 s) continua funcionando; uma decisão pendente de confirmação pode ser cancelada por quem a fez.
- Textos, foco, noturno e 390px como nas rodadas anteriores.

## Regra permanente de tamanho de janela
Toda tela é testada em 1920×560, 1366×600, 1280×560, 1366×768, 1920×1080 e 390×800: ao menos 5 linhas visíveis, uma só rolagem por vez, nada cortado ou espremido; preferir abas a blocos empilhados.
