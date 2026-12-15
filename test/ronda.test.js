// Guia Ronda: regras (assets/ronda/ronda-regras.js), API (api/_ronda.js via /api/rh?modulo=ronda) contra um
// Supabase falso, a ligação no index.html e a tela num navegador de mentira. Dados inventados.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
process.env.SUPABASE_URL = "http://supabase.falso";
process.env.SUPABASE_SERVICE_ROLE_KEY = "chave-falsa";
process.env.AUTH_SECRET = "segredo-de-teste";
delete process.env.AUTH_ENFORCE;
const R = require("../assets/ronda/ronda-regras.js");
const rh = require("../api/rh");
const { supabaseFalso, chamar } = require("./_supabase_falso");

// "2026-12-01T01:00" → número do Excel (sem fuso)
const xl = dh => (Date.parse(dh + ":00Z") - Date.UTC(1899, 11, 30)) / 86400000;
const CAB_A = ["EMPRESA", "CLIENTE", "LOCALSERVICO", "NOMERONDA", "SITRONDA", "TURNO", "AREASUPERVISAO", "RE", "NOMEFUNC", "HRINIPROGRONDA", "HRINICIORONDA",
  "HRFIMRONDA", "ONLINE", "NOMEPONTO", "TIPOOCORRENCIA", "HRMARCACAOPONTO", "MOTIVOOCORLOCAL", "SITOCORLOCAL", "DESCRICAOOCORRENCIA"];
// uma linha por ponto marcado
const lin = (cli, sit, turno, prog, o = {}) => ["SERV CAMP", cli, cli, o.nome || cli, sit, turno, o.area || "PAULO SÉRGIO", o.re === undefined ? 165 : o.re, o.func || "VIGILANTE A",
  xl(prog), o.ini ? xl(o.ini) : null, o.fim ? xl(o.fim) : null, "SIM", o.ponto === undefined ? "PONTO 01" : o.ponto, o.tipo || "-", null, o.motivo || "-", o.sitocor || "-", o.desc == null ? null : o.desc];
const ANALITICAS = [CAB_A,
  lin("COND A", "REALIZADO", "NOTURNO", "2026-12-01T01:00", { ini: "2026-12-01T01:02", fim: "2026-12-01T01:32" }),
  lin("COND A", "REALIZADO", "NOTURNO", "2026-12-01T01:00", { ini: "2026-12-01T01:02", fim: "2026-12-01T01:32", ponto: "PONTO 02" }), // mesma ronda, outro ponto
  lin("COND A", "ESTOURO TEMPO", "NOTURNO", "2026-12-01T03:00", { ini: "2026-12-01T03:00", fim: "2026-12-01T04:00" }),
  lin("COND A", "PERDIDA", "NOTURNO", "2026-12-02T01:00", { re: null, ponto: null, tipo: "RONDA PERDIDA", motivo: "RONDA NÃO EFETUADA", sitocor: "JUSTIFICADA", desc: "Chuva " }),
  lin("COND B", "EXECUÇÃO", "DIURNO", "2026-12-02T10:00", { ini: "2026-12-02T10:05", area: "OSEAS - DIURNO" }),
  lin("COND B", "PERDIDA", "DIURNO", "2026-12-03T10:00", { re: null, ponto: null, tipo: "RONDA PERDIDA", motivo: "APOIO NA PORTARIA", sitocor: "PENDENTE", desc: "R", area: "OSEAS - DIURNO" }),
  lin("COND B", "PERDIDA", "NOTURNO", "2026-12-03T22:00", { re: null, ponto: null, desc: "chuva", motivo: "RONDA NÃO EFETUADA" }),
  [null, null, null]];
const CADASTRADAS = [["PONTORONDA", "NOMECLIENTE", "NOMELOCAL", "NOMEPONTO", "QRCODE"],
  [1, "COND A", "COND A", "PONTO 02 - FUNDOS", "{}"], [2, "COND A", "COND A", "PONTO 01 - PORTARIA", "{}"], [2, "COND A", "COND A", "PONTO 01 - PORTARIA", "{}"],
  [3, "COND B", "COND B", "PONTO 01", "{}"], [null, null, null, null, null]];

