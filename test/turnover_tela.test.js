// Turnover na tela (assets/turnover/turnover.js e o index.html): a ligação com a Visão Geral, RH › Desligamentos
// e o Painel RH, o card num navegador de mentira e a importação com prévia. O que mais importa: o card nunca mostra
// um mês que o SAR2G ainda não tem como se fosse zero, e Desligamentos e Turnover vêm da mesma lista.
// Dados inventados.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const RAIZ = path.join(__dirname, "..");
const HTML = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8").replace(/\r\n/g, "\n");
const JS = fs.readFileSync(path.join(RAIZ, "assets", "turnover", "turnover.js"), "utf8");

// ── ligação com o index.html ─────────────────────────────────────────────────

test("o módulo é carregado e a faixa Indicadores de pessoas fica logo abaixo dos KPIs do topo", () => {
  assert.match(HTML, /<link rel="stylesheet" href="\/assets\/turnover\/turnover\.css"><script src="\/assets\/turnover\/turnover\.js"><\/script>/);
  const det = HTML.indexOf('<div class="det-panel" id="det-vg">');
  const faixa = HTML.indexOf('<div class="vg-sec vg-pessoas"');
  // desativada por enquanto (10/12/2026): a faixa continua no lugar, mas escondida
  assert.ok(HTML.includes('<div class="vg-sec vg-pessoas" hidden style="display:none">'), "faixa Indicadores de pessoas desativada");
  const op = HTML.indexOf('<div class="vg-sec-lbl vg-s-op">');
  assert.ok(det > 0 && faixa > det && op > faixa, "faixa entre o detalhe dos KPIs e o Operacional");
  const bloco = HTML.slice(faixa, op);
  assert.match(bloco, /class="oc-row oc-row-dest"/);
  assert.match(bloco, /id="vgTurn"[^>]*onclick="toDetalhe\(\)"/);
  assert.match(bloco, /tabindex="0"/);
  // a etiqueta não pode ser a roxa de RH: o teste da fileira de RH procura a primeira vg-s-rh da página
  assert.doesNotMatch(bloco, /vg-s-rh/);
});

