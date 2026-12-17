// Programação de Férias (Gestão): a rota que liga a plataforma ao banco do Jarvis (api/_ferias.js),
// a página (ferias.html), o banco (docs/ferias-banco.sql) e a ligação com o index.html.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { supabaseFalso, chamar } = require("./_supabase_falso");

process.env.SUPABASE_URL = "https://falso.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "chave-servico";
process.env.AUTH_SECRET = "segredo-de-teste";
const rh = require("../api/rh");

const JOYCE = "330601ad-3078-4028-a72b-4a22df36c23d", AMAURI = "2613e9d2-99f3-4923-bff1-96e90563008c";
function base() {
  return {
    usuarios: [
      { id: JOYCE, nome: "Joyce Beatriz", papel: "master", ativo: true, dono: true, financeiro: true, permissoes: {}, jarvis_user: "joyce", email: "dp@x" },
      { id: AMAURI, nome: "Amauri Munhoz", papel: "consulta", ativo: true, dono: false, financeiro: false, permissoes: { abas: ["programacao"], acoes: [], campos: [] }, jarvis_user: "amauri" }
    ],
    app_users: [{ user_key: "rosanacristina", nome: "Rosana Cristina", ativo: true }],
    vw_escala: [{ periodo_id: 1, nome: "Fulano" }]
  };
}
// guarda os cabeçalhos que saem para o Supabase
function ambiente(tabelas) {
  const log = supabaseFalso(tabelas);
  const falso = global.fetch, cabs = [];
  global.fetch = (u, i) => { cabs.push({ url: String(u), h: (i && i.headers) || {} }); return falso(u, i); };
  return { log, cabs, tabelas };
}
const pede = (usuario, o = {}) => chamar(rh, { usuario, query: { modulo: "ferias", ...(o.query || {}) }, method: o.method || "GET", body: o.body, headers: o.headers || {} });
const uidDe = h => h["x-fe-uid"];

test("sem login do Jarvis não entra", async () => {
  ambiente(base());
  const r = await chamar(rh, { query: { modulo: "ferias", t: "eu" } });
  assert.strictEqual(r.statusCode, 401);
});

test("t=eu: quem já está ligado recebe o próprio id; quem é novo entra como Consulta, uma vez só", async () => {
  const a = ambiente(base());
  const r = await pede("joyce", { query: { t: "eu" } });
  assert.strictEqual(r.statusCode, 200);
  assert.strictEqual(r.body.uid, JOYCE);

  const n = await pede("rosanacristina", { query: { t: "eu", nome: "Outro Nome" } });
  assert.strictEqual(n.statusCode, 200);
  const nova = a.tabelas.usuarios.find(u => u.jarvis_user === "rosanacristina");
  assert.ok(nova && nova.id === n.body.uid);
  assert.strictEqual(nova.papel, "consulta");
  assert.strictEqual(nova.nome, "Rosana Cristina", "o nome do Jarvis vale mais que o que a página manda");
  assert.deepStrictEqual(nova.permissoes, { abas: ["programacao", "afastados", "aso"], acoes: [], campos: [], servix: true }, "entra como Consulta e a Servix passa a mandar nas permissões");
  await pede("rosanacristina", { query: { t: "eu" } });
  assert.strictEqual(a.tabelas.usuarios.filter(u => u.jarvis_user === "rosanacristina").length, 1);

  await pede("adrianomacedo", { query: { t: "eu", nome: "  Adriano   Macedo " } });
  assert.strictEqual(a.tabelas.usuarios.find(u => u.jarvis_user === "adrianomacedo").nome, "Adriano Macedo", "sem nome no banco, usa o da sessão");
});

test("repassa ao PostgREST com a chave de sempre e o id da pessoa (a página não escolhe o id)", async () => {
  const a = ambiente(base());
  const r = await pede("amauri", { headers: { "x-fe-path": "/rest/v1/vw_escala?select=*&order=nome.asc", prefer: "count=exact", "x-fe-uid": JOYCE } });
  assert.strictEqual(r.statusCode, 200);
  assert.deepStrictEqual(JSON.parse(r.body), [{ periodo_id: 1, nome: "Fulano" }]);
  const ida = a.cabs.find(c => c.url.includes("/rest/v1/vw_escala"));
  assert.strictEqual(ida.url, "https://falso.supabase.co/rest/v1/vw_escala?select=*&order=nome.asc,periodo_id.asc&limit=1000&offset=0");
  assert.strictEqual(ida.h.apikey, "chave-servico");
  assert.strictEqual(ida.h.Authorization, "Bearer chave-servico");
  assert.strictEqual(ida.h.prefer, "count=exact");
  assert.strictEqual(uidDe(ida.h), AMAURI, "o id é o do login do Jarvis, não o que a página mandou");
});

test("SUPABASE_URL com /rest/v1 no fim também funciona", async () => {
  const a = ambiente(base());
  process.env.SUPABASE_URL = "https://falso.supabase.co/rest/v1/";
  try { await pede("joyce", { headers: { "x-fe-path": "/rest/v1/vw_escala?select=*" } }); }
  finally { process.env.SUPABASE_URL = "https://falso.supabase.co"; }
  assert.ok(a.cabs.some(c => c.url.startsWith("https://falso.supabase.co/rest/v1/vw_escala?select=*&order=periodo_id.asc")));
});

test("tabela com mais de 1000 linhas vem inteira, em páginas com desempate pela chave", async () => {
  const t = base();
  t.vw_escala = Array.from({ length: 2345 }, (_, i) => ({ periodo_id: i + 1, nome: "N" + String(i % 7) }));
  const a = ambiente(t);
  const r = await pede("amauri", { headers: { "x-fe-path": "/rest/v1/vw_escala?select=*&order=nome.asc" } });
  assert.strictEqual(r.statusCode, 200);
  const lista = JSON.parse(r.body);
  assert.strictEqual(lista.length, 2345, "ninguém some da tela");
  assert.strictEqual(new Set(lista.map(x => x.periodo_id)).size, 2345, "sem repetir");
  const idas = a.cabs.filter(c => c.url.includes("/rest/v1/vw_escala"));
  assert.deepStrictEqual(idas.map(c => c.url.split("&").slice(-2).join("&")), ["limit=1000&offset=0", "limit=1000&offset=1000", "limit=1000&offset=2000"]);
  assert.ok(idas.every(c => c.url.includes("order=nome.asc,periodo_id.asc")));
  assert.ok(idas.every(c => c.h["x-fe-uid"] === AMAURI));
});

test("leitura com limite da própria página (Histórico: 500) vai num pedido só", async () => {
  const t = base(); t.historico = Array.from({ length: 900 }, (_, i) => ({ id: i + 1, quando: "2026-11-0" + (i % 9) }));
  const a = ambiente(t);
  const r = await pede("joyce", { headers: { "x-fe-path": "/rest/v1/historico?select=*&order=quando.desc&limit=500" } });
  assert.strictEqual(JSON.parse(r.body).length, 500);
  assert.strictEqual(a.cabs.filter(c => c.url.includes("/rest/v1/historico")).length, 1);
});

test("só passa o que a plataforma usa: backups, lixeira, snapshots e funções de carga ficam de fora", async () => {
  ambiente(base());
  for (const p of ["/rest/v1/snapshots?select=*", "/rest/v1/lixeira_29_09", "/rest/v1/rpc/fe_carga", "/rest/v1/app_users",
                   "/rest/v1/../app_users", "/auth/v1/token", "", "/rest/v1/rpc/tirar_snapshot"]) {
    const r = await pede("joyce", { method: "POST", headers: { "x-fe-path": p } });
    assert.strictEqual(r.statusCode, 404, p);
  }
});

test("Consulta só lê: gravar é recusado aqui mesmo; as funções de leitura passam", async () => {
  const a = ambiente(base());
  const w = await pede("amauri", { method: "PATCH", body: { cobertura: "x" }, headers: { "x-fe-path": "/rest/v1/periodos?id=eq.1" } });
  assert.strictEqual(w.statusCode, 403);
  assert.match(w.body.message, /só de consulta/);
  const d = await pede("amauri", { method: "POST", body: { p_codigo: 1 }, headers: { "x-fe-path": "/rest/v1/rpc/demitir" } });
  assert.strictEqual(d.statusCode, 403);
  assert.ok(!a.log.some(l => l.tabela === "periodos" || l.tabela === "rpc/demitir"), "nada saiu para o banco");
  const s = await pede("amauri", { method: "POST", body: {}, headers: { "x-fe-path": "/rest/v1/rpc/supervisor_do_login" } });
  assert.strictEqual(s.statusCode, 200);
});

