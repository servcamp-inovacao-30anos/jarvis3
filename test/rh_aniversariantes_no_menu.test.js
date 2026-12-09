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
  assert.match(ferias, /const volta = SO_TELA \? null : telaDeVolta\(\);/);
  assert.match(ferias, /function avisoSar2gPendente\(\)\{\s*if\(SO_TELA\) return;/);
  assert.match(ferias, /if\(!EU \|\| SO_TELA\)\{ desenharAvisos\(\); return; \}/);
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

// ---- Financeiro: saiu da barra lateral da Programação de Férias e foi para o menu Diretoria ----
test("Programação de Férias: a aba Financeiro nunca aparece na barra lateral", () => {
  const n = (ferias.match(/\$\('#nav-fin'\)\.hidden\s*=\s*true;/g) || []).length;
  assert.equal(n, 2, "os dois lugares que liberavam o botão agora o escondem");
  assert.ok(!/\$\('#nav-fin'\)\.hidden\s*=\s*!pode/.test(ferias));
  assert.ok(ferias.includes('id="nav-fin"') && ferias.includes('id="tela-fin"'), "o botão fica no HTML (escondido) e a tela existe");
});

test("Programação de Férias: ?so=fin abre só o Financeiro, e só para quem tem o campo Financeiro", () => {
  assert.match(ferias, /const SO_FIN = new URLSearchParams\(location\.search\)\.get\('so'\) === 'fin';/);
  assert.match(ferias, /html\.so-fin \.lateral\{display:none!important\}/);
  assert.match(ferias, /html\.so-fin #btn-volta\{pointer-events:none/, "o título não leva à Programação");
  assert.match(ferias, /if\(SO_FIN\) return 'fin';/);
  assert.match(ferias, /if\(SO_FIN && !pode\('abas','financeiro'\)\)\{[\s\S]*?return;/, "sem o campo Financeiro, nada aparece");
  assert.ok(ferias.includes("if(qual === 'fin' && typeof finCarregar === 'function') finCarregar();"), "a tela continua carregando os dados do Financeiro");
});

test("Jarvis: o menu Diretoria tem Financeiro, liberado só para a Joyce (outros pela Configuração de guias)", () => {
  assert.match(index, /<div class="ni" data-pg="finferias" data-perm="finferias" onclick="navTo\('finferias',this\)">/);
  assert.match(index, /<div class="page" id="pg-finferias">/);
  assert.match(index, /<iframe id="fe-fin-frame"/);
  assert.ok(index.includes('f.setAttribute("src","/ferias.html?so=fin")'));
  assert.match(index, /finferias:"Diretoria — Financeiro"/);
  assert.match(index, /navOk\.finferias=sessionStorage\.getItem\("userKey"\)==="joyce"/);
  const dir = index.indexOf('<div class="nav-cat" data-cat="dir">');
  const prox = index.indexOf('<div class="nav-cat"', dir + 10);
  const bloco = index.slice(dir, prox > 0 ? prox : dir + 3000);
  assert.ok(bloco.includes('data-pg="finferias"') && bloco.includes('data-pg="rhdash"'), "dentro da categoria Diretoria, junto do Painel RH");
});

test("telas abertas sozinhas (RH e Financeiro): a Programação não aparece nem por um instante", () => {
  assert.match(ferias, /\$\('#tela-app'\)\.hidden = SO_TELA;\s*\n\s*if\(!SO_TELA\) pintarDoGuardado\(session\.user\.id\);/);
  assert.match(ferias, /mostrarTela\(volta \|\| telaInicial\(\)\);\s*\n\s*if\(SO_TELA\) \$\('#tela-app'\)\.hidden = false;/);
});
