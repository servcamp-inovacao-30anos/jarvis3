// Ponto de Decisão: servidor (api/ligacoes.js ?acao=pd*) contra o Supabase falso em memória.
process.env.SUPABASE_URL = "http://supabase.falso";
process.env.SUPABASE_SERVICE_ROLE_KEY = "chave-falsa";
process.env.AUTH_SECRET = "segredo-de-teste";
delete process.env.AUTH_ENFORCE;

const test = require("node:test");
const assert = require("node:assert/strict");
const { supabaseFalso, chamar } = require("./_supabase_falso");
const ligacoes = require("../api/ligacoes");
const L = require("../api/_lig_regras");
const PD = require("../api/_pd_regras");

const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const dia = n => L.somaDias(hoje, n);
const falta = (re, data, extra) => ({ re, data, codigo: "I", nome: "PESSOA " + re, posto: "POSTO A", supervisor: "FRANK PIMENTEL", tipo: "CONTRATO", ...extra });
const pedir = (t, usuario, opcoes) => { supabaseFalso(t); return chamar(ligacoes, { usuario, ...opcoes }); };
const ativo = (re, adm) => ({ RE: re, NOME: "PESSOA " + re, CARGO: "VIGILANTE", ADMISSAO: adm || "2024-01-02", LOCAL: "POSTO A", AREA: "FRANK PIMENTEL" });

// 10 fez o feedback e faltou depois; 20 recebeu 2 mensagens sem retorno (com falta nova entre elas); 30 só faltou ontem
function cenario() {
  const t = { lig_contatos: [{ id: 1, colaborador: "PESSOA 10", data_contato: dia(-10), criado_em: dia(-10) + "T15:00:00Z" }], fm_faltas: [], fm_auditoria: [], fm_dias: [], fm_medidas: [], dashboard_snapshots: [], app_users: [] };
  t.fm_faltas.push(falta(10, dia(-12)), falta(10, dia(-3)), falta(20, dia(-9)), falta(20, dia(-5)), falta(30, dia(-1)), falta(40, dia(-20)));
  const envio = (chave, d) => t.fm_auditoria.push({ id: t.fm_auditoria.length + 1, ator: "ingridycampana", acao: L.ACAO_ZAP_ENVIO, entidade: L.ENTIDADE, chave, antes: null, depois: { ok: true }, criado_em: dia(d) + "T15:00:00Z" });
  envio("20|PESSOA", -8); envio("20|PESSOA", -4);
  t.dashboard_snapshots.push({ id: 1, created_at: new Date().toISOString(), data: { ativos: [ativo(10), ativo(20), ativo(30), ativo(40, dia(-40))] } });
  return t;
}
const pd = (t, u) => pedir(t, u || "raphaelvictor", { query: { acao: "pd" } });
const mover = (t, body, u) => pedir(t, u || "raphaelvictor", { method: "POST", query: { acao: "pd_mover" }, body });
const registrar = (t, body) => pedir(t, "jussilenealmeida", { method: "POST", query: { acao: "pd_registro" }, body });
const caso = (r, re) => r.body.pessoas.find(p => p.re === String(re));

test("só a coordenação usa o Ponto de Decisão", async () => {
  const t = cenario();
  assert.equal((await pd(t, "ingridycampana")).statusCode, 403);
  assert.equal((await mover(t, { chave: "10|PESSOA", para: "alerta" }, "ingridycampana")).statusCode, 403);
  assert.equal((await pedir(t, "joyce", { method: "POST", query: { acao: "pd_registro" }, body: {} })).statusCode, 403);
  assert.equal((await pedir(t, "raphaelvictor", { method: "DELETE", query: { acao: "pd" } })).statusCode, 405);
});