test("quem edita grava: o corpo vai como veio", async () => {
  const t = base(); t.periodos = [{ id: 1, cobertura: null }];
  const a = ambiente(t);
  const r = await pede("joyce", { method: "PATCH", body: { cobertura: "Fulano" }, headers: { "x-fe-path": "/rest/v1/periodos?id=eq.1", "content-type": "application/json" } });
  assert.strictEqual(r.statusCode, 200);
  assert.strictEqual(a.tabelas.periodos[0].cobertura, "Fulano");
  assert.strictEqual(uidDe(a.cabs.find(c => c.url.includes("periodos")).h), JOYCE);
});

// ── a página ─────────────────────────────────────────────────────────────
const RAIZ = path.join(__dirname, "..");
const PAGINA = fs.readFileSync(path.join(RAIZ, "ferias.html"), "utf8");
test("ferias.html: sem o Supabase antigo, tudo pela API do Jarvis, scripts compilam", () => {
  assert.ok(!PAGINA.includes("tvpygcwrefusaxjhgddt"), "nem endereço nem chave do projeto antigo");
  assert.ok(!/document\.write\([^)]*fonts\.googleapis/.test(PAGINA), "letras de fora o CSP bloqueia");
  assert.ok(PAGINA.includes("global:{ fetch: feFetch }"));
  assert.ok(PAGINA.includes("fetch('/api/rh?modulo=ferias', init)"));
  assert.ok(PAGINA.includes("await feFetch(`${SB_URL}/functions/v1/usuarios`"));
  assert.ok(PAGINA.includes("sessionStorage.getItem('authToken')"));
  assert.ok(PAGINA.includes("if(document.hidden || (window.frameElement && !window.frameElement.offsetParent)) return;"), "não consulta o banco com a guia escondida");
  // dentro do Jarvis a tela de login da plataforma nunca aparece (nem piscando enquanto a sessão volta do servidor)
  assert.ok(!PAGINA.includes("$('#tela-login').hidden = false"), "nenhum caminho volta para a tela de login");
  assert.ok(PAGINA.includes('<p id="fe-aviso-txt">Abrindo a Programação de Férias…</p>'));
  assert.ok(PAGINA.includes("jarvisAviso(FE_ERRO || 'Abra a Programação de Férias pelo menu Gestão.');"));
  assert.ok(PAGINA.includes("Sua sessão terminou. Entre de novo para abrir a Programação de Férias."), "401 explica em vez de mostrar o código");
  // um sistema só: nenhuma mensagem trata o Jarvis como outro sistema, e o tema é o do Jarvis
  for (const frase of ["falar com o Jarvis", "sessão do Jarvis", "Abra pelo Jarvis", "pelo Jarvis entra", "login do Jarvis"])
    assert.ok(!PAGINA.includes(frase), frase);
  assert.ok(PAGINA.includes("#btn-senha, #btn-sair, #btn-tema, #tela-login{display:none !important}"), "um botão de tema só: o do Jarvis");
  assert.ok(PAGINA.includes("parent.document.documentElement.getAttribute('data-theme')"), "nasce no tema da página do Jarvis");
  assert.ok(PAGINA.includes("if(e.key === 'svc_theme' && e.newValue && (e.newValue === 'dark') !== escuroAtivo()) $('#btn-tema').click();"), "troca junto");
  assert.ok(PAGINA.includes("localStorage.getItem('jarvisSessao')"), "aba nova com 'Manter conectado' entra sem pedir login");
  assert.ok(PAGINA.includes("for(let vez = 1; vez <= 2 && !FE_EU; vez++){"), "tenta de novo se o servidor falhar");
  assert.ok(PAGINA.includes("Quem abre a Programação de Férias entra nesta lista como <b>Consulta</b>"));
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g; let m, n = 0;
  while ((m = re.exec(PAGINA))) { if (m[1] && /src=/.test(m[1])) continue; n++; new vm.Script(m[2]); }
  assert.ok(n > 10);
});

// ── o banco ──────────────────────────────────────────────────────────────
const SQL = fs.readFileSync(path.join(RAIZ, "docs", "ferias-banco.sql"), "utf8");
test("docs/ferias-banco.sql: papel próprio, nada para anon/authenticated, tudo ou nada", () => {
  assert.match(SQL, /^begin;$/m);
  assert.match(SQL, /^commit;$/m);
  assert.ok(!/ TO authenticated\b/.test(SQL), "um login do Supabase Auth no Jarvis não herda nada");
  assert.ok(!/auth\.uid\(\)/.test(SQL.replace(/--[^\n]*/g, "")), "sem depender do schema auth");
  assert.ok(!/REFERENCES auth\.users/.test(SQL));
  assert.match(SQL, /CREATE POLICY "periodos_master_escreve" ON public\.periodos AS PERMISSIVE FOR ALL TO fe_app/);
  assert.match(SQL, /current_user = 'fe_app' and public\.papel_atual\(\) = 'administrador'/);
  assert.match(SQL, /alter table public\.usuarios add column jarvis_user text unique;/);
  assert.match(SQL, /revoke all on public\.afastamentos, .*public\.vw_escala.* from anon, authenticated;/);
  assert.match(SQL, /grant fe_app to service_role;/);
  assert.ok(!/grant fe_app to authenticator/.test(SQL), "ninguém troca de papel por token: só a pré-pedido");
  assert.match(SQL, /if current_user <> 'service_role' then return; end if;/, "só a chave do servidor troca de papel");
  assert.match(SQL, /alter role authenticator set pgrst\.db_pre_request to 'public\.fe_pre_request';/);
  assert.match(SQL, /like 'pgrst\.db_pre_request=%'/, "não passa por cima de outra pré-pedido");
  assert.match(SQL, /grant execute on function public\.fe_carga\(text, jsonb\) to service_role;/);
  assert.ok(SQL.indexOf("CREATE SEQUENCE IF NOT EXISTS public.folha_13_import_id_seq") < SQL.indexOf("CREATE TABLE IF NOT EXISTS public.folha_13_import"));
  assert.ok(SQL.indexOf("afastamentos_funcionario_id_fkey") > SQL.indexOf("funcionarios_pkey PRIMARY KEY"));
});