// ── regras ──────────────────────────────────────────────────────────────────
test("datas do Excel viram AAAA-MM-DDTHH:MM sem fuso; texto e vazio também", () => {
  assert.equal(R.dataHora(xl("2026-12-01T01:00")), "2026-12-01T01:00");
  assert.equal(R.dataHora(xl("2026-12-01T01:00") + 28 / 86400), "2026-12-01T01:00"); // segundos arredondam ao minuto
  assert.equal(R.dataHora("05/12/2026 07:30"), "2026-12-05T07:30");
  assert.equal(R.dataHora("2026-12-05T07:30:10"), "2026-12-05T07:30");
  for (const v of [null, "", "-", "abc"]) assert.equal(R.dataHora(v), null);
  assert.equal(R.minutosEntre("2026-12-01T23:50", "2026-12-02T00:20"), 30);
});

test("Rondas Cadastradas: clientes pela NOMELOCAL, pontos pela NOMEPONTO, sem repetir ponto", () => {
  const c = R.lerCadastradas(CADASTRADAS);
  assert.equal(c.erro, undefined);
  assert.equal(c.pontos.length, 3);
  const s = R.resumoCadastradas(c.pontos);
  assert.equal(s.totalClientes, 2);
  assert.equal(s.totalPontos, 3);
  assert.deepEqual(s.clientes.map(x => [x.local, x.n]), [["COND A", 2], ["COND B", 1]]);
  assert.deepEqual(s.clientes[0].pontos, ["PONTO 01 - PORTARIA", "PONTO 02 - FUNDOS"]);
  assert.match(R.lerCadastradas([["A", "B"], [1, 2]]).erro, /NOMELOCAL/);
});

test("Rondas Analíticas: uma ronda por cliente + ronda + início programado + RE; EXECUÇÃO é concluída", () => {
  const a = R.lerAnaliticas(ANALITICAS);
  assert.equal(a.erro, undefined);
  assert.equal(a.rondas.length, 6);
  assert.equal(a.de, "2026-12-01");
  assert.equal(a.ate, "2026-12-03");
  const primeira = a.rondas[0];
  assert.equal(primeira.pontos, 2);
  assert.equal(primeira.sit, "realizada");
  assert.equal(a.rondas.find(r => r.sitronda === "EXECUÇÃO").sit, "concluida");
  assert.ok(R.feita(a.rondas.find(r => r.sitronda === "EXECUÇÃO")));
  assert.match(R.lerAnaliticas([["X"], [1]]).erro, /SITRONDA/);
});

test("resumo: feitas × não feitas, estouro e justificativas, tempo médio, clientes por turno, motivo e submotivo", () => {
  const s = R.resumoAnaliticas(R.lerAnaliticas(ANALITICAS).rondas);
  assert.equal(s.total, 6);
  assert.equal(s.feitas, 3); // realizada + estouro + concluída
  assert.equal(s.naoFeitas, 3);
  assert.equal(s.estouro, 1);
  assert.deepEqual(s.estouroJust, { Justificada: 0, Pendente: 0, "Sem justificativa": 1 }, "estouro com '-' é sem justificativa");
  assert.deepEqual(s.naoFeitasJust, { Justificada: 1, Pendente: 1, "Sem justificativa": 1 });
  assert.equal(s.totalPedem, 4);
  assert.equal(s.tempoMedio, 45); // 30 e 60 min; a concluída sem fim fica de fora
  assert.equal(s.tempoAmostra, 2);
  assert.equal(s.clientes, 2);
  assert.equal(s.clientesNoturno, 2); // COND A e COND B têm ronda noturna
  assert.equal(s.clientesDiurno, 1);
  assert.equal(s.clientesAmbos, 1, "COND B tem ronda diurna e noturna");
  assert.deepEqual(s.motivos.map(m => [m.nome, m.n]), [["RONDA NÃO EFETUADA", 2], ["APOIO NA PORTARIA", 1]]);
  assert.deepEqual(s.submotivos.map(m => [m.nome, m.n]), [["Chuva", 2], ["Sem descrição", 1]], "maiúsculas e espaços não separam; 'R' não diz nada");
  const b = s.porCliente.find(c => c.cliente === "COND B");
  assert.deepEqual([b.total, b.feitas, b.naoFeitas, b.semJust], [3, 1, 2, 1]);
  assert.equal(s.porCliente[0].cliente, "COND B", "quem menos faz ronda vem primeiro");
});