test("Visão Geral: updOC desenha o card, e vgCardsMes não escreve mais Desligamentos nem Turnover", () => {
  const upd = HTML.match(/\nfunction updOC\(\)\{[\s\S]*?\n\}\n/)[0];
  assert.match(upd, /vgCardsMes\(\);\n  if\(typeof toCardRender==="function"\)toCardRender\(\);/);
  const mes = HTML.match(/\nfunction vgCardsMes\(\)\{[\s\S]*?\n\}\n/)[0];
  assert.doesNotMatch(mes, /set\("ocDesl"|ocTurn/);
});

test("RH › Desligamentos: números pelo SAR2G, lista do SAR2G e o lançamento à mão avisado", () => {
  const r = HTML.match(/\nfunction rhDesRender\(\)\{[\s\S]*?\n\}\n/)[0];
  assert.match(r, /toRhDesl\(\)/);
  assert.doesNotMatch(r, /rd-turn|ativosN|RH_DES/);
  assert.match(HTML, /function rhDesLoad\(\)\{\n  if\(typeof toCarregar==="function"\)toCarregar\(\);/);
  const pg = HTML.slice(HTML.indexOf('<div class="page" id="pg-rhdesl">'), HTML.indexOf('<div class="page" id="pg-rhres">'));
  for (const id of ["to-rh-box", "to-rh-tbl", "s-to-rh", "rd-motivos-per", "rd-cargos-per", "rd-mes", "rd-pedidos", "rd-demit", "rd-turn"]) assert.match(pg, new RegExp('id="' + id + '"'), id);
  assert.match(pg, /não entra nas contas/);
  assert.match(pg, /Lançamentos do RH \(à mão\)/);
});

test("Painel RH — Diretoria: desligamentos do SAR2G e o turnover do período pela mesma conta", () => {
  const load = HTML.match(/\nfunction rhDashLoad\(silencioso\)\{[\s\S]*?\n\}\n/)[0];
  assert.doesNotMatch(load, /get\("desligamentos"\)/);
  assert.match(load, /const _desl=typeof toComoLancamentos==="function"\?toComoLancamentos\(\):null;/);
  assert.match(load, /desl:_desl\|\|\[\],deslFalhou:_desl===null/); // lista que não veio mostra —, não 0
  assert.match(HTML, /textContent=RDASH\.deslFalhou\?"—":desl\.length;/);
  const render = HTML.match(/\nfunction rhDashRender\(\)\{[\s\S]*?\n\}\n/)[0];
  assert.match(render, /toTurnoverPeriodo\(ST\.sd,ST\.ed,ST\.area\)/);
  assert.doesNotMatch(render, /desl\.length\/ativosN/);
  assert.match(HTML, /id="rd-k-turns"/);
});

test("o batimento pede os dias MAIS RECENTES do quadro e devolve em ordem crescente", async () => {
  const fetchReal = global.fetch;
  process.env.SUPABASE_URL = "https://falso.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "chave-falsa";
  delete process.env.AUTH_SECRET; // modo de graça: o batimento responde sem token
  const pedidos = [];
  const dias = [];
  for (let i = 0; i < 450; i++) dias.push({ dia: new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10), ativos: 500 + (i % 7) });
  global.fetch = async url => {
    const u = String(url);
    pedidos.push(u);
    let corpo = [];
    if (u.includes("/rest/v1/hist_efetivo")) {
      const desc = /order=dia\.desc/.test(u);
      const lim = Number((u.match(/limit=(\d+)/) || [])[1] || 1e9);
      corpo = (desc ? dias.slice().reverse() : dias).slice(0, lim);
    } else if (u.includes("/rpc/vg_extras")) corpo = {};
    return { ok: true, status: 200, json: async () => corpo, text: async () => JSON.stringify(corpo) };
  };
  try {
    delete require.cache[require.resolve("../api/hq")];
    const hq = require("../api/hq");
    let dados;
    await hq({ method: "GET", query: {}, headers: {} }, { status() { return this; }, json(d) { dados = d; return this; }, setHeader() {} });
    assert.ok(pedidos.some(u => /hist_efetivo\?select=dia,ativos&order=dia\.desc&limit=400/.test(u)));
    assert.equal(dados.histEfetivo.length, 400);
    assert.equal(dados.histEfetivo[399].dia, dias[449].dia, "o último é o dia mais novo");
    assert.ok(dados.histEfetivo.every((x, i, a) => !i || a[i - 1].dia < x.dia), "em ordem crescente");
  } finally { global.fetch = fetchReal; }
});

// ── navegador de mentira ─────────────────────────────────────────────────────

function elemento(id) {
  return {
    id, innerHTML: "", textContent: "", className: "", title: "", hidden: false, value: "", disabled: false, checked: false,
    querySelector(sel) { return this.innerHTML.includes('class="' + sel.replace(/^\./, "")) ? {} : null; },
    setAttribute(k, v) { this[k] = v; }, addEventListener() {}, click() { this.clicou = true; },
    remove() { this.removido = true; }
  };
}
function navegador(extra) {
  const els = {}, corpo = [], toasts = [], chamadas = [];
  const ids = ["vgTurn", "ocDeslV", "ocDeslSub", "to-rh-box", "rd-mes", "rd-mess", "rd-pedidos", "rd-pedidoss", "rd-demit", "rd-turn",
    "rd-motivos", "rd-cargos", "rd-motivos-per", "rd-cargos-per", "to-rh-tbl", "s-to-rh"];
  ids.forEach(id => { els[id] = elemento(id); });
  const document = {
    getElementById: id => els[id] || corpo.find(e => e.id === id && !e.removido) || null,
    createElement: () => elemento(""),
    querySelector: () => null,
    body: { appendChild: e => { corpo.push(e); } },
    addEventListener() {}, removeEventListener() {}
  };
  const ctx = Object.assign({
    document, console, Promise, Map, Set, JSON, Math, Date, Object, Array, String, Number, isFinite, encodeURIComponent, setTimeout,
    hqToast: t => toasts.push(t), alert: t => toasts.push(t),
    DASHBOARD_DATA: { ativos: [] }, VG: { histEfetivo: [] }, ST: { pg: "visao" }, MT_CACHE: null,
    fetch: async (url, init) => { chamadas.push({ url, init }); return ctx._responder(url, init); }
  }, extra || {});
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(JS, ctx);
  return { ctx, els, corpo, toasts, chamadas };
}
const resposta = (status, j) => ({ ok: status < 400, status, json: async () => j });
const espera = () => new Promise(r => setImmediate(r));

// quadro de 100 pessoas desde 2025; demissões de junho a outubro de 2026 (o SAR2G ainda sem novembro)
function cenario() {
  const ativos = [];
  for (let i = 1; i <= 100; i++) ativos.push({ RE: i, NOME: "P" + i, ADMISSAO: i <= 96 ? "2025-01-10" : "2026-10-0" + (i - 95), EMPRESA: "SERV CAMP FACILITES", AREA: i <= 50 ? "FRANK PIMENTEL" : "CARLOS NOGUEIRA" });
  const dem = [];
  const mk = (re, adm, d, causa, sup, exp) => ({ re, cod_empresa: 778, dt_admissao: adm, dt_demissao: d, cargo: "PORTEIRO (A)", empresa: "SERV CAMP FACILITES", supervisor: sup || "FRANK PIMENTEL", motivo: null, causa, experiencia: !!exp, nome: "SAIU " + re });
  dem.push(mk(201, "2024-01-01", "2026-06-10", "INIC.EMPREGADO S/ JUSTA CAUSA"));
  dem.push(mk(202, "2026-09-01", "2026-09-20", "FIM ANTECIPADO C.T.- EMPRESA", "EDNEY FERRAZ", true));
  dem.push(mk(203, "2024-01-01", "2026-09-25", "ABANDONO DE EMPREGO", "CARLOS NOGUEIRA"));
  dem.push(mk(204, "2024-01-01", "2026-10-15", "INIC.EMPREGADO S/ JUSTA CAUSA"));
  dem.push(mk(205, "2024-01-01", "2026-10-30", "ACORDO"));
  return { ativos, dem };
}
const lista = (dem, extra) => Object.assign({ ok: true, comNomes: true, podeImportar: true, demissoes: dem, status: { total: dem.length, de: dem[0].dt_demissao, ate: dem[dem.length - 1].dt_demissao, importadoEm: "2026-11-27T18:00:00Z", importadoPor: "joaoygor" } }, extra || {});
const mesRef = ym => () => ({ ini: new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1) });