const SQL2 = fs.readFileSync(path.join(RAIZ, "docs", "ferias-banco-2.sql"), "utf8");
test("docs/ferias-banco-2.sql: fila de demissões que a tela já usava, confirmação pelo demitir() e sem a fe_carga", () => {
  assert.match(SQL2, /^begin;$/m);
  assert.match(SQL2, /create table public\.demissoes_pendentes \(/);
  assert.match(SQL2, /status text not null default 'pendente'/, "a tela filtra status = pendente");
  assert.match(SQL2, /using \(public\.eh_dono\(\) or public\.pode\('acoes', 'deletar'\)\)/);
  assert.match(SQL2, /create function public\.confirmar_demissao\(p_codigo integer, p_quem text default null\) returns jsonb/);
  assert.match(SQL2, /r := public\.demitir\(p_codigo, current_date, v_quem\);/);
  assert.match(SQL2, /drop function if exists public\.fe_carga\(text, jsonb\);/);
  assert.ok(!/ to authenticated/i.test(SQL2.replace(/from public, anon, authenticated|from anon, authenticated/g, "")));
  assert.match(PAGINA, /sb\.from\('demissoes_pendentes'\)\.select\('codigo,nome,empresa'\)\.eq\('status','pendente'\)/, "colunas que a tela lê");
  assert.match(PAGINA, /sb\.rpc\('confirmar_demissao', \{ p_codigo: x\.codigo, p_quem: EU\.nome \}\)/, "assinatura que a tela chama");
});

const SQL3 = fs.readFileSync(path.join(RAIZ, "docs", "ferias-banco-3.sql"), "utf8");
const SQL4 = fs.readFileSync(path.join(RAIZ, "docs", "ferias-banco-4.sql"), "utf8");
test("docs/ferias-banco-3.sql: o que o zip deixou de fora (Sar2G e fila de demissões do projeto antigo), com cópia de segurança", () => {
  assert.match(SQL3, /^begin;$/m); assert.match(SQL3, /^commit;$/m);
  assert.match(SQL3, /create table public\.sar2g_ferias_trab \(\s*codigo integer primary key,\s*nome text not null,\s*inicio date not null,\s*fim date not null,/);
  assert.match(SQL3, /create function public\.sar2g_pendentes\(\)\s*returns table\(codigo integer, nome text, inicio date, fim date, data_saida date, modo text, periodo_id bigint\)/);
  assert.match(SQL3, /where p\.data_saida between s\.inicio - 31 and s\.fim\s*and coalesce\(p\.modo, ''\) <> 'trabalhadas'/, "a regra do projeto antigo, sem mudança");
  assert.match(SQL3, /grant execute on function public\.sar2g_pendentes\(\) to fe_app, service_role;/);
  assert.match(SQL3, /detectado_em date not null default current_date,\s*arquivo text not null default/, "colunas do projeto antigo");
  assert.match(SQL3, /check \(status in \('pendente', 'confirmada'\)\)/);
  for (const t of ["funcionarios", "periodos", "afastamentos", "historico", "lixeira_29_09", "aso", "fechamento_prazos", "usuarios"])
    assert.ok(SQL3.includes(`create table public.fe_bkp_20261202_${t} as select * from public.${t};`), "cópia de " + t);
  assert.ok(!/ to authenticated/i.test(SQL3.replace(/from anon, authenticated/g, "")), "nada para authenticated");
  assert.match(SQL3, /raise exception 'A parte 3 já foi rodada/);
  const lista = SQL3.split("create function public.fe_substituir")[1].match(/p_tabela not in \(([^)]*)\)/)[1];
  assert.ok(!lista.includes("'usuarios'") && lista.includes("'sar2g_ferias_trab'") && lista.includes("'demissoes_pendentes'"), "usuarios fica fora da carga (guarda a ligação com o Jarvis)");
  assert.match(SQL4, /drop function public\.fe_substituir\(text, jsonb, boolean\);/);
  assert.match(SQL4, /raise exception 'O carregador já foi apagado/);
});

// ── ligação com o index.html ─────────────────────────────────────────────
const HTML = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
test("index.html: guia em Gestão para todos, página com a plataforma, carrega só ao abrir", () => {
  assert.ok(HTML.includes(`<div class="ni" data-pg="ferias" onclick="navTo('ferias',this)">`), "sem data-perm: todos veem");
  assert.ok(HTML.includes('<div class="page" id="pg-ferias">'));
  assert.ok(HTML.includes('<iframe id="fe-frame" title="Programação de Férias" allow="fullscreen; microphone"></iframe>'));
  assert.ok(HTML.includes('else if(p==="ferias"){const f=document.getElementById("fe-frame");if(f&&!f.getAttribute("src"))f.setAttribute("src","/ferias.html");}'));
  assert.ok(HTML.includes('ferias:"Programação de Férias"'));
  assert.ok(HTML.includes('fb.style.display=rel||lig?"none":""'), "Programação de Férias e Afastados mantêm o botão Atualizar (pg-ferias-topo)");
  assert.ok(HTML.indexOf('data-pg="ferias"') > HTML.indexOf('data-cat="gestao"') && HTML.indexOf('data-pg="ferias"') < HTML.indexOf('data-cat="rh"'), "dentro de Gestão");
});

test("service worker: a página no iframe não vira a cópia offline do painel", () => {
  const sw = fs.readFileSync(path.join(RAIZ, "sw.js"), "utf8");
  assert.ok(sw.includes('if (req.mode === "navigate" && req.destination !== "iframe" && painel) {'));
  assert.ok(sw.includes('const painel = url.pathname === "/" || url.pathname === "/index.html";'));
});

// ---- permissões vindas da Servix (ver e editar) viram o papel dentro da plataforma ----
const ferias = require("../api/_ferias");
const { tem } = ferias;
function baseServix(extra = {}) {
  const b = base();
  const linha = (id, nome, jarvis, papel, perm) => ({ id, nome, papel, ativo: true, dono: false, financeiro: false, permissoes: perm || { abas: ["programacao", "afastados", "aso"], acoes: [], campos: [] }, jarvis_user: jarvis });
  b.usuarios.push(linha("u-jus", "Jussilene Almeida", "jussilenealmeida", "consulta"));
  b.usuarios.push(linha("u-joao", "João Ygor", "joaoygor", "consulta"));
  b.usuarios.push(linha("u-man", "Manual Admin", "manualadmin", "administrador", { abas: ["programacao", "usuarios"], acoes: ["sar2g", "fechar_mes", "gerenciar_usuarios"], campos: ["datas"] }));
  b.usuarios.push(linha("u-mar", "Marcelo", "marcelo", "consulta"));
  b.app_users = [
    { user_key: "jussilenealmeida", perms: { guias: { editferias: true } }, ativo: true },
    { user_key: "manualadmin", perms: {}, ativo: true },
    { user_key: "joyce", perms: {}, ativo: true },
    ...(extra.app_users || [])
  ];
  b.periodos = [{ id: 1, funcionario_id: 1, data_saida: "2027-01-10" }];
  return b;
}
const escreve = usuario => pede(usuario, { method: "PATCH", headers: { "x-fe-path": "/rest/v1/periodos?id=eq.1", "content-type": "application/json" }, body: { data_saida: "2027-02-01" } });
const linhaDe = (a, chave) => a.tabelas.usuarios.find(u => u.jarvis_user === chave);
const marcas = (chave, guias) => ({ app_users: [{ user_key: chave, perms: { guias }, ativo: true }] });
const ordenado = l => l.slice().sort();

test("Servix manda em quem vê: as abas da plataforma vêm das guias (Histórico só para administrador por padrão)", async () => {
  ferias.limparMarcas();
  const a = ambiente(baseServix());
  await pede("amauri", { query: { t: "eu" } });
  assert.deepStrictEqual(ordenado(linhaDe(a, "amauri").permissoes.abas), ["afastados", "aso", "programacao"], "o que o Amauri tinha à mão na plataforma deixa de valer: vale a Servix");
  ferias.limparMarcas();
  const b = ambiente(baseServix(marcas("amauri", { feriasafast: false, asoferias: false, feriashist: true })));
  await pede("amauri", { query: { t: "eu" } });
  assert.deepStrictEqual(ordenado(linhaDe(b, "amauri").permissoes.abas), ["historico", "programacao"], "guia escondida some; Histórico ligado de propósito entra");
});

test("Servix: quem tem a marca 'editar a Programação' vira Administrador (campos da tela + Sar2G) e escreve; sem a marca só consulta", async () => {
  ferias.limparMarcas();
  const a = ambiente(baseServix());
  assert.strictEqual((await escreve("amauri")).statusCode, 403, "Amauri não tem marca: só consulta");
  assert.strictEqual((await escreve("jussilenealmeida")).statusCode, 200, "Jussilene tem a marca editferias: a escrita passa");
  const j = linhaDe(a, "jussilenealmeida");
  assert.strictEqual(j.papel, "administrador");
  assert.deepStrictEqual(ordenado(j.permissoes.campos), ["abono", "cliente", "cobertura", "datas", "dias", "escala", "funcao", "supervisor", "turno"], "só os campos da Programação");
  assert.ok(j.permissoes.acoes.includes("sar2g") && !j.permissoes.acoes.includes("deletar"), "marcar o Sar2G vem junto; apagar não");
  assert.ok(j.permissoes.servix === true && j.permissoes.abas.includes("programacao"));
  assert.strictEqual(linhaDe(a, "amauri").papel, "consulta");
  // O Histórico é só de Programação, Afastados e ASO: a sincronização automática do papel/permissões
  // (vinda das marcas da Servix) não entra, e nunca deveria aparecer com o nome da pessoa sincronizada
  // como se ela mesma tivesse mexido em permissões.
  assert.ok(!(a.tabelas.historico || []).some(h => /Servix/.test(h.campo)), "a sincronização de permissões não vai para o Histórico");
});

test("Servix: 'Demissões' libera concluir demissão, reativar e apagar afastamento (ação deletar), sem os campos da tabela", async () => {
  ferias.limparMarcas();
  const a = ambiente(baseServix(marcas("marcelo", { editdemissoes: true })));
  await pede("marcelo", { query: { t: "eu" } });
  const m = linhaDe(a, "marcelo");
  assert.strictEqual(m.papel, "administrador");
  assert.deepStrictEqual(m.permissoes.campos, []);
  assert.deepStrictEqual(m.permissoes.acoes, ["deletar"]);
  assert.strictEqual(tem(m, "acoes", "deletar"), true, "a regra do banco (pode) enxerga a ação");
  assert.strictEqual(tem(m, "campos", "datas"), false);
});

test("Servix: tirar a marca devolve a pessoa a Consulta na próxima leitura; ações que a Servix não controla ficam", async () => {
  ferias.limparMarcas();
  const a = ambiente(baseServix(marcas("marcelo", { editferias: true, editdemissoes: true })));
  linhaDe(a, "marcelo").permissoes.acoes = ["gerenciar_usuarios"];
  await pede("marcelo", { query: { t: "eu" } });
  const m = linhaDe(a, "marcelo");
  assert.strictEqual(m.papel, "administrador");
  assert.deepStrictEqual(ordenado(m.permissoes.acoes), ["deletar", "gerenciar_usuarios", "sar2g"], "o que a Servix não controla continua");
  a.tabelas.app_users.find(x => x.user_key === "marcelo").perms = { guias: { editferias: false, editdemissoes: false } };
  ferias.limparMarcas();   // em produção a leitura é renovada em até 15 s
  assert.strictEqual((await escreve("marcelo")).statusCode, 403);
  const m2 = linhaDe(a, "marcelo");
  assert.strictEqual(m2.papel, "consulta");
  assert.deepStrictEqual(m2.permissoes.campos, []);
  assert.deepStrictEqual(m2.permissoes.acoes, ["gerenciar_usuarios"], "sar2g e deletar saem; o resto fica");
});

test("Servix: 'Fechar e abrir mês' libera só a ação fechar_mes (sem campos, sem Sar2G, sem apagar)", async () => {
  ferias.limparMarcas();
  const a = ambiente(baseServix(marcas("marcelo", { editmeses: true })));
  await pede("marcelo", { query: { t: "eu" } });
  const m = linhaDe(a, "marcelo");
  assert.strictEqual(m.papel, "administrador", "o banco só deixa mexer nos meses o papel Administrador");
  assert.deepStrictEqual(m.permissoes.campos, []);
  assert.deepStrictEqual(m.permissoes.acoes, ["fechar_mes"]);
  assert.strictEqual(tem(m, "acoes", "fechar_mes"), true);
  assert.strictEqual(tem(m, "acoes", "sar2g"), false);
  assert.strictEqual(tem(m, "campos", "datas"), false);
  a.tabelas.app_users.find(x => x.user_key === "marcelo").perms = { guias: { editmeses: false } };
  ferias.limparMarcas();
  await pede("marcelo", { query: { t: "eu" } });
  assert.strictEqual(linhaDe(a, "marcelo").papel, "consulta", "tirou a marca: volta a só consultar");
});

test("Servix: administrador da Servix edita tudo por padrão; a marca desligada vale por cima", async () => {
  ferias.limparMarcas();
  const a = ambiente(baseServix());
  await pede("joaoygor", { query: { t: "eu" } });
  const j = linhaDe(a, "joaoygor");
  assert.strictEqual(j.papel, "administrador", "ADMINS da Servix editam sem marca");
  assert.deepStrictEqual(ordenado(j.permissoes.campos), ordenado(["abono", "cliente", "cobertura", "datas", "dias", "escala", "funcao", "supervisor", "turno", "situacao", "retorno"]));
  assert.ok(j.permissoes.acoes.includes("sar2g") && j.permissoes.acoes.includes("deletar") && j.permissoes.acoes.includes("fechar_mes"));
  assert.ok(j.permissoes.abas.includes("historico"), "administrador vê o Histórico por padrão");

  ferias.limparMarcas();
  const b = ambiente(baseServix(marcas("joaoygor", { editferias: false, editafast: false, editdemissoes: false, editmeses: false })));
  await pede("joaoygor", { query: { t: "eu" } });
  assert.strictEqual(linhaDe(b, "joaoygor").papel, "consulta", "com tudo desligado, nem o administrador edita");
});

test("ASO: a data do último periódico só é gravada por quem tem a marca 'ASO' (ou é dono/Master/administrador da Servix); fica no histórico", async () => {
  ferias.limparMarcas();
  const dados = baseServix(marcas("marcelo", { editaso: true }));
  dados.funcionarios = [{ id: 7, nome: "Fulano de Tal" }];
  dados.aso = [{ funcionario_id: 7, ultimo_exame: "2025-01-10", exemplo: true, carregado_em: "2026-12-01T10:00:00Z" }];
  dados.app_users.push({ user_key: "amauri", perms: {}, ativo: true });
  const a = ambiente(dados);
  const grava = (u, corpo) => pede(u, { method: "POST", query: { t: "aso-ultimo" }, body: corpo });

  assert.strictEqual((await pede("marcelo", { query: { t: "eu" } })).body.aso, true, "a página recebe o aviso de que pode editar");
  assert.strictEqual((await pede("amauri", { query: { t: "eu" } })).body.aso, false);
  assert.strictEqual((await pede("joyce", { query: { t: "eu" } })).body.aso, true, "a dona sempre edita");

  assert.strictEqual((await grava("amauri", { funcionario_id: 7, ultimo_exame: "2026-06-01" })).statusCode, 403, "sem a marca, não grava");
  assert.strictEqual(a.tabelas.aso[0].ultimo_exame, "2025-01-10");

  const ok = await grava("marcelo", { funcionario_id: 7, ultimo_exame: "2026-06-01" });
  assert.strictEqual(ok.statusCode, 200);
  assert.strictEqual(a.tabelas.aso[0].ultimo_exame, "2026-06-01");
  assert.strictEqual(a.tabelas.aso[0].exemplo, false, "deixou de ser data de exemplo");
  assert.strictEqual(a.tabelas.aso[0].carregado_em, "2026-12-01T10:00:00Z", "a hora da carga da planilha não muda");
  const h = a.tabelas.historico.find(x => x.tabela === "aso");
  assert.ok(h && h.campo === "ultimo_exame" && h.valor_antigo === "2025-01-10" && h.valor_novo === "2026-06-01" && h.funcionario_nome === "Fulano de Tal" && h.autor_nome === "Marcelo");

  assert.strictEqual((await grava("marcelo", { funcionario_id: 7, ultimo_exame: "2026-06-01" })).body.mudou, false, "mesma data: não grava nem registra de novo");
  assert.strictEqual(a.tabelas.historico.filter(x => x.tabela === "aso").length, 1);
  for (const ruim of ["31/12/2026", "2026-02-30", "1999-12-31", "2099-01-01", "abc"]) {
    assert.strictEqual((await grava("marcelo", { funcionario_id: 7, ultimo_exame: ruim })).statusCode, 400, "recusa " + ruim);
  }
  assert.strictEqual((await grava("marcelo", { funcionario_id: 999, ultimo_exame: "2026-06-01" })).statusCode, 404);
  assert.strictEqual((await grava("marcelo", { funcionario_id: "x", ultimo_exame: "2026-06-01" })).statusCode, 400);
  assert.strictEqual((await pede("marcelo", { query: { t: "aso-ultimo" } })).statusCode, 405, "só POST");
  assert.strictEqual(linhaDe(a, "marcelo").papel, "consulta", "a marca do ASO não vira Administrador na Programação");

  ferias.limparMarcas();
  assert.strictEqual((await grava("joaoygor", { funcionario_id: 7, ultimo_exame: "2026-07-01" })).statusCode, 200, "administrador da Servix edita por padrão");
  a.tabelas.app_users.push({ user_key: "joaoygor", perms: { guias: { editaso: false } }, ativo: true });
  a.tabelas.app_users = a.tabelas.app_users.filter((x, i, l) => x.user_key !== "joaoygor" || i === l.length - 1);
  ferias.limparMarcas();
  assert.strictEqual((await grava("joaoygor", { funcionario_id: 7, ultimo_exame: "2026-08-01" })).statusCode, 403, "a marca desligada vale por cima");
});

test("ASO: importar o documento (foto/PDF) lê matrícula, nome e data e casa com o cadastro, sem gravar nada sozinho", async () => {
  ferias.limparMarcas();
  const documentoAsoLib = require("../api/_aso_documento");
  const lerTextoOriginal = documentoAsoLib.lerTexto;
  let ultimoBuf = null;
  documentoAsoLib.lerTexto = async (buf) => { ultimoBuf = buf; return documentoAsoLib.__textoDeTeste || ""; };
  try {
    const dados = baseServix(marcas("marcelo", { editaso: true }));
    dados.funcionarios = [
      { id: 7, codigo: 4402, nome: "EVELIN DA SILVA TORRES" },
      { id: 8, codigo: 4403, nome: "FULANO DE TAL HOMONIMO" },
      { id: 9, codigo: 4404, nome: "FULANO DE TAL HOMONIMO" }
    ];
    dados.aso = [{ funcionario_id: 7, ultimo_exame: "2025-01-10", exemplo: true }];
    const a = ambiente(dados);
    const manda = (u, corpo) => pede(u, { method: "POST", query: { t: "aso-documento" }, body: corpo });

    assert.strictEqual((await manda("amauri", { arquivo: "QQ==" })).statusCode, 403, "sem a marca do ASO, não lê");
    assert.strictEqual((await pede("marcelo", { query: { t: "aso-documento" } })).statusCode, 405, "só POST");
    assert.strictEqual((await manda("marcelo", {})).statusCode, 400, "sem arquivo, recusa");

    documentoAsoLib.__textoDeTeste = "Matrícula: 004402\nNome:\nEVELIN DA SILVA TORRES\n01/12/2026 Avaliação Clínica Ocupacional - Cod 0295";
    const r1 = await manda("marcelo", { arquivo: "QQ==" });
    assert.strictEqual(r1.statusCode, 200);
    assert.strictEqual(r1.body.status, "atualizar");
    assert.strictEqual(r1.body.funcionario.id, 7);
    assert.strictEqual(r1.body.lido.data, "2026-12-01");
    assert.strictEqual(r1.body.atual, "2025-01-10");
    assert.ok(Buffer.isBuffer(ultimoBuf) && ultimoBuf.toString() === "A", "o arquivo chega decodificado, só na memória");
    assert.strictEqual(a.tabelas.aso[0].ultimo_exame, "2025-01-10", "só leu: não gravou nada sozinho");

    documentoAsoLib.__textoDeTeste = "Matrícula: 004402\nNome:\nEVELIN DA SILVA TORRES\n10/01/2025 Avaliação Clínica Ocupacional - Cod 0295";
    assert.strictEqual((await manda("marcelo", { arquivo: "QQ==" })).body.status, "igual", "mesma data que já está gravada");

    documentoAsoLib.__textoDeTeste = "Matrícula: 004402\nNome:\nEVELIN DA SILVA TORRES\n10/01/2020 Avaliação Clínica Ocupacional - Cod 0295";
    assert.strictEqual((await manda("marcelo", { arquivo: "QQ==" })).body.status, "mais_antiga");

    documentoAsoLib.__textoDeTeste = "Matrícula: 004402\nNome:\nEVELIN DA SILVA TORRES\nsem nenhuma data reconhecível aqui";
    assert.strictEqual((await manda("marcelo", { arquivo: "QQ==" })).body.status, "sem_data");

    documentoAsoLib.__textoDeTeste = "Matrícula: 999999\nNome:\nNINGUEM CONHECIDO AQUI\n01/12/2026 Avaliação Clínica Ocupacional - Cod 0295";
    assert.strictEqual((await manda("marcelo", { arquivo: "QQ==" })).body.status, "sem_cadastro");

    documentoAsoLib.__textoDeTeste = "Nome:\nFULANO DE TAL HOMONIMO\n01/12/2026 Avaliação Clínica Ocupacional - Cod 0295";
    const r2 = await manda("marcelo", { arquivo: "QQ==" });
    assert.strictEqual(r2.body.status, "varios_candidatos", "sem matrícula e com nome repetido, pede para escolher");
    assert.strictEqual(r2.body.candidatos.length, 2);

    documentoAsoLib.lerTexto = async () => { throw new Error("Não consegui ler esse documento."); };
    assert.strictEqual((await manda("marcelo", { arquivo: "QQ==" })).statusCode, 400, "erro de leitura vira 400, não quebra");
  } finally {
    documentoAsoLib.lerTexto = lerTextoOriginal;
    delete documentoAsoLib.__textoDeTeste;
  }
});

// relatório "Relação de exames a vencer": cabeçalho repetido a cada cliente, totais no meio, datas em serial do Excel
function relatorioAso() {
  const XLSX = require("xlsx");
  const serial = iso => Math.round((Date.parse(iso + "T00:00:00Z") - Date.parse("1899-12-30T00:00:00Z")) / 86400000);
  const cab = ["Código", "Nome do Funcionario", "Função", "Últ.Exame", "Vencimento", "Admissão", "Nascimento", "Região"];
  const f = (c, n, d) => [c, n, "PORTEIRO", d ? serial(d) : null, 46177, 42775, 24579, "CAMPINAS - SP"];
  const aoa = [
    ["Emp-Fil: 009-001 - SERVCAMP"], ["Cliente: 00408 - COND UM"], [], ["RELAÇÃO DE EXAMES A VENCER"], cab,
    f(18, "SIDNEI DOS SANTOS", "2026-05-01"),          // mais nova que a do sistema: atualiza
    f(19, "JOÃO D'ÁVILA", "2026-03-01"),               // já igual
    f(20, "MARIA DA SILVA", "2024-01-01"),             // mais antiga que a do sistema: ignora
    ["Total do Cliente =====>      3"], [],
    ["Cliente: 00500 - COND DOIS"], [], cab,
    f(21, "CARLOS PEREIRA", "2026-04-10"),             // sem registro de ASO: atualiza
    f(22, "NOME QUE NAO BATE", "2026-04-10"),          // código existe, nome diferente
    f(23, "NAO CADASTRADO", "2026-04-10"),             // código que não existe
    f(24, "SEM DATA", null),
    f(25, "DATA DO FUTURO", "2099-01-01"),
    f(18, "SIDNEI DOS SANTOS", "2026-02-01"),          // repetido: vale a mais recente
    ["Total da Filial  =====>    8"]
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Planilha1");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }).toString("base64");
}

test("ASO: importar o relatório do Excel — confere antes (simular) e só grava o que é mais novo; fica no histórico", async () => {
  ferias.limparMarcas();
  const dados = baseServix(marcas("marcelo", { editaso: true }));
  dados.funcionarios = [
    { id: 1, codigo: 18, nome: "Sidnei dos Santos" }, { id: 2, codigo: 19, nome: "João D'Ávila" }, { id: 3, codigo: 20, nome: "Maria da Silva" },
    { id: 4, codigo: 21, nome: "Carlos Pereira Junior" }, { id: 5, codigo: 22, nome: "Outra Pessoa Completamente" }, { id: 6, codigo: 24, nome: "Sem Data" },
    { id: 7, codigo: 25, nome: "Data do Futuro" }
  ];
  dados.aso = [
    { funcionario_id: 1, ultimo_exame: "2025-05-01", exemplo: true, carregado_em: "2026-12-01T10:00:00Z" },
    { funcionario_id: 2, ultimo_exame: "2026-03-01", exemplo: false, carregado_em: "2026-12-01T10:00:00Z" },
    { funcionario_id: 3, ultimo_exame: "2025-06-01", exemplo: false, carregado_em: "2026-12-01T10:00:00Z" }
  ];
  dados.app_users.push({ user_key: "amauri", perms: {}, ativo: true });
  const a = ambiente(dados);
  const arquivo = relatorioAso();
  const manda = (u, corpo) => pede(u, { method: "POST", query: { t: "aso-importar" }, body: corpo });

  assert.strictEqual((await manda("amauri", { arquivo })).statusCode, 403, "sem a marca, não importa");
  assert.strictEqual((await pede("marcelo", { query: { t: "aso-importar" } })).statusCode, 405, "só POST");
  assert.strictEqual((await manda("marcelo", {})).statusCode, 400, "sem arquivo");
  assert.strictEqual((await manda("marcelo", { arquivo: Buffer.from("isto não é Excel").toString("base64") })).statusCode, 400);

  const sim = await manda("marcelo", { arquivo });
  assert.strictEqual(sim.statusCode, 200);
  assert.strictEqual(sim.body.simulado, true);
  assert.strictEqual(sim.body.gravados, 0);
  const st = c => (sim.body.itens.find(i => i.codigo === c) || {}).status;
  assert.strictEqual(st(18), "atualizar");
  assert.strictEqual(sim.body.itens.find(i => i.codigo === 18).nova, "2026-05-01", "código repetido: vale a data mais recente");
  assert.strictEqual(st(19), "igual");
  assert.strictEqual(st(20), "mais_antiga");
  assert.strictEqual(st(21), "atualizar", "nome do relatório é o do cadastro cortado: bate");
  assert.strictEqual(st(22), "nome_diferente");
  assert.strictEqual(st(23), "sem_cadastro");
  assert.strictEqual(st(24), "sem_data");
  assert.strictEqual(st(25), "data_invalida");
  assert.strictEqual(sim.body.resumo.lidas, 9);
  assert.strictEqual(sim.body.resumo.repetidos, 1);
  assert.strictEqual(a.tabelas.aso.length, 3, "simular não grava nada");
  assert.strictEqual(a.tabelas.aso[0].ultimo_exame, "2025-05-01");
  assert.ok(!(a.tabelas.historico || []).some(h => h.tabela === "aso"));

  const real = await manda("marcelo", { arquivo, simular: false });
  assert.strictEqual(real.statusCode, 200);
  assert.strictEqual(real.body.gravados, 2);
  const aso = id => a.tabelas.aso.find(x => x.funcionario_id === id);
  assert.strictEqual(aso(1).ultimo_exame, "2026-05-01");
  assert.strictEqual(aso(1).exemplo, false);
  assert.strictEqual(aso(1).carregado_em, "2026-12-01T10:00:00Z", "a hora da carga da planilha não muda");
  assert.strictEqual(aso(4).ultimo_exame, "2026-04-10", "quem não tinha registro passa a ter");
  assert.strictEqual(aso(3).ultimo_exame, "2025-06-01", "data mais antiga que a do sistema é ignorada");
  assert.strictEqual(aso(2).ultimo_exame, "2026-03-01");
  assert.ok(!aso(5) && !aso(6) && !aso(7));
  const hs = a.tabelas.historico.filter(h => h.tabela === "aso");
  assert.strictEqual(hs.length, 2);
  const h1 = hs.find(h => h.funcionario_id === 1);
  assert.ok(h1.campo === "ultimo_exame" && h1.valor_antigo === "2025-05-01" && h1.valor_novo === "2026-05-01" && h1.autor_nome === "Marcelo" && h1.funcionario_nome === "Sidnei dos Santos");

  assert.strictEqual((await manda("marcelo", { arquivo, simular: false })).body.gravados, 0, "de novo: nada mais para mudar");
  assert.strictEqual(a.tabelas.historico.filter(h => h.tabela === "aso").length, 2);
  ferias.limparMarcas();
  assert.strictEqual((await manda("joyce", { arquivo })).statusCode, 200, "a dona sempre pode");
});

test("ASO: importar a Convocação de Exames (Empresa, Nome, Refazer em): último periódico = Refazer em − 365 dias", async () => {
  ferias.limparMarcas();
  const XLSX = require("xlsx");
  const serial = iso => Math.round((Date.parse(iso + "T00:00:00Z") - Date.parse("1899-12-30T00:00:00Z")) / 86400000);
  const SC = "Serv Camp Terceirização de Mão de Obra e Comércio Ltda (Serv Camp)", FA = "ServCamp Terceirização de Mão de Obra e Comércio Ltda (Serv Camp Facilities)";
  const aoa = [["Convocação de Exames"], ["Empresa", "Nome", "SETOR", "CARGO", "Refazer em"],
    [SC, "ROSANA CRISTINA MARTINS DA SILVA", "X", "Y", serial("2027-10-23")],     // último = 23/10/2026
    [FA, "JORDAO GONÇALVES DA SILVA", "X", "Y", serial("2027-11-25")],            // acento diferente do cadastro: bate
    [SC, "AECIO AMORIM REIS", "X", "Y", "sem histórico"],
    [SC, "CARLOS ANTIGO", "X", "Y", serial("2026-12-01")],                          // último = 01/12/2025, o sistema já tem mais novo
    [FA, "ROSANA CRISTINA MARTINS DA SILVA", "X", "Y", serial("2027-10-23")],      // mesmo nome, mas só existe na outra empresa
    [SC, "PESSOA QUE NAO EXISTE", "X", "Y", serial("2027-01-01")],
    [SC, "IGUAL JA", "X", "Y", serial("2027-03-05")]];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Convocação de Exames");
  const arquivo = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }).toString("base64");
  const dados = baseServix(marcas("marcelo", { editaso: true }));
  dados.funcionarios = [
    { id: 1, codigo: 309, nome: "Rosana Cristina Martins da Silva", empresa: "SERV CAMP" }, { id: 2, codigo: 577, nome: "Jordao Goncalves da Silva", empresa: "FACILITES" },
    { id: 3, codigo: 50, nome: "Aecio Amorim Reis", empresa: "SERV CAMP" }, { id: 4, codigo: 60, nome: "Carlos Antigo", empresa: "SERV CAMP" },
    { id: 5, codigo: 70, nome: "Igual Ja", empresa: "SERV CAMP" }
  ];
  dados.aso = [{ funcionario_id: 4, ultimo_exame: "2026-06-01", exemplo: false }, { funcionario_id: 5, ultimo_exame: "2026-03-05", exemplo: false }];
  const a = ambiente(dados);
  const manda = corpo => pede("marcelo", { method: "POST", query: { t: "aso-importar" }, body: corpo });
  const sim = await manda({ arquivo });
  assert.strictEqual(sim.statusCode, 200);
  const por = n => sim.body.itens.find(i => i.nome === n);
  const itensRosana = sim.body.itens.filter(i => i.nome === "ROSANA CRISTINA MARTINS DA SILVA");
  assert.strictEqual(itensRosana.length, 2, "empresas diferentes não se misturam");
  assert.ok(itensRosana.some(i => i.status === "atualizar" && i.nova === "2026-10-23" && i.codigo === 309));
  assert.ok(itensRosana.some(i => i.status === "empresa_diferente"));
  assert.strictEqual(por("JORDAO GONÇALVES DA SILVA").nova, "2026-11-25", "25/11/2027 − 365 dias");
  assert.strictEqual(por("AECIO AMORIM REIS").status, "sem_data");
  assert.strictEqual(por("CARLOS ANTIGO").status, "mais_antiga");
  assert.strictEqual(por("PESSOA QUE NAO EXISTE").status, "sem_cadastro");
  assert.strictEqual(por("IGUAL JA").status, "igual");
  assert.strictEqual(a.tabelas.aso.length, 2, "simular não grava");
  const real = await manda({ arquivo, simular: false });
  assert.strictEqual(real.body.gravados, 2);
  const aso = id => a.tabelas.aso.find(x => x.funcionario_id === id);
  assert.strictEqual(aso(1).ultimo_exame, "2026-10-23");
  assert.strictEqual(aso(2).ultimo_exame, "2026-11-25");
  assert.strictEqual(aso(4).ultimo_exame, "2026-06-01");
  assert.ok(!aso(3));
  assert.strictEqual(a.tabelas.historico.filter(h => h.tabela === "aso").length, 2);
});

test("ferias.html: o botão 'Importar relatório' do ASO só aparece para quem pode editar e grava só depois da conferência", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "ferias.html"), "utf8");
  assert.ok(/id="aso-importar"[^>]*style="display:none"/.test(html), "começa escondido");
  assert.ok(html.includes("$('#aso-importar').style.display = asoPodeEditar() ? '' : 'none'"), "só para quem pode editar o ASO");
  assert.ok(html.includes("t=aso-importar") && html.includes("simular: simular") && html.includes("asoImpChamar(true)") && html.includes("asoImpChamar(false)"), "primeiro simula, depois grava");
  assert.ok(html.includes("fica a do sistema"), "avisa que data mais antiga não substitui");
});