test("filtro por período, turno, área e cliente", () => {
  const L = R.lerAnaliticas(ANALITICAS).rondas;
  assert.equal(R.filtrar(L, { de: "2026-12-02", ate: "2026-12-02" }).length, 2);
  assert.equal(R.filtrar(L, { turno: "DIURNO" }).length, 2);
  assert.equal(R.filtrar(L, { area: "oseas - diurno" }).length, 2);
  assert.equal(R.filtrar(L, { area: "OSEAS" }).length, 2, "a área do painel vem sem o turno");
  assert.equal(R.filtrar(L, { area: "PAULO SERGIO" }).length, 4, "e sem acento");
  assert.equal(R.filtrar(L, { cliente: "COND A" }).length, 3);
});

test("validar: o servidor refaz a situação pela SITRONDA, corta textos e recusa ronda sem data", () => {
  const L = R.lerAnaliticas(ANALITICAS).rondas;
  const v = R.validar("analiticas", L.map(r => Object.assign({}, r, { sit: "realizada", desc: (r.desc || "") + "x".repeat(500) })));
  assert.equal(v.dados.length, 6);
  assert.equal(v.dados.find(r => r.sitronda === "PERDIDA").sit, "perdida", "não confia no sit mandado");
  assert.ok(v.dados.every(r => r.desc.length <= 300));
  assert.match(R.validar("analiticas", [{ cliente: "X", prog: "ontem" }]).erro, /início programado/);
  assert.match(R.validar("cadastradas", [{ local: "X" }]).erro, /ponto/i);
  assert.match(R.validar("outro", [1]).erro, /desconhecido/);
});

// ── API ─────────────────────────────────────────────────────────────────────
const usuarios = () => [
  { user_key: "joaoygor", ativo: true },
  { user_key: "carlos", ativo: true, perms: {} },
  { user_key: "liberada", ativo: true, perms: { guias: { editronda: true } } },
  { user_key: "semguia", ativo: true, perms: { guias: { ronda: false, editronda: true } } },
  { user_key: "novaadmin", nome: "Nova Admin", ativo: true, perms: { admin: true } },
  { user_key: "bloqueada", ativo: false, perms: { guias: { editronda: true } } }
];
const base = () => ({ app_users: usuarios(), ronda_relatorios: [], fm_auditoria: [] });
const pedir = o => chamar(rh, Object.assign({}, o, { query: Object.assign({ modulo: "ronda" }, o.query || {}) }));
const RONDAS = () => R.lerAnaliticas(ANALITICAS).rondas;

test("rh.js desvia ?modulo=ronda; sem token não passa; rota desconhecida 404", async () => {
  supabaseFalso(base());
  assert.equal((await pedir({ query: { t: "dados" } })).statusCode, 401);
  const x = await pedir({ query: { t: "nada" }, usuario: "joaoygor" });
  assert.equal(x.statusCode, 404);
});

