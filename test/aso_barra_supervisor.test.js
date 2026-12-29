// ASO: a linha de cada supervisor mostra vencidos, vencem em 30 dias e sem registro.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const html = fs.readFileSync(path.join(__dirname, "..", "ferias.html"), "utf8");
const pega = (nome, ate) => html.slice(html.indexOf("function " + nome + "("), html.indexOf(ate));
const contexto = { escapar: (t) => String(t), ASO_SUP_LOGIN: null };
vm.createContext(contexto);
vm.runInContext(pega("asoContar", "function asoOrdenar(") + pega("asoBarra", "/* a data do último periódico é editável"), contexto);

const barra = (...status) => contexto.asoBarra({ nome: "SUPERVISOR", gente: status.map((s) => ({ status: s })) }, false);

test("a linha do supervisor mostra quantos estão sem registro", () => {
  assert.match(barra("vencido", "sem", "sem", "emdia"), /<span class="aso-tag sem">2 sem registro<\/span>/);
});

test("sem ninguém sem registro, a etiqueta não aparece", () => {
  assert.doesNotMatch(barra("vencido", "vence", "emdia"), /sem registro/);
});