test("ferias.html: buscar um nome leva ao colaborador (quem tem o nome vem primeiro e o mês dele manda), mesmo que seja supervisor de outros", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "ferias.html"), "utf8");
  assert.ok(html.includes("const doNome = x => (x.nome||'').toLowerCase().includes(q) ? 1 : 0;"), "o nome buscado vem primeiro na ordem alfabética");
  assert.ok(html.includes("if(doNome.length) achados = doNome;"), "o mês do nome buscado manda, não o da equipe que ele supervisiona");
});

test("RH: aniversariantes do mês em ordem de data (dia 1 ao 31), e no mesmo dia por nome", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "ferias.html"), "utf8");
  assert.ok(html.includes("return (rhNasc(a.codigo).d - rhNasc(b.codigo).d) || String(a.nome).localeCompare(String(b.nome),'pt-BR');"), "ordena pelo dia");
  assert.ok(!html.includes("// sempre em ordem alfabética"), "não é mais só alfabética");
});

test("RH: o cartão modelo fica no banco (config), não só no navegador de quem anexou", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "ferias.html"), "utf8");
  const rota = fs.readFileSync(path.join(__dirname, "..", "api", "_ferias.js"), "utf8");
  assert.ok(/const TABELAS = new Set\([^)]*"config"/.test(rota), "a página pode ler e gravar a config");
  assert.ok(html.includes("var MODELO_DB = 'rh_cartao_modelo'"), "chave do cartão no banco");
  assert.ok(html.includes("sb.from('config').upsert({chave: MODELO_DB"), "anexar/ajustar grava no banco");
  assert.ok(html.includes("sb.from('config').select('valor').eq('chave', MODELO_DB)"), "quem abre o RH lê o cartão do banco");
  assert.ok(html.includes("rhModeloNuvem(false);"), "guardar sempre manda para o banco");
  assert.ok(html.includes("if(modelo) rhModeloNuvem(true)"), "o cartão que já está num navegador sobe sozinho se o banco não tem");
  assert.ok(html.includes("rhModeloCarregar();"), "carrega ao abrir");
});