test("entra sozinho pelas duas maneiras quando o SAC abre o painel, sem repetir", async () => {
  const t = cenario();
  await pedir(t, "ingridycampana", { query: { acao: "painel" } });
  await pedir(t, "ingridycampana", { query: { acao: "painel" } });
  const ent = t.fm_auditoria.filter(e => e.acao === PD.ACAO_ETAPA);
  assert.deepEqual(ent.map(e => [e.chave, e.ator, e.depois.entrada.porta]).sort(), [["10|PESSOA", "sistema", "feedback"], ["20|PESSOA", "sistema", "sem_retorno"]]);
  const r = await pd(t);
  assert.deepEqual(r.body.pessoas.map(p => [p.re, p.etapa, p.entrada.porta]).sort(), [["10", "novos", "feedback"], ["20", "novos", "sem_retorno"]]);
  assert.deepEqual([caso(r, 10).entrada.detalhe.feedback, caso(r, 10).cargo, caso(r, 10).por], [dia(-10), "VIGILANTE", "Sistema"]);
  assert.equal(t.fm_auditoria.filter(e => e.acao === PD.ACAO_ETAPA).length, 2, "abrir de novo não grava outra entrada");
});

test("convocação, falta esperando a decisão, acordo quebrado e Black List pela mesma inclusão", async () => {
  const t = cenario();
  await pd(t);
  assert.equal((await registrar(t, { chave: "20|PESSOA", tipo: "convocacao", forma: "base", data: hoje })).statusCode, 200);
  assert.equal((await registrar(t, { chave: "20|PESSOA", tipo: "nao_compareceu" })).statusCode, 200);
  assert.equal((await registrar(t, { chave: "99|NINGUEM", tipo: "conversa", texto: "abc" })).statusCode, 404);
  t.fm_faltas.push(falta(20, hoje));
  let r = await pd(t);
  assert.equal(caso(r, 20).etapa, "convocacao", "marcar a conversa tira de Novos casos");
  assert.deepEqual(caso(r, 20).pedidos, ["Não compareceu à conversa marcada", "Faltou 1 vez enquanto aguarda decisão"]);
  assert.deepEqual(caso(r, 20).faltas_no_caso, [hoje], "a falta continua no histórico e pesa como prova");
  assert.equal((await mover(t, { chave: "10|PESSOA", para: "acordo", motivo: "curto" })).statusCode, 400);
  assert.equal((await mover(t, { chave: "10|PESSOA", para: "acordo", motivo: "Conversou na base e firmou", combinado: "Avisar antes de faltar", prazo: dia(60) })).statusCode, 200);
  t.fm_auditoria[t.fm_auditoria.length - 1].criado_em = dia(-2) + "T15:00:00Z"; // acordo firmado há 2 dias (falta do próprio dia do acordo não conta)
  t.fm_faltas.push(falta(10, hoje));
  r = await pd(t);
  assert.deepEqual([caso(r, 10).etapa, caso(r, 10).acordo.status, caso(r, 10).pedidos], ["acordo", "quebrado", ["Descumpriu o acordo"]]);
  assert.equal((await mover(t, { chave: "10|PESSOA", para: "blacklist", motivo: "Quebrou o acordo na primeira semana" }, "jussilenealmeida")).statusCode, 200);
  const bl = await pedir(t, "raphaelvictor", { query: { acao: "blacklist" } });
  assert.deepEqual(bl.body.pessoas.map(p => p.re), ["10"], "entrou na Black List de sempre");
  r = await pd(t);
  assert.deepEqual([caso(r, 10).etapa, caso(r, 10).na_blacklist], ["blacklist", true]);
  assert.equal(caso(r, 10).linha[0].texto, "Quebrou o acordo na primeira semana", "linha do tempo com o motivo");
});