test("card: o mês escolhido ainda sem SAR2G mostra o último mês coberto e diz por quê", async () => {
  const { ativos, dem } = cenario();
  const b = navegador({ DASHBOARD_DATA: { ativos }, comMesRef: mesRef("2026-12") });
  b.ctx._responder = () => resposta(200, lista(dem));
  b.ctx.toCardRender(); // primeira vez: pede a lista
  assert.match(b.els.vgTurn.innerHTML, /Carregando/);
  await espera(); await espera();
  const h = b.els.vgTurn.innerHTML;
  assert.match(h, /outubro\/2026/);
  assert.match(h, /Dezembro ainda não tem demissões no SAR2G/);
  assert.match(h, /30\/10\/2026/);
  // outubro: 4 admissões (P97..P100) e 2 desligamentos
  assert.match(h, /<b>4<\/b> admissões/);
  assert.match(h, /<b>2<\/b> desligamentos/);
  assert.equal(b.els.ocDeslV.textContent, 2);
  assert.match(b.els.ocDeslSub.textContent, /em outubro · SAR2G/);
  assert.match(b.els.vgTurn.className, /\bto-(ok|perto|acima)\b/);
  assert.equal(b.chamadas.filter(c => /t=lista/.test(c.url)).length, 1);
  b.ctx.toCardRender(); // o batimento chama de novo: nada de pedir a lista outra vez
  assert.equal(b.chamadas.filter(c => /t=lista/.test(c.url)).length, 1);
});

