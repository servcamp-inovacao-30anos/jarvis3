// Filtro de posto da Programação: a lista tem de mostrar TODOS os postos.
// Houve um limite de 60 e os do fim do alfabeto sumiam (só apareciam digitando).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const html = fs.readFileSync(path.join(__dirname, "..", "ferias.html"), "utf8");
const trecho = html.slice(html.indexOf("function filtraPostos("), html.indexOf("function ligaPostos("));

function abrir(postos, digitado) {
  const itens = [];
  const caixa = { classList: { remove() {} }, appendChild: (b) => itens.push(b), set innerHTML(v) { itens.length = 0; } };
  const contexto = {
    postosConhecidos: () => postos,
    filtrar: () => [],
    contaRows: () => 1,
    caixaDaLista: () => caixa,
    casaDe: () => ({ appendChild() {} }),
    posicionaLista() {},
    fechaLista() {},
    document: { createElement: () => ({ dataset: {}, classList: { add() {} } }) },
  };
  vm.createContext(contexto);
  vm.runInContext("let LISTA_ALVO, LISTA_IDX;\n" + trecho, contexto);
  contexto.abreListaDePostos({ value: digitado, closest: () => null });
  return itens.map((b) => b.dataset.valor);
}

const postos = Array.from({ length: 150 }, (_, i) => "POSTO " + String(i).padStart(3, "0"));

test("filtro de posto: sem digitar nada, a lista traz todos os postos", () => {
  assert.deepStrictEqual(abrir(postos, ""), postos);
});

test("filtro de posto: digitando, traz só os que combinam", () => {
  assert.deepStrictEqual(abrir(postos, "posto 149"), ["POSTO 149"]);
});