test("alerta pontual tira a pessoa da fila de mensagens do SAC; entrada manual só em Novos casos e nas saídas", async () => {
  const t = cenario();
  let p = await pedir(t, "ingridycampana", { query: { acao: "painel" } });
  assert.equal(p.body.pessoas.find(x => x.re === "30").situacao, "mensagem");
  const antes = p.body.resumo.mensagem;
  assert.equal((await mover(t, { re: 30, nome: "PESSOA 30", para: "convocacao", motivo: "Quero conversar com ela" })).statusCode, 400);
  assert.equal((await mover(t, { re: 99, nome: "NINGUEM", para: "alerta", motivo: "Situação pontual", revisao: dia(15) })).statusCode, 404);
  assert.equal((await mover(t, { re: 30, nome: "PESSOA 30", para: "alerta", motivo: "Situação pontual no posto", revisao: dia(15) })).statusCode, 200);
  p = await pedir(t, "ingridycampana", { query: { acao: "painel" } });
  assert.equal(p.body.pessoas.find(x => x.re === "30"), undefined, "o SAC não manda mensagem para quem a coordenação está tratando");
  assert.equal(p.body.resumo.mensagem, antes - 1);
  assert.equal(p.body.pessoas.find(x => x.re === "20").pd, "novos", "o card Com a coordenação mostra que está no Ponto de Decisão");
  assert.equal((await mover(t, { re: 50, nome: "PESSOA 50", para: "novos", motivo: "Enviado pelo card Não responderam" })).statusCode, 404, "só quem está na lista de ativos");
});

test("experiência: lista de quem está nos 90 dias, com destaque para quem tem falta", async () => {
  const t = cenario();
  const r = await pd(t);
  assert.deepEqual(r.body.experiencia.map(x => [x.re, x.sinal, x.experiencia.fim1]), [["40", true, dia(4)]]);
  assert.deepEqual(r.body.experiencia[0].pedidos, ["Experiência vence em 4 dias"]);
});

test("desligamento: decidido fica pendente até o D chegar", async () => {
  const t = cenario();
  await pd(t);
  assert.equal((await mover(t, { chave: "20|PESSOA", para: "desligado", motivo: "Não compareceu duas vezes", nao_recontratar: true }, "jussilenealmeida")).statusCode, 200);
  let r = await pd(t);
  assert.deepEqual([caso(r, 20).desligado.confirmado, caso(r, 20).desligado.nao_recontratar], [false, true]);
  t.fm_faltas.push(falta(20, hoje, { codigo: "D" }));
  r = await pd(t);
  assert.equal(caso(r, 20).desligado.confirmado, true);
  assert.equal(r.body.numeros.desligados_depois, 1);
});

// ── rodada de gestão: prazo, responsável, segunda aprovação, resultados e avisos ──
const confirmar = (t, body, u) => pedir(t, u || "jussilenealmeida", { method: "POST", query: { acao: "pd_confirmar" }, body });
const etapaEm = (t, chave, d) => { const e = t.fm_auditoria.filter(x => x.acao === PD.ACAO_ETAPA && x.chave === chave).pop(); e.criado_em = d + "T15:00:00Z"; };
// dia útil para trás (pula sábado, domingo e feriados nacionais)
const uteisAtras = n => { let d = hoje; const fer = new Set(require("../api/_faltas_regras").comFeriadosNacionais([], hoje)); while (n > 0) { d = dia2(d, -1); const w = new Date(d + "T12:00:00Z").getUTCDay(); if (w && w < 6 && !fer.has(d)) n--; } return d; };
const dia2 = (d, n) => L.somaDias(d, n);