test("card: mês com dados não tem aviso; setembro compara com agosto e conta o de experiência", async () => {
  const { ativos, dem } = cenario();
  dem.push({ re: 206, cod_empresa: 778, dt_admissao: "2024-01-01", dt_demissao: "2026-08-12", cargo: "ZELADOR", supervisor: "FRANK PIMENTEL", causa: "ACORDO", experiencia: false, nome: "SAIU 206" });
  dem.push({ re: 207, cod_empresa: 778, dt_admissao: "2024-01-01", dt_demissao: "2026-07-12", cargo: "ZELADOR", supervisor: "FRANK PIMENTEL", causa: "ACORDO", experiencia: false, nome: "SAIU 207" });
  dem.sort((a, b) => a.dt_demissao.localeCompare(b.dt_demissao));
  const b = navegador({ DASHBOARD_DATA: { ativos }, comMesRef: mesRef("2026-09") });
  b.ctx._responder = () => resposta(200, lista(dem));
  b.ctx.toCarregar(); await espera(); await espera();
  const h = b.els.vgTurn.innerHTML;
  assert.match(h, /setembro\/2026/);
  assert.doesNotMatch(h, /to-aviso/);
  assert.match(h, /vs agosto/);
  assert.match(h, /1 no contrato de experiência \(50%\)/);
  assert.equal(b.els.ocDeslV.textContent, 2);
  assert.match(b.els.ocDeslSub.textContent, /no mês setembro/);
});

test("card: mês antes do relatório ou num buraco entre importações não vira 0 verde", async () => {
  const { ativos, dem } = cenario(); // demissões em junho, setembro e outubro: julho e agosto ficaram de fora
  const b = navegador({ DASHBOARD_DATA: { ativos }, comMesRef: mesRef("2026-04") });
  b.ctx._responder = () => resposta(200, lista(dem));
  b.ctx.toCarregar(); await espera(); await espera();
  assert.match(b.els.vgTurn.innerHTML, /junho\/2026/);
  assert.match(b.els.vgTurn.innerHTML, /começa em 01\/06\/2026: abril fica de fora/);
  const c = navegador({ DASHBOARD_DATA: { ativos }, comMesRef: mesRef("2026-08") });
  c.ctx._responder = () => resposta(200, lista(dem));
  c.ctx.toCarregar(); await espera(); await espera();
  assert.match(c.els.vgTurn.innerHTML, /junho\/2026/);
  assert.match(c.els.vgTurn.innerHTML, /Agosto não tem demissões no relatório importado/);
});

test("card: antes do SQL rodar (SEM_TABELA) não inventa número", async () => {
  const { ativos } = cenario();
  const b = navegador({ DASHBOARD_DATA: { ativos }, comMesRef: mesRef("2026-11") });
  b.ctx._responder = () => resposta(503, { codigo: "SEM_TABELA", error: "x" });
  b.ctx.toCarregar(); await espera(); await espera();
  assert.match(b.els.vgTurn.innerHTML, /ainda não foi importado/);
  assert.equal(b.els.ocDeslV.textContent, "—");
});

test("detalhe: a conta aberta, mês a mês e quem saiu (com nome só se o servidor mandou)", async () => {
  const { ativos, dem } = cenario();
  const b = navegador({ DASHBOARD_DATA: { ativos }, comMesRef: mesRef("2026-09") });
  b.ctx._responder = () => resposta(200, lista(dem));
  b.ctx.toCarregar(); await espera(); await espera();
  b.ctx.toDetalhe();
  const modal = b.corpo.find(e => e.id === "toModal");
  assert.ok(modal, "abriu a janela");
  assert.match(modal.innerHTML, /Conta padrão:<\/b> \(1 admissões \+ 2 desligamentos\) ÷ 2 ÷/);
  assert.match(modal.innerHTML, /Quem saiu em setembro \(2\)/);
  assert.match(modal.innerHTML, /SAIU 202/);
  assert.match(modal.innerHTML, /EDNEY FERRAZ <span class="to-mudo">\(hoje JEAN KLEBER\)/);
  assert.match(modal.innerHTML, /19 dias/); // tempo de casa de quem saiu na experiência
  // sem nomes: o servidor não mandou o campo e a tela avisa
  const semNome = dem.map(d => { const o = Object.assign({}, d); delete o.nome; return o; });
  const c = navegador({ DASHBOARD_DATA: { ativos }, comMesRef: mesRef("2026-09") });
  c.ctx._responder = () => resposta(200, lista(semNome, { comNomes: false, podeImportar: false }));
  c.ctx.toCarregar(); await espera(); await espera();
  c.ctx.toDetalhe();
  const m2 = c.corpo.find(e => e.id === "toModal");
  assert.doesNotMatch(m2.innerHTML, /Quem saiu/);
  assert.match(m2.innerHTML, /fica para quem tem acesso ao RH/);
});

