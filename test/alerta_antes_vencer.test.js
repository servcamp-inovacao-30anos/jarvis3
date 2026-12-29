// Alerta "antes de vencer": saída marcada com o período aquisitivo ainda correndo pede aceitar ou recusar.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const html = fs.readFileSync(path.join(__dirname, "..", "ferias.html"), "utf8");
const trecho = html.slice(html.indexOf("const CORTE_60_DIAS"), html.indexOf("function recalcularAlerta("));
const contexto = {
  somarDias: (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); },
};
vm.createContext(contexto);
vm.runInContext(trecho, contexto);

// período que vence em 08/09/2027 (o exemplo da Joyce); escala 12x36 para não entrar a regra do fim de semana
const linha = (mais) => Object.assign({ situacao: "ativo", escala: "12x36", fim_aquisitivo: "2027-09-08",
  prazo_legal: "2028-09-07", data_saida: null, data_saida_2: null }, mais);
const abertos = (r) => Array.from(contexto.motivosAbertos(r));

test("saída em 12/05/2027 com férias vencendo em 08/09/2027 gera o alerta", () => {
  assert.deepStrictEqual(abertos(linha({ data_saida: "2027-05-12" })), ["antes"]);
});

test("no último dia do período ainda alerta; no dia seguinte, não", () => {
  assert.deepStrictEqual(abertos(linha({ data_saida: "2027-09-08" })), ["antes"]);
  assert.deepStrictEqual(abertos(linha({ data_saida: "2027-09-09" })), []);
});

test("aceitar a data tira o alerta", () => {
  assert.deepStrictEqual(abertos(linha({ data_saida: "2027-05-12", excecao_ok: true })), []);
});

test("saídas de 2026 e quem não está ativo ficam sem o alerta", () => {
  assert.deepStrictEqual(abertos(linha({ fim_aquisitivo: "2026-12-30", data_saida: "2026-11-10" })), []);
  assert.deepStrictEqual(abertos(linha({ situacao: "afastado", data_saida: "2027-05-12" })), []);
});