test("responsável e prazo: parado há mais de 3 dias úteis fica atrasado, sobe na fila e gera aviso uma vez só", async () => {
  const t = cenario();
  await pd(t);
  etapaEm(t, "10|PESSOA", uteisAtras(5)); // 5 dias úteis em Novos casos = 2 acima do prazo
  let r = await pd(t);
  const c = caso(r, 10), n = caso(r, 20);
  assert.deepEqual([c.responsavel, c.atraso_dias, n.atraso_dias, c.pendente_confirmacao, c.rh_sem_baixa_dias], ["Jussilene", 2, 0, null, null]);
  assert.ok(c.pedidos.includes("Atrasado há 2 dias úteis"));
  assert.equal(r.body.pessoas[0].re, "10", "atrasado primeiro");
  assert.equal(r.body.eu.responsavel, false, "o Raphael não é o responsável");
  assert.equal((await pd(t, "jussilenealmeida")).body.eu.responsavel, true, "a Jussilene é quem confirma");
  assert.deepEqual(r.body.resumo, { atrasados: 1, aguardando_confirmacao: 0, rh_sem_baixa: 0 });
  assert.deepEqual(r.body.avisos_pendentes.map(x => x.tipo).sort(), ["atraso", "fim_periodo"], "o 40 está a 4 dias do fim do 1º período");
  const a = r.body.avisos_pendentes.find(x => x.tipo === "atraso");
  assert.deepEqual([a.tipo, a.chave], ["atraso", "10|PESSOA"]);
  assert.ok(!/porta|@/i.test(a.texto) && /Novos casos/.test(a.texto) && /2 dias úteis/.test(a.texto), a.texto);
  assert.equal((await pedir(t, "ingridycampana", { method: "POST", query: { acao: "pd_aviso_enviado" }, body: { id: a.id } })).statusCode, 403);
  assert.equal((await pedir(t, "raphaelvictor", { method: "POST", query: { acao: "pd_aviso_enviado" }, body: { id: "qualquer" } })).statusCode, 400);
  for (let i = 0; i < 2; i++) assert.equal((await pedir(t, "raphaelvictor", { method: "POST", query: { acao: "pd_aviso_enviado" }, body: { id: a.id } })).statusCode, 200);
  assert.equal(t.fm_auditoria.filter(e => e.acao === PD.ACAO_AVISO).length, 1, "registrado uma vez");
  r = await pd(t);
  assert.deepEqual(r.body.avisos_pendentes.map(x => x.tipo), ["fim_periodo"], "o de atraso não volta");
  assert.equal(r.body.resumo.atrasados, 1, "continua atrasado, só não avisa de novo");
});

test("aviso de fim da experiência a 15 dias; resultados por supervisor e posto", async () => {
  const t = cenario();
  t.dashboard_snapshots[0].data.ativos.push(ativo(60, dia(-29))); // dia 30: o dia 45 é daqui a 15 dias
  const r = await pd(t);
  const av = r.body.avisos_pendentes.filter(a => a.tipo === "fim_periodo");
  assert.deepEqual(av.map(a => a.chave).sort(), ["40|PESSOA", "60|PESSOA"].sort());
  assert.ok(/45 dias/.test(av.find(a => a.chave === "60|PESSOA").texto) && /daqui a 15 dias/.test(av.find(a => a.chave === "60|PESSOA").texto));
  assert.deepEqual(r.body.resultados.supervisores.map(x => [x.nome, x.casos_abertos]), [["FRANK PIMENTEL", 2]]);
  assert.deepEqual(r.body.resultados.postos.map(x => [x.nome, x.acordos_cumpridos, x.acordos_quebrados, x.voltaram_a_faltar]), [["POSTO A", 0, 0, 0]]);
  assert.deepEqual(Object.keys(r.body.resultados.postos[0]), ["nome", "casos_abertos", "acordos_cumpridos", "acordos_quebrados", "voltaram_a_faltar", "tempo_medio_dias"]);
});