test("RH › Desligamentos: números do mês, motivos legíveis e a lista do SAR2G", async () => {
  const { ativos, dem } = cenario();
  const b = navegador({ DASHBOARD_DATA: { ativos }, comMesRef: mesRef("2026-10"), ST: { pg: "rhdesl" } });
  b.ctx._responder = () => resposta(200, lista(dem));
  b.ctx.toCarregar(); await espera(); await espera();
  assert.equal(b.els["rd-mes"].textContent, 2);
  assert.equal(b.els["rd-pedidos"].textContent, 1);
  assert.match(b.els["rd-motivos"].innerHTML, /Pediu demissão<\/span><b>2<\/b>/);
  assert.match(b.els["rd-motivos"].innerHTML, /Dispensa na experiência/);
  assert.match(b.els["to-rh-tbl"].innerHTML, /SAIU 205/);
  assert.match(b.els["to-rh-box"].innerHTML, /Relatório de Demissão do SAR2G/);
});

test("Painel RH: as demissões no formato dos lançamentos e o turnover de um período por área", async () => {
  const { ativos, dem } = cenario();
  const b = navegador({ DASHBOARD_DATA: { ativos }, comMesRef: mesRef("2026-10") });
  b.ctx._responder = () => resposta(200, lista(dem));
  b.ctx.toCarregar(); await espera(); await espera();
  const L = b.ctx.toComoLancamentos();
  assert.equal(L.length, 5);
  const ed = L.find(x => x.re === 202);
  assert.equal(ed.area, "JEAN KLEBER");
  assert.equal(ed.tipo, "DEMITIDO");
  assert.equal(ed.data_desligamento, "2026-09-20");
  assert.equal(L.find(x => x.re === 201).tipo, "PEDIDO DE DEMISSÃO");
  const todos = b.ctx.toTurnoverPeriodo(new Date(2026, 8, 1), new Date(2026, 11, 31), "");
  assert.equal(todos.ate, "2026-10-30", "não passa do que o SAR2G cobre");
  assert.equal(todos.cortado, true);
  assert.equal(todos.desligamentos, 4);
  // setembro e outubro na área do Frank: 204 e 205 (o 202 era do Edney, área que foi para o Jean; o 203 é do Carlos)
  // área ainda com o nome de quem saiu no filtro do topo: vale a de quem assumiu
  assert.equal(b.ctx.toTurnoverPeriodo(new Date(2026, 8, 1), new Date(2026, 9, 31), "EDNEY FERRAZ").desligamentos, 1);
  const frank = b.ctx.toTurnoverPeriodo(new Date(2026, 8, 1), new Date(2026, 9, 31), "FRANK PIMENTEL");
  assert.equal(frank.desligamentos, 2);
  const jean = b.ctx.toTurnoverPeriodo(new Date(2026, 8, 1), new Date(2026, 9, 31), "JEAN KLEBER");
  assert.equal(jean.desligamentos, 1);
  assert.equal(frank.estimado, true);
});