test("RH: quem está em fora_da_programacao com aniversario=true aparece nos aniversariantes sem entrar na Programação", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "ferias.html"), "utf8");
  const rota = fs.readFileSync(path.join(__dirname, "..", "api", "_ferias.js"), "utf8");
  assert.ok(/const TABELAS = new Set\([^)]*"fora_da_programacao"/.test(rota), "a página pode ler a tabela");
  assert.ok(html.includes("sb.from('fora_da_programacao').select('codigo,nome,empresa,nascimento').eq('aniversario', true)"), "só as marcadas para aniversário");
  assert.ok(html.includes("RH_FORA.forEach(function(r){"), "entram em rhGente depois de quem está na Programação");
  assert.ok(html.includes("RH_FORA.forEach(function(x){ NASC_MAPA[String(x.codigo)] = x.nascimento; });"), "a data de nascimento vem da própria linha");
});

test("Servix: só 'editar Afastados' libera situação e retorno; 'ASO' só fica guardado", async () => {
  ferias.limparMarcas();
  const a = ambiente(baseServix(marcas("amauri", { editafast: true, editaso: true })));
  await pede("amauri", { query: { t: "eu" } });
  const m = linhaDe(a, "amauri");
  assert.strictEqual(m.papel, "administrador");
  assert.deepStrictEqual(ordenado(m.permissoes.campos), ["retorno", "situacao"]);
  assert.ok(!m.permissoes.acoes.includes("sar2g"));
  ferias.limparMarcas();
  const b = ambiente(baseServix(marcas("amauri", { editaso: true })));
  await pede("amauri", { query: { t: "eu" } });
  assert.strictEqual(linhaDe(b, "amauri").papel, "consulta", "a marca do ASO só vale na rota do ASO; não muda o papel na Programação");
});

