"use strict";
// O aviso "Última planilha … NÃO ATUALIZADA" ocupava 4 linhas no celular e passava por cima do cabeçalho.
// No celular aparece só uma versão curta, numa linha, sem piscar.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("aviso da planilha: o texto tem versão longa (computador) e curta (celular)", () => {
  assert.match(html, /<span class="st-longo">📄 Última planilha:/);
  assert.match(html, /<span class="st-curto">\$\{stale\?"⚠️ Planilha antiga":"📄 "\+curto\}<\/span>/);
});

test("aviso da planilha: no celular esconde o texto longo, mostra o curto e não pisca", () => {
  assert.match(html, /\.st-curto\{display:none;\}/);
  const m = html.match(/@media\(max-width:768px\)\{\s*\/\* aviso da planilha no celular[\s\S]*?\n\}/);
  assert.ok(m, "bloco de CSS do celular");
  assert.match(m[0], /\.st-longo\{display:none;\}/);
  assert.match(m[0], /\.st-curto\{display:inline;\}/);
  assert.match(m[0], /white-space:nowrap/);
  assert.match(m[0], /animation:none/);
});
