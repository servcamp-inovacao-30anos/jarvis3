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

// ---- ASO: saiu da barra lateral da Programação de Férias e foi para o menu Gestão, logo abaixo dela ----
test("Programação de Férias: a aba ASO nunca aparece na barra lateral", () => {
  assert.match(ferias, /\$\('#nav-aso'\)\.hidden\s*=\s*true;/);
  assert.ok(!/\$\('#nav-aso'\)\.hidden\s*=\s*!pode/.test(ferias));
  assert.ok(ferias.includes('id="nav-aso"') && ferias.includes('id="tela-aso"'), "o botão fica no HTML (escondido) e a tela existe");
});

test("Programação de Férias: ?so=aso abre só o ASO, e só para quem tem a aba ASO", () => {
  assert.match(ferias, /const SO_ASO = new URLSearchParams\(location\.search\)\.get\('so'\) === 'aso';/);
  assert.match(ferias, /const SO_TELA = SO_RH || SO_FIN || SO_ASO( || SO_AFAST || SO_HIST)?;/);
  assert.match(ferias, /html\.so-aso \.lateral\{display:none!important\}/);
  assert.match(ferias, /html\.so-aso #btn-volta\{pointer-events:none/);
  assert.match(ferias, /if\(SO_ASO\) return 'aso';/);
  assert.match(ferias, /if\(SO_ASO && !pode\('abas','aso'\)\)\{ semAcessoNoJarvis\(/, "sem a aba ASO, nada aparece");
  assert.match(ferias, /function semAcessoNoJarvis\(txt, pg\)\{[\s\S]*?parent\.postMessage\(\{ fe: 'sem-acesso', pg: pg \}, location\.origin\)/);
  assert.ok(ferias.includes("if(qual === 'aso' && typeof asoCarregar === 'function') asoCarregar();"), "a tela continua carregando os dados do ASO");
});

test("Jarvis: o menu Gestão tem ASO logo abaixo da Programação de Férias, e o item some se a pessoa não tem acesso", () => {
  assert.match(index, /<div class="ni" data-pg="asoferias" onclick="navTo\('asoferias',this\)">/);
  assert.ok(!/data-pg="asoferias" data-perm/.test(index), "sem data-perm, como a Programação (quem barra é o próprio ferias.html)");
  assert.match(index, /<div class="page" id="pg-asoferias">/);
  assert.match(index, /<iframe id="fe-aso-frame"/);
  assert.ok(index.includes('f.setAttribute("src","/ferias.html?so=aso")'));
  assert.match(index, /asoferias:"Gestão — ASO"/);
  const fer = index.indexOf('data-pg="ferias" onclick');
  const aso = index.indexOf('data-pg="asoferias"');
  const seguinte = index.indexOf('data-pg="ligacoes"');
  assert.ok(fer > 0 && aso > fer && aso < seguinte, "logo abaixo da Programação de Férias, dentro de Gestão");
  assert.ok(index.indexOf('data-cat="gestao"') < fer && aso < index.indexOf('data-cat="rh"'));
  assert.match(index, /ev\.data\.fe!=="sem-acesso"/, "o item some quando o ferias.html avisa que não há acesso");
  assert.match(index, /ev\.origin!==location\.origin/, "só aceita aviso do próprio site");
});

test("ícones: RH (pessoas com a mão) no trilho da categoria RH e ASO com o ícone que tinha na Programação de Férias", () => {
  assert.match(index, /var SB_CAT=\{[^}]*rh:"rhgente"/, "a categoria RH usa o ícone novo, não mais a pasta");
  assert.match(index, /rhgente:'M[^']+',aso:'M[^']+',home:/);
  assert.match(index, /asoferias:"aso"/, "o ASO não usa mais o coração");
  assert.ok(!/asoferias:"heart"/.test(index));
  // o desenho do ASO é o mesmo do botão que existia na barra lateral da Programação (prancheta com o batimento)
  assert.ok(index.includes("M6.5 14h2.3l1.5-3.6 2.3 7 1.5-3.4h3.4"));
  assert.ok(ferias.includes("M6.5 14h2.3l1.5-3.6 2.3 7 1.5-3.4h3.4"));
});

// ---- Afastados e Histórico: submódulos da Programação de Férias no menu Gestão ----
test("Programação de Férias: ?so=afast e ?so=hist abrem só a tela, e só para quem tem a aba", () => {
  assert.match(ferias, /const SO_AFAST = new URLSearchParams\(location\.search\)\.get\('so'\) === 'afast';/);
  assert.match(ferias, /const SO_HIST = new URLSearchParams\(location\.search\)\.get\('so'\) === 'hist';/);
  assert.match(ferias, /const SO_TELA = SO_RH \|\| SO_FIN \|\| SO_ASO \|\| SO_AFAST \|\| SO_HIST \|\| SO_SOLIC;/);
  assert.match(ferias, /html\.so-afast \.lateral,html\.so-hist \.lateral,html\.so-solic \.lateral\{display:none!important\}/);
  assert.match(ferias, /if\(SO_AFAST\) return 'afast';/);
  assert.match(ferias, /if\(SO_HIST\) return 'hist';/);
  assert.match(ferias, /if\(SO_AFAST && !pode\('abas','afastados'\)\)\{ semAcessoNoJarvis\(/);
  assert.match(ferias, /if\(SO_HIST && !pode\('abas','historico'\)\)\{ semAcessoNoJarvis\(/);
  assert.match(ferias, /if\(SO_AFAST\) mostrarTela\('afast'\);/, "os afastados se desenham com os dados que chegam depois");
  // o Afastados e o Histórico saíram da barra lateral da Programação (os botões ficam no HTML, escondidos, porque mostrarTela() os consulta)
  assert.ok(ferias.includes('id="nav-afast"') && ferias.includes('id="nav-hist"'));
  assert.ok(!/\$\('#nav-afast'\)\.hidden\s*=\s*!/.test(ferias), "nada libera o botão Afastados na barra lateral");
  assert.equal((ferias.match(/\$\('#nav-afast'\)\.hidden\s*=\s*true;/g) || []).length, 2, "os dois lugares que o liberavam agora o escondem");
  assert.match(ferias, /#abre-escala\{display:none!important\}/, "o [+]/[–] da Programação não tem mais o que abrir");
  assert.match(ferias, /\$\('#nav-hist'\)\.hidden\s*=\s*true;/);
  assert.ok(!/\$\('#nav-hist'\)\.hidden\s*=\s*!pode/.test(ferias));
});

test("Jarvis: Programação de Férias ganha os submódulos Afastados e Histórico, abaixo dela e antes do ASO", () => {
  assert.match(index, /<div class="ni ni-sub" data-pg="feriasafast" data-pai="ferias" onclick="navTo\('feriasafast',this\)">/);
  assert.match(index, /<div class="ni ni-sub" data-pg="feriashist" data-pai="ferias" data-perm="ferhist" onclick="navTo\('feriashist',this\)">/, "Histórico: por padrão só administrador (data-perm ferhist)");
  assert.match(index, /id="niTog-ferias"/, "botão para abrir e fechar os submódulos");
  assert.ok(index.includes('f.setAttribute("src","/ferias.html?so=afast")') && index.includes('f.setAttribute("src","/ferias.html?so=hist")'));
  assert.match(index, /<div class="page" id="pg-feriasafast">/);
  assert.match(index, /<div class="page" id="pg-feriashist">/);
  assert.match(index, /feriasafast:"Programação de Férias — Afastados"/);
  assert.match(index, /feriasafast:"afast",feriashist:"hist"/);
  const f = index.indexOf('data-pg="ferias" onclick');
  const a = index.indexOf('data-pg="feriasafast"');
  const h = index.indexOf('data-pg="feriashist"');
  const aso = index.indexOf('data-pg="asoferias"');
  assert.ok(f < a && a < h && h < aso, "Programação, Afastados, Histórico, ASO");
  assert.ok(index.includes('n.dataset.pai&&typeof niSubAbre==="function"'), "abrir um submódulo mantém o grupo aberto");
});

test("RH aberto sozinho: o quadro do Cartão modelo não fica cortado no topo (sem cabeçalho, ele desce do -50px)", () => {
  assert.match(ferias, /html\.so-rh #tela-rh #rh-b-modelo\{top:6px\}/);
  assert.ok(ferias.includes("#tela-rh #rh-b-modelo{position:absolute;top:-50px;"), "no modo normal o quadro continua subindo para o cabeçalho");
});

test("RH aberto sozinho: a lista de aniversariantes começa abaixo do quadro do Cartão modelo", () => {
  assert.match(ferias, /html\.so-rh #tela-rh \.rh-topo-esq\{min-height:156px\}/);
});

// ---- Permissões de editar (Programação de Férias, Afastados e ASO) no painel de guias da Servix ----
test("painel de guias: seção 'Pode editar' com Programação de Férias, Afastados e ASO, antes dos botões", () => {
  assert.match(index, /const CFG_EDITAR=\[\s*\{k:"editferias",nome:"Programação de Férias"/);
  assert.ok(index.includes('{k:"editafast",nome:"Afastados"') && index.includes('{k:"editaso",nome:"ASO"'));
  CFG_EDITAR_CHAVES().forEach(k => assert.match(k, /^[a-z0-9]{2,24}$/, "a chave precisa passar na regra do set_guias"));
  const secao = index.indexOf("✏️ Pode editar");
  const botoes = index.indexOf('id="cfgGuiasPad"');
  assert.ok(secao > 0 && botoes > secao, "a seção vem antes dos botões Voltar ao padrão / Cancelar / Salvar");
  assert.ok(index.includes('class="cfg-guia" data-pg="' + "'" + '+i.k+' + "'" + '"'), "usa o mesmo botão Salvar das guias (mesmo objeto guias)");
  assert.match(index, /const pad=!!u\.admin,tem=Object\.prototype\.hasOwnProperty\.call\(g,i\.k\),ver=tem\?!!g\[i\.k\]:pad;/, "administrador edita por padrão");
});

test("ajudante podeEditarFerias(): vale a marca da pessoa; sem marca, só administrador", () => {
  assert.match(index, /function podeEditarFerias\(k\)\{\s*const g=_guiasDoUsuario\(\);\s*if\(Object\.prototype\.hasOwnProperty\.call\(g,k\)\)return !!g\[k\];\s*return sessionStorage\.getItem\("userAdmin"\)==="1";/);
});

function CFG_EDITAR_CHAVES() {
  return [...index.matchAll(/\{k:"(edit[a-z]+)",nome:/g)].map(m => m[1]);
}


// ---- A Programação virou 100% da Servix: sem barra lateral, sem tela Usuários, permissões vindas das guias ----
test("Programação de Férias: sem barra lateral e sem a tela Usuários (as permissões vêm da Servix)", () => {
  assert.match(ferias, /\.lateral\{display:none!important\}\s*\.app-grid\{display:block\}/);
  assert.match(ferias, /\$\('#nav-user'\)\.hidden\s*=\s*true;/);
  assert.ok(!/\$\('#nav-user'\)\.hidden\s*=\s*!\(/.test(ferias), "nada libera a aba Usuários");
  assert.match(ferias, /return 'escala';\s*\n\}/, "a tela inicial é a Programação");
});

test("painel de guias: campo 'Demissões' (editdemissoes) e Histórico só para administrador por padrão", () => {
  assert.ok(index.includes('{k:"editdemissoes",nome:"Demissões"'));
  assert.ok(index.includes('{k:"editmeses",nome:"Fechar e abrir mês"'));
  assert.ok(index.includes("marcar o Sar2G"), "a dica da Programação diz que o Sar2G vem junto");
  assert.match(index, /navOk\.ferhist=isAdmin||sessionStorage\.getItem\("userKey"\)==="joyce";/);
  assert.match(index, /const r=\{ferhist:a||u\.nome==="Joyce",rh:/, "o painel mostra o padrão do Histórico (administrador e a Joyce)");
  assert.match(index, /if\(perm==="finferias"\)return u\.nome==="Joyce";/, "o painel mostra o padrão do Financeiro (só a Joyce)");
});

test("ASO: a data do último periódico vira botão editável para quem pode (FE_EU.aso) e grava pela rota t=aso-ultimo", () => {
  const f = fs.readFileSync(path.join(__dirname, "..", "ferias.html"), "utf8");
  assert.ok(f.includes("function asoCelulaData(a)") && f.includes("function asoEditar(btn)"));
  assert.ok(f.includes("t=aso-ultimo") && f.includes("FE_EU && FE_EU.aso"));
  assert.ok(f.includes("h.tabela !== 'aso' && podeEditarTudo()"), "o Desfazer do histórico não vale para o ASO (ele gravaria em periodos)");
  assert.ok(f.includes("ultimo_exame:'Último periódico (ASO)'"));
  assert.ok(index.includes('{k:"editaso",nome:"ASO",dica:"editar a data do último periódico"}'));
});

test("ASO e Financeiro (Programação de Férias) ficam sem a barra do topo: só o botão Claro/Escuro", () => {
  assert.ok(index.includes('classList.toggle("pg-semtopo",p==="asoferias"||p==="finferias"||p==="feriashist")'));
  assert.ok(index.includes("body.pg-semtopo .topbar>div:first-child,body.pg-semtopo #dataStatus{display:none;}"));
});

test("ASO ocupa a área toda e abre maior (zoom da pele acompanha a largura, só nele)", () => {
  assert.ok(ferias.includes('<script id="escala-auto">') && ferias.includes("MAX = 1.3") && ferias.includes("qual === 'rh'"));
  assert.ok(index.includes("body.pg-cheio .cnt{padding:0;}") && index.includes('["ferias","feriasafast","feriashist","feriassolic","asoferias","finferias"].includes(p)'));
});