// ---- Solicitações de férias: o supervisor manda (texto ou fala já transcrita no navegador), quem já pode editar a Programação decide ----

function comFuncionario(extra = {}) {
  const t = base();
  t.usuarios.push({ id: "u-adr", nome: "Adriano Macedo", papel: "consulta", ativo: true, dono: false, financeiro: false, permissoes: {}, jarvis_user: "adrianomacedo" });
  t.funcionarios = [{ id: 1, codigo: 30, nome: "Alan", situacao: "ativo", supervisor: "Adriano Macedo" }];
  t.app_users = [...(t.app_users || []), ...(extra.app_users || [])];
  return t;
}

test("t=eu: solicitante é automático (supervisor de alguém ativo, ou administrador/dona da Servix); revisor só com quem já edita a Programação", async () => {
  ferias.limparMarcas();
  const a = ambiente(comFuncionario());
  const adr = await pede("adrianomacedo", { query: { t: "eu" } });
  assert.strictEqual(adr.body.solicitante, true, "é supervisor do Alan, que está ativo");
  assert.strictEqual(adr.body.revisor, false, "sem a marca editferias");

  const amauri = await pede("amauri", { query: { t: "eu" } });
  assert.strictEqual(amauri.body.solicitante, false, "não supervisiona ninguém nem é administrador");

  const joyce = await pede("joyce", { query: { t: "eu" } });
  assert.strictEqual(joyce.body.solicitante, true, "dona: manda mesmo sem supervisionar ninguém");
  assert.strictEqual(joyce.body.revisor, true, "dona: também recebe, mesmo sem a marca");

  ferias.limparMarcas();
  ambiente(comFuncionario({ app_users: [{ user_key: "adrianomacedo", perms: { guias: { editferias: true } }, ativo: true }] }));
  const adr2 = await pede("adrianomacedo", { query: { t: "eu" } });
  assert.strictEqual(adr2.body.revisor, true, "com a marca de editar a Programação, também vira revisor");
});