test("outra pessoa entra na mesma aba: a lista (com nomes) da anterior é esquecida e pedida de novo", async () => {
  const { ativos, dem } = cenario();
  const ss = { userKey: "joaoygor" };
  const sessao = { aberta: [], caiu: [] };
  const b = navegador({
    DASHBOARD_DATA: { ativos }, comMesRef: mesRef("2026-10"),
    sessionStorage: { getItem: k => ss[k] || null },
    _abrirSessao: u => { ss.userKey = u; sessao.aberta.push(u); }, _sessaoExpirou: () => { sessao.caiu.push(1); }
  });
  let comNomes = true;
  b.ctx._responder = () => resposta(200, lista(comNomes ? dem : dem.map(d => { const o = Object.assign({}, d); delete o.nome; return o; }), { comNomes }));
  await b.ctx.toCarregar(); await espera();
  b.ctx.toDetalhe();
  assert.match(b.corpo.find(e => e.id === "toModal" && !e.removido).innerHTML, /SAIU 204/);
  // troca de pessoa pelo login (sem recarregar a página)
  comNomes = false;
  b.ctx._abrirSessao("carlos");
  assert.deepEqual(sessao.aberta, ["carlos"]);
  assert.ok(b.corpo.every(e => e.id !== "toModal" || e.removido), "a janela aberta fecha");
  await b.ctx.toCarregar(); await espera();
  b.ctx.toDetalhe();
  const m = b.corpo.filter(e => e.id === "toModal" && !e.removido).pop();
  assert.doesNotMatch(m.innerHTML, /SAIU 204/);
  assert.equal(b.chamadas.filter(c => /t=lista/.test(c.url)).length, 2, "pediu a lista de novo para a pessoa nova");
  // sessão caiu: esquece também
  b.ctx._sessaoExpirou("x");
  assert.equal(sessao.caiu.length, 1);
  assert.match((b.ctx.toCardRender(), b.els.vgTurn.innerHTML), /Carregando/);
});

test("importação: lê o Excel, mostra a prévia, e só grava ao confirmar (depois recarrega a lista)", async () => {
  const { ativos, dem } = cenario();
  const linhas = [["RE", "NOMEFUNCIONARIO", "DTADMISSAO", "DTDEMISSAO"], [1, "X", 46000, 46200]];
  class FR { readAsArrayBuffer() { this.onload({ target: { result: new ArrayBuffer(8) } }); } }
  const b = navegador({
    DASHBOARD_DATA: { ativos }, comMesRef: mesRef("2026-10"), ST: { pg: "rhdesl" }, FileReader: FR, Uint8Array,
    XLSX: { read: () => ({ SheetNames: ["Planilha1"], Sheets: { Planilha1: {} } }), utils: { sheet_to_json: () => linhas } }
  });
  b.ctx._responder = (url, init) => {
    if (/t=importar/.test(url)) {
      const c = JSON.parse(init.body);
      if (!c.confirmar) return resposta(200, { ok: true, previa: { lidas: 1, de: "2026-09-12", ate: "2026-09-12", porMes: { "2026-09": 1 }, novas: 1, atualizadas: 0, iguais: 0, ignoradas: 0, sumiram: 1, sumiramEx: [{ nome: "ANTIGA", dt_demissao: "2026-09-12", re: 9 }], empresas: ["SERV CAMP FACILITES"] } });
      return resposta(200, { ok: true, gravadas: 1, removidas: c.substituir ? 1 : 0 });
    }
    return resposta(200, lista(dem));
  };
  await b.ctx.toCarregar(); await espera();
  b.ctx.toImportarArquivo({ files: [{ name: "Desligamentos.xlsx" }] });
  await espera(); await espera();
  const p1 = b.chamadas.find(c => /t=importar/.test(c.url));
  assert.deepEqual(JSON.parse(p1.init.body), { linhas, arquivo: "Desligamentos.xlsx", confirmar: false, substituir: false });
  const prev = b.corpo.find(e => e.id === "toModal" && !e.removido);
  assert.match(prev.innerHTML, /Prévia do relatório/);
  assert.match(prev.innerHTML, /Tirar do painel <b>1<\/b>/);
  assert.match(prev.innerHTML, /ANTIGA/);
  const antes = b.chamadas.filter(c => /t=lista/.test(c.url)).length;
  b.ctx.toImportarConfirmar();
  await espera(); await espera(); await espera();
  const p2 = b.chamadas.filter(c => /t=importar/.test(c.url))[1];
  assert.equal(JSON.parse(p2.init.body).confirmar, true);
  assert.equal(JSON.parse(p2.init.body).substituir, false, "a caixa de tirar do painel vem desmarcada");
  assert.ok(b.toasts.some(t => /Relatório importado: 1 demissão/.test(t)));
  assert.equal(b.chamadas.filter(c => /t=lista/.test(c.url)).length, antes + 1, "recarregou a lista");
});