test("importar: administrador grava e substitui o mesmo tipo; fica registrado; todo mundo lê", async () => {
  const tabelas = base();
  supabaseFalso(tabelas);
  const r = await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { tipo: "analiticas", dados: RONDAS(), arquivo: "Rondas Analíticas.xlsx" } });
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.linhas, 6);
  assert.equal(r.body.de, "2026-12-01");
  assert.equal(r.body.ate, "2026-12-03");
  const c = await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { tipo: "cadastradas", dados: R.lerCadastradas(CADASTRADAS).pontos } });
  assert.equal(c.statusCode, 200);
  // de novo, com menos rondas: substitui
  const r2 = await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { tipo: "analiticas", dados: RONDAS().slice(0, 2) } });
  assert.equal(r2.statusCode, 200);
  assert.equal(tabelas.ronda_relatorios.length, 2);
  assert.equal(tabelas.ronda_relatorios.find(x => x.tipo === "analiticas").linhas, 2);
  assert.equal(tabelas.fm_auditoria.filter(a => a.acao === "RONDA_IMPORTADA").length, 3);
  const d = await pedir({ query: { t: "dados" }, usuario: "carlos" });
  assert.equal(d.statusCode, 200);
  assert.equal(d.body.podeImportar, false);
  assert.equal(d.body.analiticas.dados.length, 2);
  assert.equal(d.body.cadastradas.dados.length, 3);
});

test("quem importa: administrador fixo, administrador da tela e quem tem editronda; guia Ronda desligada fecha tudo", async () => {
  const casos = { joaoygor: 200, novaadmin: 200, liberada: 200, carlos: 403, semguia: 403, bloqueada: 401 }; // bloqueada: o rh.js barra antes (recusarSeBloqueado)
  for (const [u, st] of Object.entries(casos)) {
    supabaseFalso(base());
    const r = await pedir({ method: "POST", query: { t: "importar" }, usuario: u, body: { tipo: "cadastradas", dados: R.lerCadastradas(CADASTRADAS).pontos } });
    assert.equal(r.statusCode, st, u);
  }
  supabaseFalso(base());
  assert.equal((await pedir({ query: { t: "dados" }, usuario: "semguia" })).statusCode, 403);
  assert.equal((await pedir({ query: { t: "dados" }, usuario: "liberada" })).body.podeImportar, true);
});

test("importar recusa tipo errado, dados ruins e relatório grande demais", async () => {
  supabaseFalso(base());
  const ruim = async body => (await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body })).statusCode;
  assert.equal(await ruim({ tipo: "x", dados: [] }), 400);
  assert.equal(await ruim({ tipo: "analiticas" }), 400);
  assert.equal(await ruim({ tipo: "analiticas", dados: [{ cliente: "A", prog: "ontem" }] }), 400);
  assert.equal(await ruim({ tipo: "analiticas", dados: new Array(40001).fill({}) }), 413);
});

test("antes do SQL rodar: 503 SEM_TABELA, para a tela explicar", async () => {
  supabaseFalso(base());
  global.fetch = (orig => async (url, init) => (String(url).includes("/ronda_relatorios")
    ? { ok: false, status: 404, json: async () => ({}), text: async () => '{"code":"PGRST205","message":"Could not find the table \'public.ronda_relatorios\'"}' }
    : orig(url, init)))(global.fetch);
  const r = await pedir({ query: { t: "dados" }, usuario: "joaoygor" });
  assert.equal(r.statusCode, 503);
  assert.equal(r.body.codigo, "SEM_TABELA");
});

test("SQL: tabela com RLS, só o service_role, um relatório por tipo", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "docs", "ronda-banco.sql"), "utf8");
  assert.match(sql, /create table if not exists public\.ronda_relatorios/);
  assert.match(sql, /tipo\s+text primary key check \(tipo in \('cadastradas', 'analiticas'\)\)/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.ronda_relatorios from anon, authenticated/);
});