test("Solicitações: criar exige ser supervisor de alguém ativo (ou administrador); vazio não grava", async () => {
  ferias.limparMarcas();
  const a = ambiente(comFuncionario());

  const negado = await pede("amauri", { method: "POST", query: { t: "solicitacao-criar" }, body: { descricao: "Solicito férias para o Alan" } });
  assert.strictEqual(negado.statusCode, 403);

  const vazio = await pede("adrianomacedo", { method: "POST", query: { t: "solicitacao-criar" }, body: { descricao: "   " } });
  assert.strictEqual(vazio.statusCode, 400);
  assert.strictEqual((a.tabelas.solicitacoes_ferias || []).length, 0);

  const r = await pede("adrianomacedo", { method: "POST", query: { t: "solicitacao-criar" }, body: { descricao: "Solicito férias para o Alan da RE 30, para agosto de 2027" } });
  assert.strictEqual(r.statusCode, 200);
  assert.strictEqual(a.tabelas.solicitacoes_ferias.length, 1);
  const linha = a.tabelas.solicitacoes_ferias[0];
  assert.strictEqual(linha.supervisor_nome, "Adriano Macedo");
  assert.strictEqual(linha.status, "pendente");
  assert.ok(linha.descricao.includes("RE 30"));

  const j = await pede("joyce", { method: "POST", query: { t: "solicitacao-criar" }, body: { descricao: "teste da dona" } });
  assert.strictEqual(j.statusCode, 200, "a dona manda mesmo sem supervisionar ninguém");
});

test("Solicitações: quem manda só vê as próprias; quem recebe vê todas e marca Atendida/Recusada", async () => {
  ferias.limparMarcas();
  const t = comFuncionario({ app_users: [{ user_key: "jussilenealmeida", perms: { guias: { editferias: true } }, ativo: true }] });
  t.usuarios.push({ id: "u-jus", nome: "Jussilene Almeida", papel: "consulta", ativo: true, dono: false, financeiro: false, permissoes: {}, jarvis_user: "jussilenealmeida" });
  t.funcionarios.push({ id: 2, codigo: 31, nome: "Outra Pessoa", situacao: "ativo", supervisor: "Jussilene Almeida" });
  const a = ambiente(t);

  await pede("adrianomacedo", { method: "POST", query: { t: "solicitacao-criar" }, body: { descricao: "pedido do Adriano" } });
  await pede("jussilenealmeida", { method: "POST", query: { t: "solicitacao-criar" }, body: { descricao: "pedido da Jussilene" } });

  const vistoPeloAdriano = await pede("adrianomacedo", { query: { t: "solicitacoes-listar" } });
  assert.strictEqual(vistoPeloAdriano.body.revisor, false);
  assert.strictEqual(vistoPeloAdriano.body.linhas.length, 1, "só vê o que ele mesmo mandou");
  assert.strictEqual(vistoPeloAdriano.body.linhas[0].descricao, "pedido do Adriano");

  const vistoPelaJussilene = await pede("jussilenealmeida", { query: { t: "solicitacoes-listar" } });
  assert.strictEqual(vistoPelaJussilene.body.revisor, true);
  assert.strictEqual(vistoPelaJussilene.body.linhas.length, 2, "quem recebe vê de todo mundo");

  const id = vistoPelaJussilene.body.linhas.find(l => l.descricao === "pedido do Adriano").id;

  const negado = await pede("adrianomacedo", { method: "POST", query: { t: "solicitacao-responder" }, body: { id, status: "atendida" } });
  assert.strictEqual(negado.statusCode, 403, "quem manda não pode responder");

  const statusInvalido = await pede("jussilenealmeida", { method: "POST", query: { t: "solicitacao-responder" }, body: { id, status: "sei-la" } });
  assert.strictEqual(statusInvalido.statusCode, 400);

  const ok = await pede("jussilenealmeida", { method: "POST", query: { t: "solicitacao-responder" }, body: { id, status: "atendida" } });
  assert.strictEqual(ok.statusCode, 200);
  const linha = a.tabelas.solicitacoes_ferias.find(l => l.id === id);
  assert.strictEqual(linha.status, "atendida");
  assert.strictEqual(linha.respondido_nome, "Jussilene Almeida");
  assert.ok(linha.respondido_em);
});

test("Servix: a plataforma não tem mais configuração própria; Administrador antigo sem marca vira Consulta (a Servix é a fonte)", async () => {
  ferias.limparMarcas();
  const a = ambiente(baseServix());
  await pede("manualadmin", { query: { t: "eu" } });
  const m = linhaDe(a, "manualadmin");
  assert.strictEqual(m.papel, "consulta", "sem marca na Servix, deixa de editar");
  assert.deepStrictEqual(m.permissoes.acoes, ["gerenciar_usuarios"], "fechar_mes sem marca sai; o que a Servix não controla é preservado");
  assert.ok(!m.permissoes.abas.includes("usuarios"), "a aba Usuários não existe mais");
});

test("Servix: a dona e os Master nunca são mexidos", async () => {
  ferias.limparMarcas();
  const b = baseServix();
  b.usuarios.push({ id: "u-ms", nome: "Mestre", papel: "master", ativo: true, dono: false, financeiro: false, permissoes: {}, jarvis_user: "mestre" });
  const a = ambiente(b);
  const antes = [JSON.stringify(linhaDe(a, "joyce")), JSON.stringify(linhaDe(a, "mestre"))];
  await pede("joyce", { query: { t: "eu" } });
  await pede("mestre", { query: { t: "eu" } });
  assert.deepStrictEqual([JSON.stringify(linhaDe(a, "joyce")), JSON.stringify(linhaDe(a, "mestre"))], antes);
});

test("Servix: o Financeiro só vale com a guia ligada de propósito (administrador não ganha sozinho)", async () => {
  ferias.limparMarcas();
  const a = ambiente(baseServix(marcas("amauri", { finferias: true })));
  await pede("amauri", { query: { t: "eu" } });
  await pede("joaoygor", { query: { t: "eu" } });
  assert.strictEqual(linhaDe(a, "amauri").financeiro, true);
  assert.strictEqual(linhaDe(a, "joaoygor").financeiro, false, "ser administrador da Servix não dá o Financeiro");
});

test("tela Usuários da plataforma acabou: a rota responde que passou para a Servix, até para a dona", async () => {
  ferias.limparMarcas();
  ambiente(baseServix());
  for (const u of ["joyce", "amauri"]) {
    const r = await pede(u, { method: "POST", body: { acao: "listar" }, headers: { "x-fe-path": "/functions/v1/usuarios" } });
    assert.strictEqual(r.statusCode, 410);
    assert.match(r.body.erro, /passou para a Servix/);
  }
});