test("segunda aprovação: Demitir pelo Raphael espera a Jussilene; recusa exige motivo e mantém a etapa; cancelar é de quem pediu", async () => {
  const t = cenario();
  await pd(t);
  assert.equal((await mover(t, { chave: "20|PESSOA", para: "desligado", motivo: "Não compareceu duas vezes" })).body.pendente, true);
  let r = await pd(t);
  assert.deepEqual([caso(r, 20).etapa, caso(r, 20).pendente_confirmacao.para, caso(r, 20).pendente_confirmacao.por, r.body.resumo.aguardando_confirmacao], ["novos", "desligado", "Raphael Victor", 1]);
  assert.ok(caso(r, 20).linha[0].texto.startsWith("Demissão aguardando confirmação"));
  assert.equal((await mover(t, { chave: "20|PESSOA", para: "alerta", motivo: "Mudei de ideia sobre ela", revisao: dia(9) })).statusCode, 409, "não empilha decisões");
  assert.equal((await confirmar(t, { chave: "20|PESSOA", decisao: "confirmar" }, "raphaelvictor")).statusCode, 403, "quem pediu não confirma");
  assert.equal((await confirmar(t, { chave: "20|PESSOA", decisao: "recusar", motivo: "curto" })).statusCode, 400);
  assert.equal((await confirmar(t, { chave: "20|PESSOA", decisao: "recusar", motivo: "Ainda vale tentar um acordo" })).statusCode, 200);
  r = await pd(t);
  assert.deepEqual([caso(r, 20).etapa, caso(r, 20).pendente_confirmacao], ["novos", null]);
  assert.equal((await confirmar(t, { chave: "20|PESSOA", decisao: "confirmar" })).statusCode, 409, "sem pendência");
  // pede de novo e cancela
  await mover(t, { chave: "20|PESSOA", para: "blacklist", motivo: "Quebrou todos os combinados" });
  assert.equal(t.fm_auditoria.some(e => e.acao === L.ACAO_BLACKLIST), false, "Black List só depois da confirmação");
  assert.equal((await confirmar(t, { chave: "20|PESSOA", decisao: "cancelar" }, "joaoygor")).statusCode, 403);
  assert.equal((await confirmar(t, { chave: "20|PESSOA", decisao: "cancelar" }, "raphaelvictor")).statusCode, 200);
  assert.equal(caso(await pd(t), 20).pendente_confirmacao, null);
  // pede e a Jussilene confirma: vale
  await mover(t, { chave: "20|PESSOA", para: "desligado", motivo: "Não compareceu duas vezes", nao_recontratar: true });
  assert.equal((await confirmar(t, { chave: "20|PESSOA", decisao: "confirmar" }, "ingridycampana")).statusCode, 403);
  assert.equal((await confirmar(t, { chave: "20|PESSOA", decisao: "confirmar" })).statusCode, 200);
  r = await pd(t);
  assert.deepEqual([caso(r, 20).etapa, caso(r, 20).pendente_confirmacao, caso(r, 20).desligado.nao_recontratar, caso(r, 20).por], ["desligado", null, true, "Jussilene Almeida"]);
});

test("a decisão da Jussilene vale na hora (e encerra a pendência); quem ainda não está no Ponto de Decisão também fica pendente", async () => {
  const t = cenario();
  await pd(t);
  await mover(t, { chave: "20|PESSOA", para: "desligado", motivo: "Não compareceu duas vezes" });
  assert.equal((await mover(t, { chave: "20|PESSOA", para: "alerta", motivo: "Vou acompanhar de perto", revisao: dia(9) }, "jussilenealmeida")).statusCode, 200);
  assert.deepEqual([caso(await pd(t), 20).etapa, caso(await pd(t), 20).pendente_confirmacao], ["alerta", null]);
  assert.equal((await mover(t, { re: 30, nome: "PESSOA 30", para: "blacklist", motivo: "Histórico de abandono do posto" })).body.pendente, true);
  const r = await pd(t);
  assert.deepEqual([caso(r, 30).etapa, caso(r, 30).pendente_confirmacao.para, r.body.pessoas.length], ["novos", "blacklist", 3]);
  assert.equal(caso(r, 30).na_blacklist, false);
  assert.equal((await confirmar(t, { chave: "30|PESSOA", decisao: "confirmar" })).statusCode, 200);
  assert.equal(caso(await pd(t), 30).na_blacklist, true);
});

test("demitido sem baixa no RH há mais de 3 dias úteis ganha destaque e entra no resumo", async () => {
  const t = cenario();
  await pd(t);
  await mover(t, { chave: "20|PESSOA", para: "desligado", motivo: "Não compareceu duas vezes" }, "jussilenealmeida");
  assert.equal(caso(await pd(t), 20).rh_sem_baixa_dias, null, "ainda no prazo");
  etapaEm(t, "20|PESSOA", uteisAtras(4));
  const r = await pd(t);
  assert.equal(caso(r, 20).rh_sem_baixa_dias, 4);
  assert.ok(caso(r, 20).pedidos.includes("Sem baixa no RH há 4 dias úteis"));
  assert.equal(r.body.resumo.rh_sem_baixa, 1);
});
