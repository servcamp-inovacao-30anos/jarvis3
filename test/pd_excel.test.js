// Excel conectado do Ponto de Decisão: a chave só abre a planilha, vence, pode ser cancelada,
// o supervisor do Resumo filtra todas as abas e as tabelas saem do que GET ?acao=pd já devolve.
process.env.SUPABASE_URL = "http://supabase.falso";
process.env.SUPABASE_SERVICE_ROLE_KEY = "chave-falsa";
process.env.AUTH_SECRET = "segredo-de-teste";
delete process.env.AUTH_ENFORCE;

const test = require("node:test");
const assert = require("node:assert/strict");
const { supabaseFalso, chamar } = require("./_supabase_falso");
const ligacoes = require("../api/ligacoes");
const rh = require("../api/rh");
const _auth = require("../api/_auth");
const L = require("../api/_lig_regras");
const XL = require("../api/_pd_excel");
const { serial } = require("../api/_faltas_excel");

const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const dia = n => L.somaDias(hoje, n);
const falta = (re, data, sup) => ({ re, data, codigo: "I", nome: "PESSOA " + re, posto: "POSTO A", supervisor: sup || "FRANK PIMENTEL", tipo: "CONTRATO" });
const ativo = (re, adm, sup) => ({ RE: re, NOME: "PESSOA " + re, CARGO: "VIGILANTE", ADMISSAO: adm || "2024-01-02", LOCAL: "POSTO A", AREA: sup || "FRANK PIMENTEL" });
// 10 fez o feedback e faltou depois; 20 recebeu 2 mensagens sem retorno; 40 está na experiência (porta dos 45 em 4 dias) e faltou
function cenario() {
  const t = { lig_contatos: [{ id: 1, colaborador: "PESSOA 10", data_contato: dia(-10), criado_em: dia(-10) + "T15:00:00Z" }], fm_faltas: [], fm_auditoria: [], fm_dias: [], fm_medidas: [], dashboard_snapshots: [], app_users: [] };
  t.fm_faltas.push(falta(10, dia(-12)), falta(10, dia(-3)), falta(20, dia(-9), "PAULO"), falta(20, dia(-5), "PAULO"), falta(40, dia(-20)));
  const envio = (chave, d) => t.fm_auditoria.push({ id: t.fm_auditoria.length + 1, ator: "ingridycampana", acao: L.ACAO_ZAP_ENVIO, entidade: L.ENTIDADE, chave, antes: null, depois: { ok: true }, criado_em: dia(d) + "T15:00:00Z" });
  envio("20|PESSOA", -8); envio("20|PESSOA", -4);
  t.dashboard_snapshots.push({ id: 1, created_at: new Date().toISOString(), data: { ativos: [ativo(10), ativo(20, null, "PAULO"), ativo(40, dia(-40))] } });
  return t;
}
const pedir = (t, opcoes) => { supabaseFalso(t); return chamar(ligacoes, opcoes); };
const planilha = (t, query, extra) => pedir(t, { query: { acao: "pd_planilha", ...query }, ...extra });
const chave = (t, u) => pedir(t, { method: "POST", query: { acao: "pd_chave_excel" }, usuario: u || "raphaelvictor" });

test("as tabelas do Excel saem do GET ?acao=pd: casos, experiência, histórico e resumo", async () => {
  const t = cenario();
  const r = await planilha(t, { formato: "json" }, { usuario: "raphaelvictor" });
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  const T = r.body.tabelas;
  assert.deepEqual(T.casos.cab, XL.CASOS_CAB);
  const c10 = T.casos.linhas.find(l => l[1] === 10);
  assert.equal(c10[4], "Novos casos");
  assert.equal(typeof c10[5], "number", "desde é data do Excel");
  assert.equal(c10[5], serial(hoje));
  assert.equal(c10[6], "Voltou a faltar depois de conversar com o SAC");
  assert.equal(c10[7], "Decidir agora");
  assert.equal(c10[11], 2, "faltas sem justificativa");
  const e = T.experiencia.linhas;
  assert.equal(e.length, 1);
  assert.deepEqual([e[0][1], e[0][5], e[0][7], e[0][8], e[0][10]], [40, serial(dia(4)), 41, 1, "1 falta: avaliar antes de " + dia(4).slice(8) + "/" + dia(4).slice(5, 7)]);
  assert.ok(T.historico.linhas.length >= 2 && T.historico.linhas.every(l => typeof l[0] === "number"), "uma linha por movimento, com data do Excel");
  assert.equal(T.historico.linhas[0][5], "Entrou no Ponto de Decisão");
  const R = Object.fromEntries(T.resumo.linhas);
  assert.match(R["Atualizado em"], /^\d\d\/\d\d\/\d{4} às \d\d:\d\d$/);
  assert.deepEqual([R.Supervisor, R["Novos casos"], R["Em experiência"], R["Decisões pendentes hoje"], R["Terminam um período de experiência em até 15 dias"]], ["Todos", 2, 1, 3, 1]);
  assert.deepEqual(T.listas.linhas, [["Todos"], ["FRANK PIMENTEL"], ["PAULO"]]);
});