test("Servix: leitura das marcas renovada a cada 15 s e o portão do servidor continua o mesmo", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "api", "_ferias.js"), "utf8");
  assert.match(src, /const MARCAS_TTL = 15 \* 1000;/);
  assert.match(src, /const eu = await aplicarMarcasDaServix\(db, await euDe\(db, ator, q\.nome\), ator\);/);
  assert.match(src, /const editor = u => !!\(u && u\.ativo && \(u\.dono \|\| u\.papel === "master" \|\| u\.papel === "administrador"\)\);/);
});

test("RH: quem foi desligado não aparece em Aniversariantes nem em Colaboradores", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "ferias.html"), "utf8");
  const i = html.indexOf("function rhGente(){");
  assert.ok(i > 0, "achou rhGente");
  assert.ok(html.slice(i, i + 500).includes("if(r.situacao === 'desligado') return;"), "pula os desligados");
});


// ── áudio da solicitação: o servidor tem que deixar o microfone ligar ────────
test("áudio da solicitação: o cabeçalho do servidor libera o microfone só para o próprio sistema", () => {
  const vc = JSON.parse(fs.readFileSync(path.join(RAIZ, "vercel.json"), "utf8"));
  const todos = [].concat(...(vc.headers || []).map(h => h.headers || []));
  const pol = todos.find(h => h.key === "Permissions-Policy");
  assert.ok(pol, "tem Permissions-Policy");
  assert.match(pol.value, /microphone=\(self\)/, "microfone liberado para o próprio sistema (o iframe da Programação herda)");
  assert.match(pol.value, /camera=\(\)/, "câmera continua bloqueada");
  assert.match(pol.value, /geolocation=\(\)/, "localização continua bloqueada");
});

test("áudio da solicitação: se o navegador negar o microfone, a tela explica em vez de ficar muda", () => {
  const f = fs.readFileSync(path.join(RAIZ, "ferias.html"), "utf8");
  assert.ok(f.includes("'not-allowed': 'O navegador bloqueou o microfone."), "avisa quando o microfone é negado");
  assert.ok(f.includes("'audio-capture'"), "avisa quando não há microfone");
});

test("áudio da solicitação: botão Apagar limpa o texto e cancela a gravação sem aproveitar o que foi falado", () => {
  const f = fs.readFileSync(path.join(RAIZ, "ferias.html"), "utf8");
  assert.ok(f.includes('id="solicm-apagar"'), "o botão existe no modal");
  assert.ok(f.includes("$('#solicm-apagar')"), "o botão é ligado ao formulário");
  assert.ok(/r\.onresult = null;[^\n]*r\.abort\(\)|r\.onresult = null;[\s\S]{0,120}r\.abort\(\)/.test(f), "cancela (abort) e ignora o que ainda chegar");
  assert.ok(/txt\.value = '';\s*\n\s*msgEl\.textContent = ''/.test(f), "limpa o texto e o aviso");
});

test("áudio da solicitação: corrigir uma palavra no campo (mesmo gravando) para a gravação e mantém a correção", () => {
  const f = fs.readFileSync(path.join(RAIZ, "ferias.html"), "utf8");
  const i = f.indexOf("txt.addEventListener('input', () => {");
  assert.ok(i > 0, "ouve a digitação no campo do pedido");
  const trecho = f.slice(i, i + 400);
  assert.ok(/if\(!reconhece\) return;/.test(trecho), "só age se estiver gravando");
  assert.ok(/r\.onresult = null;[\s\S]*r\.abort\(\)/.test(trecho), "ignora a fala que ainda chegar, para não apagar a correção");
  assert.ok(trecho.includes("pararUI()"), "volta o botão para Gravar áudio");
});

test("solicitações: 'Em pauta' deixa o pedido pendente para a reunião e depois ainda pode ser aceito ou recusado", async () => {
  ferias.limparMarcas();
  const t = comFuncionario({ app_users: [{ user_key: "jussilenealmeida", perms: { guias: { editferias: true } }, ativo: true }] });
  t.usuarios.push({ id: "u-jus", nome: "Jussilene Almeida", papel: "consulta", ativo: true, dono: false, financeiro: false, permissoes: {}, jarvis_user: "jussilenealmeida" });
  const a = ambiente(t);

  await pede("adrianomacedo", { method: "POST", query: { t: "solicitacao-criar" }, body: { descricao: "Férias para o Alan da RE 30 em 06/2027" } });
  const lista = await pede("jussilenealmeida", { query: { t: "solicitacoes-listar" } });
  const id = lista.body.linhas[0].id;

  const negado = await pede("adrianomacedo", { method: "POST", query: { t: "solicitacao-responder" }, body: { id, status: "em_pauta" } });
  assert.strictEqual(negado.statusCode, 403, "quem manda não coloca o próprio pedido em pauta");

  const pauta = await pede("jussilenealmeida", { method: "POST", query: { t: "solicitacao-responder" }, body: { id, status: "em_pauta" } });
  assert.strictEqual(pauta.statusCode, 200);
  let linha = a.tabelas.solicitacoes_ferias.find(l => l.id === id);
  assert.strictEqual(linha.status, "em_pauta");
  assert.strictEqual(linha.respondido_nome, "Jussilene Almeida", "guarda quem colocou em pauta");

  const visto = await pede("adrianomacedo", { query: { t: "solicitacoes-listar" } });
  assert.strictEqual(visto.body.linhas[0].status, "em_pauta", "o supervisor enxerga o pedido em pauta");

  // em pauta de novo não muda nada (só sai de pendente), mas Aceitar/Recusar valem para o que está em pauta
  await pede("jussilenealmeida", { method: "POST", query: { t: "solicitacao-responder" }, body: { id, status: "em_pauta" } });
  assert.strictEqual(a.tabelas.solicitacoes_ferias.find(l => l.id === id).status, "em_pauta");
  const aceita = await pede("jussilenealmeida", { method: "POST", query: { t: "solicitacao-responder" }, body: { id, status: "atendida" } });
  assert.strictEqual(aceita.statusCode, 200);
  linha = a.tabelas.solicitacoes_ferias.find(l => l.id === id);
  assert.strictEqual(linha.status, "atendida", "a reunião decidiu: aceita");

  // e a tela tem o botão, o rótulo para o supervisor e não pisca o selo por pedido já em pauta
  const f = fs.readFileSync(path.join(RAIZ, "ferias.html"), "utf8");
  assert.ok(f.includes("pauta.textContent = 'Em pauta'"), "botão Em pauta para quem recebe");
  assert.ok(f.includes("em_pauta: 'Em pauta na reunião'"), "o supervisor vê Em pauta na reunião");
  assert.ok(f.includes("atualizarContadorSolicitacoes(pendentes.length)"), "o selo conta só os pendentes novos");
  const sql = fs.readFileSync(path.join(RAIZ, "docs", "ferias-banco-10-solicitacao-em-pauta.sql"), "utf8");
  assert.ok(sql.includes("'em_pauta'::text"), "o banco aceita o novo status");
});

test("solicitações: erro ao marcar aparece dentro do modal e, sem o SQL 10, o servidor diz o que falta", () => {
  const f = fs.readFileSync(path.join(RAIZ, "ferias.html"), "utf8");
  assert.ok(f.includes('id="solicm-revisar-msg"'), "linha de aviso dentro do modal de quem revisa");
  assert.ok(f.includes("msg.textContent = txt; msg.className = 'solic-msg erro'"), "o erro vai para essa linha (o aviso geral fica atrás do modal)");
  const api = fs.readFileSync(path.join(RAIZ, "api", "_ferias.js"), "utf8");
  assert.ok(api.includes("ferias-banco-10-solicitacao-em-pauta.sql"), "mensagem diz qual SQL rodar");
});

test("Demitido: a linha congelada mostra o Sar2G marcado (só leitura) e o banco guarda o quadradinho na foto", () => {
  const f = fs.readFileSync(path.join(RAIZ, "ferias.html"), "utf8");
  assert.ok(f.includes("function flegueSar2gFoto(r)"), "quadradinho só de leitura para a foto");
  assert.ok(/else if\(r\.congelado && r\.data_saida && podeSar2g\(\)\)/.test(f), "aparece na linha congelada");
  assert.ok(f.includes("bx on sem travado"), "sem clique (classe sem = pointer-events none)");
  const sql = fs.readFileSync(path.join(RAIZ, "docs", "ferias-banco-11-demitido-mostra-sar2g.sql"), "utf8");
  assert.ok(sql.includes("add column if not exists sar2g_1 boolean"), "colunas novas na foto");
  assert.ok(sql.includes("coalesce(p.sar2g_1,false), coalesce(p.sar2g_2,false)"), "demitir() grava o Sar2G na foto");
  assert.ok(sql.includes("COALESCE(sar2g_1, false) AS sar2g_1"), "vw_historica expõe o Sar2G");
  assert.ok(sql.indexOf("motivo AS motivo_congelado,") < sql.indexOf("AS sar2g_1"), "colunas novas no fim da view (CREATE OR REPLACE)");
});