// ── index.html e tela ───────────────────────────────────────────────────────
const HTML = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8").replace(/\r\n/g, "\n");
test("index.html: guia Ronda no menu Operação, página, título, carga e módulo", () => {
  const oper = HTML.slice(HTML.indexOf('<div class="nav-cat" data-cat="oper">'), HTML.indexOf('<div class="nav-cat" data-cat="gestao">'));
  assert.match(oper, /<div class="ni" data-pg="ronda" onclick="navTo\('ronda',this\)">/);
  assert.ok(HTML.includes('<div class="page" id="pg-ronda">'));
  assert.ok(HTML.includes('<div id="ronda-content">'));
  assert.ok(HTML.includes('ronda:"Ronda"'));
  assert.ok(HTML.includes('else if(p==="ronda"){if(typeof rondaLoad==="function")rondaLoad();}'), "carrega ao abrir");
  assert.ok(HTML.includes('ronda:()=>{if(typeof rondaRender==="function")rondaRender();}'), "o filtro do painel redesenha a guia");
  assert.ok(HTML.includes('<link rel="stylesheet" href="/assets/ronda/ronda.css"><script src="/assets/ronda/ronda-regras.js"></script><script src="/assets/ronda/ronda.js"></script>'));
  assert.ok(HTML.includes('{k:"editronda",nome:"Ronda"'), "Configurações › Pode editar › Ronda");
});

function navegador(resposta, st) {
  const els = {};
  const el = id => (els[id] = els[id] || { id, innerHTML: "", dataset: {}, addEventListener() {}, value: "" });
  const pedidos = [];
  const ctx = {
    console, Date, Math, JSON, Promise, Set, Map, Object, Array, String, Number, Uint8Array,
    sessionStorage: { _: { userKey: "joaoygor" }, getItem(k) { return this._[k] || null; }, setItem(k, v) { this._[k] = String(v); } },
    document: { readyState: "complete", addEventListener() {}, getElementById: id => (id === "ronda-content" ? el(id) : null) },
    fetch: async (url) => { pedidos.push(url); return { ok: true, status: 200, json: async () => resposta }; }
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  // o filtro do painel (no index.html é o const ST global)
  ctx.ST = st || { turno: "TODOS", area: "", sd: new Date(2026, 11, 1), ed: new Date(2026, 11, 3) };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "assets", "ronda", "ronda-regras.js"), "utf8").replace(/typeof module !== "undefined" && module\.exports/, "false"), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "assets", "ronda", "ronda.js"), "utf8"), ctx);
  return { ctx, els, pedidos };
}
const espera = () => new Promise(r => setTimeout(r, 0));
const RESP = () => ({ ok: true, podeImportar: true,
  analiticas: { tipo: "analiticas", dados: RONDAS(), de: "2026-12-01", ate: "2026-12-03", importado_em: "2026-12-15T12:00:00Z", importado_por: "joaoygor" },
  cadastradas: { tipo: "cadastradas", dados: R.lerCadastradas(CADASTRADAS).pontos, importado_em: "2026-12-15T12:00:00Z", importado_por: "joaoygor" } });
const clique = (ctx, ro, extra) => ctx._rondaAcao({ dataset: Object.assign({ ro }, extra || {}), tagName: "DIV", getAttribute: () => "button" });

test("tela: carrega, mostra os cards pedidos e as tabelas; sem permissão não mostra o botão de importar", async () => {
  const { ctx, els, pedidos } = navegador(RESP());
  ctx.rondaLoad();
  await espera(); await espera();
  assert.equal(pedidos.length, 1);
  const h = els["ronda-content"].innerHTML;
  for (const t of ["Clientes com ronda por turno", "Rondas feitas × não feitas", "Estouro de tempo", "Tempo médio da ronda", "Justificativas",
    "Motivo (MOTIVOOCORLOCAL)", "Submotivo (DESCRICAOOCORRENCIA)", "Por cliente",
    "Clientes com ronda", "Pontos de ronda cadastrados", "Pontos cadastrados por cliente", "📥 Importar relatório"]) assert.ok(h.includes(t), t);
  assert.match(h, /☀️ Diurno <b>1<\/b>/);
  assert.match(h, /🌙 Noturno <b>2<\/b>/);
  assert.match(h, /🔁 Nos dois turnos <b>1<\/b>/);
  assert.match(h, /Diurno \+ Noturno passa do total/);
  assert.match(h, /45 min/);
  assert.ok(!/<select|type="date"/.test(h), "sem filtros próprios: vale o do painel");
  assert.match(h, /Filtro do painel: <b>01\/12\/2026 a 03\/12\/2026<\/b>/);
  ctx.rondaLoad(); await espera();
  assert.equal(pedidos.length, 1, "abrir de novo logo depois não busca outra vez");
  const sem = navegador(Object.assign(RESP(), { podeImportar: false }));
  sem.ctx.rondaLoad(); await espera(); await espera();
  assert.ok(!sem.els["ronda-content"].innerHTML.includes("Importar relatório"));
});