test("o supervisor escolhido filtra todas as abas; os números de acordo são a mesma conta da tela", async () => {
  const t = cenario();
  await planilha(t, { formato: "json" }, { usuario: "raphaelvictor" });
  const mover = body => pedir(t, { method: "POST", query: { acao: "pd_mover" }, usuario: "raphaelvictor", body });
  assert.equal((await mover({ chave: "10|PESSOA", para: "acordo", motivo: "Conversou na base e firmou", combinado: "Avisar antes de faltar", prazo: dia(30) })).statusCode, 200);
  assert.equal((await mover({ chave: "10|PESSOA", para: "concluido", motivo: "Cumpriu o combinado direitinho" })).statusCode, 200);
  const todos = (await planilha(t, { formato: "json" }, { usuario: "raphaelvictor" })).body;
  const frank = (await planilha(t, { formato: "json", sup: "FRANK PIMENTEL" }, { usuario: "raphaelvictor" })).body;
  const paulo = (await planilha(t, { formato: "json", sup: "PAULO" }, { usuario: "raphaelvictor" })).body;
  assert.deepEqual(frank.tabelas.casos.linhas.map(l => l[1]), [10]);
  assert.deepEqual(paulo.tabelas.casos.linhas.map(l => l[1]), [20]);
  assert.equal(paulo.tabelas.experiencia.linhas.length, 0);
  assert.ok(paulo.tabelas.historico.linhas.every(l => l[2] === 20));
  const R = b => Object.fromEntries(b.tabelas.resumo.linhas);
  assert.equal(R(paulo).Supervisor, "PAULO");
  assert.equal(R(todos)["Acordos cumpridos"], 1);
  for (const k of ["Acordos cumpridos", "Acordos quebrados", "Acordos cumpridos (%)", "Tempo médio até decidir (dias)"]) assert.equal(R(frank)[k], R(todos)[k], k + ": refeito por supervisor com PD.numeros dá o mesmo");
  assert.equal(R(paulo)["Acordos cumpridos"], 0);
  assert.deepEqual(frank.tabelas.listas.linhas, todos.tabelas.listas.linhas, "a lista de supervisores não depende do filtro");
});

test("o endereço do Excel devolve HTML com uma tabela só", async () => {
  const t = cenario();
  const r = await planilha(t, { tabela: "experiencia" }, { usuario: "raphaelvictor" });
  assert.equal(r.statusCode, 200);
  assert.match(r.cab["Content-Type"], /text\/html/);
  assert.equal((r.body.match(/<table>/g) || []).length, 1);
  assert.match(r.body, /<th>Fim do 1º período \(dia 45\)<\/th>/);
  assert.equal((await planilha(t, { tabela: "inexistente" }, { usuario: "raphaelvictor" })).statusCode, 400);
});

