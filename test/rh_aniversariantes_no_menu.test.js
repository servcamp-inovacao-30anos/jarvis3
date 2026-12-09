// A tela de RH saiu da barra lateral da Programação de Férias e passou para o menu RH do Jarvis
// (a mesma tela, aberta sozinha em ferias.html?so=rh).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const ler = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const ferias = ler("ferias.html");
const index = ler("index.html");

test("Programação de Férias: a aba RH nunca aparece na barra lateral", () => {
  assert.match(ferias, /\$\('#nav-rh'\)\.hidden\s*=\s*true;/, "o botão RH fica sempre escondido");
  assert.ok(!/\$\('#nav-rh'\)\.hidden\s*=\s*!pode/.test(ferias), "não é mais liberado pela caixinha de permissão");
});

test("Programação de Férias: ?so=rh abre só a tela de RH, sem barra lateral, cabeçalho nem avisos da Programação", () => {
  assert.match(ferias, /const SO_RH = new URLSearchParams\(location\.search\)\.get\('so'\) === 'rh';/);
  assert.match(ferias, /html\.so-rh \.lateral,html\.so-rh header,html\.so-rh \.wrap > \.nav\{display:none!important\}/);
  assert.match(ferias, /function telaInicial\(\)\{\s*if\(SO_RH\) return 'rh';/);
  assert.match(ferias, /const volta = SO_RH \? null : telaDeVolta\(\);/);
  assert.match(ferias, /function avisoSar2gPendente\(\)\{\s*if\(SO_RH\) return;/);
  assert.match(ferias, /if\(!EU \|\| SO_RH\)\{ desenharAvisos\(\); return; \}/);
  assert.match(ferias, /if\(SO_RH\) mostrarTela\('rh'\);/, "redesenha o RH quando os dados chegam");
});

test("a tela de RH continua existindo dentro do ferias.html (é ela que o menu RH abre)", () => {
  ["tela-rh", "rh-b-modelo", "rh-b-aniv", "rh-b-colab", "rh-aniv", "rh-tab"].forEach((id) => {
    assert.ok(ferias.includes('id="' + id + '"'), id);
  });
  assert.ok(ferias.includes("id=\"nav-rh\""), "o botão fica no HTML (escondido): mostrarTela() ainda o consulta");
});

test("Jarvis: o menu RH tem Aniversariantes, com a mesma permissão dos outros itens do RH", () => {
  assert.match(index, /<div class="ni" data-pg="rhaniv" data-perm="rh" onclick="navTo\('rhaniv',this\)">/);
  assert.match(index, /<div class="page" id="pg-rhaniv">/);
  assert.match(index, /<iframe id="fe-rh-frame"/);
  assert.ok(index.includes('f.setAttribute("src","/ferias.html?so=rh")'), "carrega a tela de RH, só RH, na 1ª abertura");
  assert.match(index, /rhaniv:"RH — Aniversariantes"/);
  assert.match(index, /rhaniv:"users"/);
  // o item fica dentro da categoria RH, e não em Gestão
  const rh = index.slice(index.indexOf('<div class="nav-cat" data-cat="rh">'));
  const fimRh = rh.indexOf('<div class="nav-cat" data-cat="com">');
  assert.ok(rh.slice(0, fimRh).includes('data-pg="rhaniv"'));
});