test("tela: o filtro do painel (período, turno e área) muda os números", async () => {
  const b = navegador(RESP(), { turno: "DIURNO", area: "OSEAS", sd: new Date(2026, 11, 2), ed: new Date(2026, 11, 3) });
  b.ctx.rondaLoad(); await espera(); await espera();
  const h = b.els["ronda-content"].innerHTML;
  assert.match(h, /☀️ Diurno · Área OSEAS/);
  assert.match(h, /· 2 rondas programadas/);
  const fora = navegador(RESP(), { turno: "TODOS", area: "", sd: new Date(2026, 11, 10), ed: new Date(2026, 11, 10) });
  fora.ctx.rondaLoad(); await espera(); await espera();
  assert.match(fora.els["ronda-content"].innerHTML, /Nenhuma ronda no filtro do painel. O relatório importado vai de <b>01\/12\/2026<\/b> a <b>03\/12\/2026<\/b>/);
});

test("tela: cada card abre a lista das rondas e clicar de novo fecha", async () => {
  const { ctx, els } = navegador(RESP());
  ctx.rondaLoad(); await espera(); await espera();
  clique(ctx, "det", { t: "naofeitas" });
  let h = els["ronda-content"].innerHTML;
  assert.match(h, /id="ro-det"/);
  assert.match(h, /Rondas não feitas <span class="ro-dica">3 rondas/);
  clique(ctx, "det", { t: "estouro" });
  h = els["ronda-content"].innerHTML;
  assert.match(h, /Rondas com estouro de tempo <span class="ro-dica">1 ronda</, "abre já em Sem justificativa");
  clique(ctx, "det", { t: "just" });
  clique(ctx, "detop", { v: "Pendente" });
  assert.match(els["ronda-content"].innerHTML, /Justificativas — rondas não feitas e com estouro <span class="ro-dica">1 ronda</);
  clique(ctx, "det", { t: "clientes" });
  assert.match(els["ronda-content"].innerHTML, /Rondas diurnas/);
  clique(ctx, "det", { t: "cliente", v: "COND B" });
  assert.match(els["ronda-content"].innerHTML, /Cliente: COND B <span class="ro-dica">3 rondas/);
  assert.match(els["ronda-content"].innerHTML, /não encerrada/, "concluída (EXECUÇÃO) sem horário de fim");
  clique(ctx, "det", { t: "motivo", v: "RONDA NÃO EFETUADA" });
  assert.match(els["ronda-content"].innerHTML, /Motivo: RONDA NÃO EFETUADA <span class="ro-dica">2 rondas/);
  clique(ctx, "det", { t: "motivo", v: "RONDA NÃO EFETUADA" });
  assert.doesNotMatch(els["ronda-content"].innerHTML, /id="ro-det"/, "clicar de novo fecha");
  clique(ctx, "cadtodos");
  assert.match(els["ronda-content"].innerHTML, /<ol><li>PONTO 01 - PORTARIA<\/li>/, "os cards das Cadastradas abrem os pontos de todos");
});

test("tela: nada importado ainda explica em vez de mostrar zeros", async () => {
  const { ctx, els } = navegador({ ok: true, podeImportar: false, cadastradas: null, analiticas: null });
  ctx.rondaLoad(); await espera(); await espera();
  assert.match(els["ronda-content"].innerHTML, /Rondas Analíticas<\/b> ainda não foi importado/);
  assert.match(els["ronda-content"].innerHTML, /Rondas Cadastradas<\/b> ainda não foi importado/);
});