test("chave: só a coordenação gera; vale na planilha e em nenhuma outra rota", async () => {
  const t = cenario();
  assert.equal((await pedir(t, { method: "POST", query: { acao: "pd_chave_excel" } })).statusCode, 401);
  assert.equal((await chave(t, "ingridycampana")).statusCode, 403, "o SAC não usa o Ponto de Decisão");
  const g = await chave(t);
  assert.equal(g.statusCode, 200);
  assert.equal(g.body.dias, 90);
  const p = _auth.verify(g.body.chave, process.env.AUTH_SECRET);
  assert.deepEqual([p.s, p.u], ["xlpd", "raphaelvictor"]);
  assert.ok(p.exp - Date.now() > 89 * 86400000);
  assert.equal((await planilha(t, { tabela: "casos", k: g.body.chave })).statusCode, 200, "no endereço, como o Excel manda");
  assert.equal((await planilha(t, { formato: "json" }, { token: g.body.chave })).statusCode, 200, "no cabeçalho também");
  for (const acao of ["pd", "painel", "blacklist"]) {
    assert.equal((await pedir(t, { query: { acao }, token: g.body.chave })).statusCode, 401, "recusa em " + acao);
    assert.equal((await pedir(t, { query: { acao, k: g.body.chave } })).statusCode, 401, "recusa com ?k= em " + acao);
  }
  assert.equal((await chamar(rh, { query: { modulo: "faltas", t: "planilha", k: g.body.chave } })).statusCode, 401, "não abre o Excel do Faltas x Medidas");
  assert.equal((await pedir(t, { method: "POST", query: { acao: "pd_chave_excel" }, token: g.body.chave })).statusCode, 401, "nem gera outra chave");
  const faltasXl = _auth.sign("raphaelvictor", process.env.AUTH_SECRET, 24, { s: "xl", i: Date.now() });
  assert.equal((await planilha(t, { tabela: "casos", k: faltasXl })).statusCode, 401, "a chave do Faltas x Medidas não abre esta");
});

test("chave inventada, de outro segredo ou vencida não abre", async () => {
  const t = cenario();
  assert.equal((await planilha(t, { tabela: "casos" })).statusCode, 401);
  assert.equal((await planilha(t, { tabela: "casos", k: "abc.def" })).statusCode, 401);
  assert.equal((await planilha(t, { tabela: "casos", k: _auth.sign("raphaelvictor", "outro", 24, { s: "xlpd", i: Date.now() }) })).statusCode, 401);
  assert.equal((await planilha(t, { tabela: "casos", k: _auth.sign("raphaelvictor", process.env.AUTH_SECRET, -1, { s: "xlpd", i: Date.now() - 7200000 }) })).statusCode, 401);
});

test("a chave de quem não é da coordenação não lê nada", async () => {
  const t = cenario();
  const k = _auth.sign("ingridycampana", process.env.AUTH_SECRET, 24, { s: "xlpd", i: Date.now() });
  assert.equal((await planilha(t, { tabela: "casos", k })).statusCode, 403);
});

test("cancelar as chaves: só a coordenação; as antigas param, as novas valem", async () => {
  const t = cenario();
  const velha = (await chave(t)).body.chave;
  assert.equal((await planilha(t, { tabela: "casos", k: velha })).statusCode, 200);
  assert.equal((await pedir(t, { method: "POST", query: { acao: "pd_revogar_excel" }, usuario: "ingridycampana" })).statusCode, 403);
  await new Promise(r => setTimeout(r, 15));
  assert.equal((await pedir(t, { method: "POST", query: { acao: "pd_revogar_excel" }, usuario: "jussilenealmeida" })).statusCode, 200);
  const ev = t.fm_auditoria.filter(e => e.acao === "PD_XL_REVOGAR");
  assert.equal(ev.length, 1);
  if (!ev[0].criado_em) ev[0].criado_em = new Date().toISOString();
  assert.equal((await planilha(t, { tabela: "casos", k: velha })).statusCode, 401, "a chave antiga foi cancelada");
  await new Promise(r => setTimeout(r, 15));
  assert.equal((await planilha(t, { tabela: "casos", k: (await chave(t)).body.chave })).statusCode, 200, "a chave nova vale");
});

test("prioridade e sugestão iguais à tela", () => {
  const exp = (faltam, f, m) => ({ etapa: "experiencia", experiencia: { faltam, proximo: "2026-12-20" }, faltas: Array(f).fill("2026-12-01"), medidas: Array(m).fill({}) });
  assert.equal(XL.tomDe(exp(3, 1, 0)).tom, "urgente");
  assert.equal(XL.tomDe(exp(3, 0, 0)).tom, "prazo");
  assert.equal(XL.tomDe(exp(30, 2, 0)).tom, "rotina");
  assert.equal(XL.tomDe(exp(30, 0, 0)).tom, "sem");
  assert.equal(XL.tomDe({ etapa: "desligado", pedidos: ["Demissão ainda não registrada pelo RH"] }).tom, "prazo");
  assert.equal(XL.tomDe({ etapa: "acordo", pedidos: [], acordo: { prazo: "2027-01-10" } }).texto, "Acordo até 10/01");
  assert.equal(XL.sugestao(exp(3, 0, 0)), "Sem faltas: seguir");
  assert.equal(XL.sugestao(exp(3, 2, 0)), "2 faltas: avaliar antes de 20/12");
  assert.equal(XL.sugestao(exp(3, 2, 1)), "Tem medida: avaliar");
});

