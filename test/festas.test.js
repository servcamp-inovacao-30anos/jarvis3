// Tema de Ano Novo (assets/natal/anonovo.js): só aparece de 28/12 a 6/1 e ?tema=anonovo força a prévia.
// A neve de Natal (neve.js) foi retirada em 28/12/2026: o painel não pode voltar a carregá-la.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ANONOVO = fs.readFileSync(path.join(__dirname, "../assets/natal/anonovo.js"), "utf8");

function rodar(iso, busca, salvo) {
  const corpo = [];
  const el = () => ({ style: {}, setAttribute() {}, addEventListener() {}, appendChild(c) { (this.filhos = this.filhos || []).push(c); },
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }) }), remove() {} });
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(...a) { super(...(a.length ? a : [iso])); } static now() { return new RealDate(iso).getTime(); } }
  const store = Object.assign({}, salvo || {});
  const ctx = {
    Date: FakeDate, Math, String,
    location: { search: busca || "" },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: () => 0,
    document: {
      readyState: "complete",
      documentElement: { getAttribute: () => "light" },
      createElement: el,
      body: { appendChild: c => corpo.push(c) },
      addEventListener() {}
    },
    addEventListener() {}, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(ANONOVO, ctx);
  const ids = corpo.map(c => c.id);
  return { ids, ctx, faixa: corpo.find(c => c.id === "anonovo-faixa") };
}

test("a neve foi retirada: o arquivo não existe e o painel não o carrega", () => {
  assert.ok(!fs.existsSync(path.join(__dirname, "../assets/natal/neve.js")));
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  assert.ok(!html.includes("natal/neve.js"));
  assert.ok(html.includes('<script src="/assets/natal/anonovo.js" defer></script>'));
});

test("dezembro até o dia 27: nada aparece", () => {
  for (const d of ["2026-12-01T10:00:00", "2026-12-24T10:00:00", "2026-12-27T23:00:00"]) {
    assert.deepStrictEqual(rodar(d).ids, [], d);
  }
});

test("28/12 a 6/1: o Ano Novo, com a faixa do ano que chega", () => {
  for (const d of ["2026-12-28T00:30:00", "2026-12-29T10:00:00", "2026-12-31T08:00:00"]) {
    const x = rodar(d);
    assert.ok(x.ids.includes("anonovo-botao") && x.ids.includes("anonovo-faixa"), d);
    assert.match(x.faixa.filhos[0].innerHTML, /Feliz 2027/, d);
  }
  const a = rodar("2026-12-31T08:00:00");
  assert.ok(a.ids.includes("anonovo-botao") && a.ids.includes("anonovo-faixa"));
  assert.match(a.faixa.filhos[0].innerHTML, /Feliz 2027/);
  const b = rodar("2027-01-06T20:00:00");
  assert.ok(b.ids.includes("anonovo-botao"));
  assert.match(b.faixa.filhos[0].innerHTML, /Feliz 2027/);
});

test("fora da época: nada aparece", () => {
  for (const d of ["2027-01-07T10:00:00", "2026-11-30T10:00:00", "2026-07-15T10:00:00"]) {
    assert.deepStrictEqual(rodar(d).ids, [], d);
  }
});

test("?tema=anonovo força a prévia e a função de soltar fogos só existe nela", () => {
  const a = rodar("2026-07-15T10:00:00", "?tema=anonovo");
  assert.ok(a.ids.includes("anonovo-botao"));
  assert.strictEqual(typeof a.ctx._anoNovoFogo, "function");
  assert.deepStrictEqual(rodar("2026-07-15T10:00:00", "?tema=natal").ids, []);
  const c = rodar("2027-01-02T10:00:00");
  assert.strictEqual(typeof c.ctx._anoNovoFogo, "undefined");
});

test("só fogos: o confete foi retirado (28/12/2026)", () => {
  assert.ok(!/novoConfete|confetes\b/.test(ANONOVO));
  assert.match(ANONOVO, /function lancaFoguete\(/);
});

test("faixa fechada não volta no mesmo ano", () => {
  const { ids } = rodar("2027-01-02T10:00:00", "", { jarvis_anonovo_faixa_2027: "fechada" });
  assert.ok(ids.includes("anonovo-botao") && !ids.includes("anonovo-faixa"));
});