test("o arquivo da tela lê as colunas que o servidor entrega, com o supervisor do Resumo no endereço", () => {
  const fs = require("fs"), path = require("path");
  const js = fs.readFileSync(path.join(__dirname, "..", "assets", "ligacoes", "pd", "excel.js"), "utf8");
  const tela = fs.readFileSync(path.join(__dirname, "..", "assets", "ligacoes", "pd", "campo.html"), "utf8");
  const index = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  for (const [aba, tab] of [["Casos", "casos"], ["Experiência", "experiencia"], ["Histórico", "historico"]]) assert.ok(js.includes('aba: "' + aba + '"') && js.includes("T." + tab + ".cab.length"), aba);
  assert.ok(js.includes('&sup=["Supervisor"]&tabela=') && js.includes('SUP_CEL = "Resumo!$C$4"'), "a célula do Resumo vai como parâmetro");
  assert.ok(js.includes('"Atualizado em "&Resumo!$C$8') && XL.montar({ hoje, pessoas: [], experiencia: [] }).tabelas.resumo.linhas[0][0] === "Atualizado em", "Resumo!C8 é o Atualizado em (linha 1 da tabela, cabeçalho na 7)");
  assert.ok(index.includes('<parameters count="1"><parameter name="${xe(d.param.nome)}" parameterType="cell" refreshOnChange="1"'), "frInjetaConexoes grava o parâmetro");
  assert.ok(tela.includes('<script src="excel.js') && tela.includes("if (!PREVIA && typeof pdExcelAbrir") && tela.includes("const PREVIA = false"), "na tela real o botão gera o Excel conectado; o CSV é só da prévia");
});

test("Excel: aba Resultados e colunas de responsável, atraso, confirmação e baixa do RH", async () => {
  const t = cenario();
  await planilha(t, { formato: "json" }, { usuario: "raphaelvictor" });
  const antigo = L.somaDias(hoje, -10);
  t.fm_auditoria.filter(e => e.acao === "PD_ETAPA" && e.chave === "10|PESSOA").forEach(e => { e.criado_em = antigo + "T15:00:00Z"; });
  // Raphael pede para demitir a 20: fica aguardando confirmação
  await pedir(t, { usuario: "raphaelvictor", method: "POST", query: { acao: "pd_mover" }, body: { chave: "20|PESSOA", para: "desligado", motivo: "Não compareceu duas vezes" } });
  const r = await planilha(t, { formato: "json" }, { usuario: "raphaelvictor" });
  const T = r.body.tabelas;
  assert.deepEqual(T.casos.cab.slice(13), ["Responsável", "Atrasado há (dias úteis)", "Pedido esperando confirmação da Jussilene", "Sem baixa no RH há (dias úteis)"]);
  const c10 = T.casos.linhas.find(l => l[1] === 10), c20 = T.casos.linhas.find(l => l[1] === 20);
  assert.equal(c10[13], "Jussilene");
  assert.ok(c10[14] > 0, "atrasado: " + c10[14]);
  assert.equal(c20[14], "");
  assert.match(c20[15], /^Demitidos, pedido por Raphael Victor em \d\d\/\d\d$/);
  assert.deepEqual(T.resultados.cab, XL.RESULTADOS_CAB);
  assert.deepEqual(T.resultados.linhas.map(l => [l[0], l[1]]), [["Supervisor", "FRANK PIMENTEL"], ["Supervisor", "PAULO"], ["Posto", "POSTO A"]]);
  const R = Object.fromEntries(T.resumo.linhas);
  assert.deepEqual([R["Pedidos de demissão ou Black List esperando a confirmação da Jussilene"], R["Casos atrasados (mais de 3 dias úteis sem decisão)"]], [1, 1]);
  const f = await planilha(t, { formato: "json", sup: "PAULO" }, { usuario: "raphaelvictor" });
  assert.deepEqual(f.body.tabelas.resultados.linhas.map(l => [l[0], l[1]]), [["Supervisor", "PAULO"], ["Posto", "POSTO A"]], "o supervisor escolhido filtra a aba");
  const h = await planilha(t, { tabela: "resultados" }, { usuario: "raphaelvictor" });
  assert.equal(h.statusCode, 200);
});
