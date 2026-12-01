// Demissões do SAR2G: leitura do relatório (api/_demissoes_regras.js) e API (api/_demissoes.js, via
// /api/rh?modulo=demissoes) contra um Supabase falso em memória. O que mais importa: o CPF nunca entra,
// reimportar não duplica, só RH/administrador importa, o nome só sai para quem tem RH ou Painel RH, e
// nada some do banco sem a pessoa pedir. Dados inventados.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

process.env.SUPABASE_URL = "http://supabase.falso";
process.env.SUPABASE_SERVICE_ROLE_KEY = "chave-falsa";
process.env.AUTH_SECRET = "segredo-de-teste";
delete process.env.AUTH_ENFORCE;

const _auth = require("../api/_auth");
const R = require("../api/_demissoes_regras");
const D = require("../api/_demissoes");
const rh = require("../api/rh");
const { supabaseFalso, chamar } = require("./_supabase_falso");

const serial = iso => Math.round((Date.parse(iso + "T00:00:00Z") - Date.UTC(1899, 11, 30)) / 86400000);
const CAB = ["RE", "NOMEFUNCIONARIO", "CARGO", "DESC_CARGO", "DTADMISSAO", "DTDEMISSAO", "DTPRIMEIROPERIODOEXPERIENCIA", "DTSEGUNDOPERIODOEXPERIENCIA",
  "EXPERIENCIA", "MOTIVODEMISSAO", "DESC_MOTIVODEMISSAO", "COD_EMPRESA", "EMPRESA", "COD_VINCULO", "VINCULO", "CODAREASUPERVISAO", "AREASUPERVISAO",
  "COD_GESTOR", "CAUSARESCISAO", "TPDESLIGA", "OBSDESLIGAMENTO", "CPF"];
const CPF = 12345678901;
const linha = (re, nome, adm, dem, o = {}) => [re, nome, 10009, o.cargo || "AUXILIAR DE SERVIÇOS GERAIS", serial(adm), serial(dem), null, null,
  o.exp || "NÃO", 10020, o.motivo || "PEDIDO DE DEMISSÃO", o.codEmp == null ? 778 : o.codEmp, o.empresa || "SERV CAMP FACILITES", 1, "OPERACIONAL", 13753,
  o.sup || "FRANK PIMENTEL", null, o.causa || "INIC.EMPREGADO S/ JUSTA CAUSA", "MOVIMENTAÇÃO", o.obs || null, CPF];
const temCpf = obj => JSON.stringify(obj).includes(String(CPF));

// ── regras ──────────────────────────────────────────────────────────────────

test("datas: serial do Excel (sem fuso), ISO e dd/mm/aaaa na ordem brasileira", () => {
  assert.equal(R.isoData(serial("2026-09-15")), "2026-09-15");
  assert.equal(R.isoData(serial("2015-11-17")), "2015-11-17");
  assert.equal(R.isoData("05/06/2026"), "2026-06-05"); // não 2026-05-06
  assert.equal(R.isoData("2026-06-02"), "2026-06-02");
  for (const v of [null, "", "abc", 12, "31/02/2026", NaN]) assert.equal(R.isoData(v), null, String(v));
});

test("relatório: acha o cabeçalho, deixa CPF e observação de fora, ignora linha ruim e um contrato por chave", () => {
  const r = R.lerRelatorio([
    ["Relatório de demissões"], [],
    CAB,
    linha(387, "PESSOA UM", "2025-06-13", "2026-09-15", { cargo: "ZELADOR", obs: "texto livre que não se guarda" }),
    linha(509, "PESSOA DOIS", "2026-02-13", "2026-06-09", { motivo: "DEMISSÃO SEM JUSTA CAUSA", causa: "INIC.EMPRESA S/ JUSTA CAUSA", sup: "EDNEY FERRAZ", exp: "SIM" }),
    linha(null, "SEM RE", "2026-01-01", "2026-07-01"),
    linha(77, "DATA TROCADA", "2026-08-01", "2026-07-01"),
    [null, null, null],
    linha(387, "PESSOA UM", "2025-06-13", "2026-09-16", { cargo: "ZELADOR" }), // o mesmo contrato de novo: vale a última
    linha(387, "OUTRA EMPRESA", "2024-01-10", "2026-09-16", { codEmp: 779, empresa: "SERV CAMP TERCEIRIZAÇÃO" }) // mesmo RE, outro contrato
  ]);
  assert.equal(r.erro, undefined);
  assert.equal(r.demissoes.length, 3);
  assert.equal(r.vazias, 1); // a linha em branco antes do cabeçalho não conta: só as de depois
  assert.deepEqual(r.ignoradas.map(x => [x.linha, x.motivo]), [[6, "sem RE"], [7, "demissão antes da admissão"]]);
  const a = r.demissoes.find(d => d.re === 387 && d.cod_empresa === 778);
  assert.equal(a.dt_demissao, "2026-09-16");
  const b = r.demissoes.find(d => d.re === 509);
  assert.deepEqual(Object.keys(b).sort(), R.CAMPOS.slice().sort());
  assert.deepEqual(b, {
    cod_empresa: 778, re: 509, dt_admissao: "2026-02-13", dt_demissao: "2026-06-09", nome: "PESSOA DOIS", cargo: "AUXILIAR DE SERVIÇOS GERAIS",
    empresa: "SERV CAMP FACILITES", vinculo: "OPERACIONAL", supervisor: "EDNEY FERRAZ", motivo: "DEMISSÃO SEM JUSTA CAUSA",
    causa: "INIC.EMPRESA S/ JUSTA CAUSA", tipo_mov: "MOVIMENTAÇÃO", experiencia: true
  });
  assert.ok(!temCpf(r), "o CPF não pode sair do relatório");
  assert.ok(!JSON.stringify(r).includes("texto livre"), "a observação também não");
  assert.equal(r.de, "2026-06-09");
  assert.equal(r.ate, "2026-09-16");
});

test("relatório errado: sem DTDEMISSAO ou sem coluna obrigatória, explica e não lê nada", () => {
  const a = R.lerRelatorio([["RE", "FUNCIONARIO", "DTADMISSAO"], [1, "X", serial("2026-01-01")]]);
  assert.match(a.erro, /DTDEMISSAO/);
  const b = R.lerRelatorio([["RE", "DTADMISSAO", "DTDEMISSAO"], [1, serial("2026-01-01"), serial("2026-02-01")]]);
  assert.match(b.erro, /NOMEFUNCIONARIO/);
  assert.equal(R.lerRelatorio(null).demissoes.length, 0);
});

test("comparar: novas, atualizadas, iguais e as que sumiram (só da mesma empresa e dentro do período do arquivo)", () => {
  const lido = R.lerRelatorio([CAB,
    linha(1, "UM", "2025-01-01", "2026-07-10"),
    linha(2, "DOIS", "2025-01-01", "2026-07-20", { cargo: "PORTEIRO (A)" }),
    linha(3, "TRES", "2025-01-01", "2026-08-05")]);
  const banco = [
    R.paraGravar(lido.demissoes[0]),                                                   // igual
    Object.assign(R.paraGravar(lido.demissoes[1]), { cargo: "ZELADOR" }),               // mudou o cargo
    { cod_empresa: 778, re: 9, dt_admissao: "2024-01-01", dt_demissao: "2026-07-15", nome: "CANCELADA" },   // sumiu: mesma empresa, no período
    { cod_empresa: 778, re: 8, dt_admissao: "2024-01-01", dt_demissao: "2026-06-30", nome: "ANTES" },       // fora do período: fica
    { cod_empresa: 779, re: 7, dt_admissao: "2024-01-01", dt_demissao: "2026-07-15", nome: "OUTRA EMPRESA" } // outra empresa: fica
  ];
  const c = R.comparar(lido, banco);
  assert.deepEqual(c.novas.map(d => d.re), [3]);
  assert.deepEqual(c.atualizadas.map(d => d.re), [2]);
  assert.equal(c.iguais, 1);
  assert.deepEqual(c.sumiram.map(d => d.nome), ["CANCELADA"]);
});

// ── API ─────────────────────────────────────────────────────────────────────

const usuarios = () => [
  { user_key: "joaoygor", ativo: true },
  { user_key: "sandraalves", ativo: true },
  { user_key: "paulocampana", ativo: true },
  { user_key: "carlos", ativo: true, perms: {} },
  { user_key: "liberadarh", ativo: true, perms: { guias: { rhdesl: true } } },
  { user_key: "novaadmin", nome: "Nova Admin", ativo: true, perms: { admin: true } },
  { user_key: "fixocomadmin", ativo: true, perms: { admin: true } }, // perms.admin só vale para quem foi criado pela tela
  { user_key: "bloqueada", ativo: false, perms: { guias: { rhdesl: true } } }
];
const base = () => ({ app_users: usuarios(), rh_demissoes: [], fm_auditoria: [] });
const pedir = o => chamar(rh, Object.assign({}, o, { query: Object.assign({ modulo: "demissoes" }, o.query || {}) }));
const LINHAS = [CAB,
  linha(10, "PESSOA A", "2025-03-01", "2026-06-05"),
  linha(11, "PESSOA B", "2026-05-02", "2026-06-20", { exp: "SIM", causa: "FIM ANTECIPADO C.T.- EMPRESA", motivo: "TERMINO ANTECIPADO DE CONTRATO" }),
  linha(12, "PESSOA C", "2024-02-01", "2026-07-03", { causa: "ABANDONO DE EMPREGO", motivo: "DEMISSÃO COM JUSTA CAUSA", sup: "CARLOS NOGUEIRA" }),
  [null, null], linha(null, "SEM RE", "2026-01-01", "2026-07-01")];

test("o rh.js desvia ?modulo=demissoes e sem token não passa", async () => {
  supabaseFalso(base());
  const r = await pedir({ query: { t: "lista" } });
  assert.equal(r.statusCode, 401);
  const x = await pedir({ query: { t: "nada" }, usuario: "joaoygor" });
  assert.equal(x.statusCode, 404);
  assert.equal(x.body.codigo, "ROTA_DESCONHECIDA");
});

test("importar: a prévia não grava; confirmar grava sem CPF; importar de novo não duplica", async () => {
  const tabelas = base();
  supabaseFalso(tabelas);
  const p = await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { linhas: LINHAS, arquivo: "Desligamentos.xlsx" } });
  assert.equal(p.statusCode, 200);
  assert.equal(p.body.previa.lidas, 3);
  assert.equal(p.body.previa.novas, 3);
  assert.equal(p.body.previa.ignoradas, 1);
  assert.equal(p.body.previa.vazias, 1);
  assert.deepEqual(p.body.previa.porMes, { "2026-06": 2, "2026-07": 1 });
  assert.equal(p.body.previa.de, "2026-06-05");
  assert.equal(p.body.previa.ate, "2026-07-03");
  assert.equal(tabelas.rh_demissoes.length, 0, "prévia não grava");
  assert.equal(tabelas.fm_auditoria.length, 0);

  const c = await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { linhas: LINHAS, arquivo: "Desligamentos.xlsx", confirmar: true } });
  assert.equal(c.statusCode, 200);
  assert.equal(c.body.gravadas, 3);
  assert.equal(tabelas.rh_demissoes.length, 3);
  assert.ok(!temCpf(tabelas), "o CPF não entra no banco");
  assert.equal(tabelas.rh_demissoes[0].importado_por, "joaoygor");
  const aud = tabelas.fm_auditoria.find(a => a.acao === "DEMISSOES_IMPORTADAS");
  assert.equal(aud.ator, "joaoygor");
  assert.equal(aud.depois.novas, 3);
  assert.equal(aud.depois.arquivo, "Desligamentos.xlsx");

  const de_novo = await pedir({ method: "POST", query: { t: "importar" }, usuario: "sandraalves", body: { linhas: LINHAS, confirmar: true } });
  assert.equal(de_novo.statusCode, 200);
  assert.equal(de_novo.body.previa.iguais, 3);
  assert.equal(de_novo.body.gravadas, 0);
  assert.equal(tabelas.rh_demissoes.length, 3, "não duplica");
});

test("data de demissão corrigida no SAR2G atualiza o mesmo contrato; a que sumiu só sai com substituir", async () => {
  const tabelas = base();
  supabaseFalso(tabelas);
  await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { linhas: LINHAS, confirmar: true } });
  const corrigido = [CAB, linha(10, "PESSOA A", "2025-03-01", "2026-06-06"), linha(12, "PESSOA C", "2024-02-01", "2026-07-03", { causa: "ABANDONO DE EMPREGO", motivo: "DEMISSÃO COM JUSTA CAUSA", sup: "CARLOS NOGUEIRA" })];
  const p = await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { linhas: corrigido, confirmar: true } });
  assert.equal(p.body.previa.atualizadas, 1);
  assert.equal(p.body.previa.sumiram, 1);
  assert.equal(p.body.previa.sumiramEx[0].nome, "PESSOA B");
  assert.equal(p.body.removidas, 0, "sem substituir, nada sai");
  assert.equal(tabelas.rh_demissoes.length, 3);
  assert.equal(tabelas.rh_demissoes.find(d => d.re === 10).dt_demissao, "2026-06-06");
  const s = await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { linhas: corrigido, confirmar: true, substituir: true } });
  assert.equal(s.body.removidas, 1);
  assert.deepEqual(tabelas.rh_demissoes.map(d => d.re).sort(), [10, 12]);
});

test("só RH ou administrador importa; supervisor, bloqueado, admin fixo pela tela e anônimo recebem 403 sem gravar", async t => {
  const tabelas = base();
  supabaseFalso(tabelas);
  for (const quem of ["carlos", "paulocampana", "fixocomadmin", "bloqueada", null]) {
    await t.test(String(quem), async () => {
      const r = await pedir({ method: "POST", query: { t: "importar" }, usuario: quem || undefined, body: { linhas: LINHAS, confirmar: true } });
      assert.equal(r.statusCode, quem === null ? 401 : (quem === "bloqueada" ? 401 : 403));
    });
  }
  assert.equal(tabelas.rh_demissoes.length, 0);
  for (const quem of ["sandraalves", "liberadarh", "novaadmin"]) {
    const r = await pedir({ method: "POST", query: { t: "importar" }, usuario: quem, body: { linhas: LINHAS } });
    assert.equal(r.statusCode, 200, quem);
  }
});

test("guia desligada em Configurações tira o poder, mesmo de quem tem RH no perfil", async () => {
  const tabelas = base();
  tabelas.app_users.push({ user_key: "sandraalves", ativo: true, perms: { guias: { rhdesl: false, rhdash: false } } });
  tabelas.app_users = tabelas.app_users.filter((u, i, a) => u.user_key !== "sandraalves" || i === a.length - 1);
  supabaseFalso(tabelas);
  const r = await pedir({ method: "POST", query: { t: "importar" }, usuario: "sandraalves", body: { linhas: LINHAS } });
  assert.equal(r.statusCode, 403);
  const l = await pedir({ query: { t: "lista" }, usuario: "sandraalves" });
  assert.equal(l.body.comNomes, false);
});

test("substituir registra antes de apagar e apaga em lote só o que sumiu", async () => {
  const tabelas = base();
  supabaseFalso(tabelas);
  await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { linhas: LINHAS, confirmar: true } });
  const so1 = [CAB, linha(10, "PESSOA A", "2025-03-01", "2026-06-05"), linha(12, "PESSOA C", "2024-02-01", "2026-07-03", { causa: "ABANDONO DE EMPREGO", motivo: "DEMISSÃO COM JUSTA CAUSA", sup: "CARLOS NOGUEIRA" })];
  const r = await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { linhas: so1, confirmar: true, substituir: true } });
  assert.equal(r.body.removidas, 1);
  const reg = tabelas.fm_auditoria.find(a => a.acao === "DEMISSOES_REMOVIDAS");
  assert.deepEqual(reg.antes.map(d => d.re), [11]);
  assert.deepEqual(tabelas.rh_demissoes.map(d => d.re).sort(), [10, 12]);
});

test("lista: todo logado vê as datas e o motivo; o nome só para RH, Painel RH e administrador", async () => {
  const tabelas = base();
  supabaseFalso(tabelas);
  await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { linhas: LINHAS, confirmar: true } });
  for (const [quem, nomes] of [["joaoygor", true], ["sandraalves", true], ["paulocampana", true], ["carlos", false], ["novaadmin", true]]) {
    const r = await pedir({ query: { t: "lista" }, usuario: quem });
    assert.equal(r.statusCode, 200, quem);
    assert.equal(r.body.comNomes, nomes, quem);
    assert.equal(r.body.demissoes.length, 3);
    assert.equal(r.body.demissoes.some(d => "nome" in d), nomes, quem);
    assert.equal(JSON.stringify(r.body).includes("PESSOA A"), nomes, quem);
    assert.ok(!temCpf(r.body));
    assert.deepEqual(r.body.demissoes.map(d => d.dt_demissao), ["2026-06-05", "2026-06-20", "2026-07-03"]);
    assert.equal(r.body.status.de, "2026-06-05");
    assert.equal(r.body.status.ate, "2026-07-03");
    assert.equal(r.body.status.importadoPor, "joaoygor");
  }
  const carlos = await pedir({ query: { t: "lista" }, usuario: "carlos" });
  assert.equal(carlos.body.podeImportar, false);
  const d = carlos.body.demissoes.find(x => x.re === 12);
  assert.equal(d.causa, "ABANDONO DE EMPREGO");
  assert.equal(d.supervisor, "CARLOS NOGUEIRA");
});

test("sem AUTH_SECRET (modo de emergência) a lista sai sem nomes e a importação é recusada", async () => {
  const tabelas = base();
  supabaseFalso(tabelas);
  await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { linhas: LINHAS, confirmar: true } });
  const antes = process.env.AUTH_SECRET;
  delete process.env.AUTH_SECRET;
  try {
    const l = await pedir({ query: { t: "lista" } });
    assert.equal(l.statusCode, 200);
    assert.equal(l.body.comNomes, false);
    assert.ok(!JSON.stringify(l.body).includes("PESSOA"));
    const i = await pedir({ method: "POST", query: { t: "importar" }, body: { linhas: LINHAS, confirmar: true } });
    assert.equal(i.statusCode, 403);
  } finally { process.env.AUTH_SECRET = antes; }
});

test("relatório ruim, vazio ou grande demais: explica e não grava", async () => {
  const tabelas = base();
  supabaseFalso(tabelas);
  const ruim = await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { linhas: [["a", "b"]], confirmar: true } });
  assert.equal(ruim.statusCode, 400);
  assert.match(ruim.body.error, /DTDEMISSAO/);
  const vazio = await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { linhas: [CAB, [null]], confirmar: true } });
  assert.equal(vazio.statusCode, 400);
  const grande = await pedir({ method: "POST", query: { t: "importar" }, usuario: "joaoygor", body: { linhas: new Array(20001).fill([1]) } });
  assert.equal(grande.statusCode, 413);
  assert.equal(tabelas.rh_demissoes.length, 0);
});

test("antes do SQL rodar: 503 SEM_TABELA, para a tela explicar", async () => {
  supabaseFalso(base());
  // o Supabase de verdade devolve 404 PGRST205 citando a tabela que não existe
  global.fetch = (orig => async (url, init) => (String(url).includes("/rh_demissoes")
    ? { ok: false, status: 404, json: async () => ({}), text: async () => '{"code":"PGRST205","message":"Could not find the table \'public.rh_demissoes\' in the schema cache"}' }
    : orig(url, init)))(global.fetch);
  const r = await pedir({ query: { t: "lista" }, usuario: "joaoygor" });
  assert.equal(r.statusCode, 503);
  assert.equal(r.body.codigo, "SEM_TABELA");
});

test("as marcas de RH e Painel RH dos usuários fixos batem com o USERS do index.html", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8").replace(/\r\n/g, "\n");
  const m = html.match(/const USERS=(\{[\s\S]*?\n\});\n/);
  assert.ok(m, "USERS sumiu do index.html");
  const USERS = Function("return " + m[1])();
  const com = flag => Object.keys(USERS).filter(k => USERS[k][flag] && !USERS[k].admin).sort();
  assert.deepEqual(D.RH_FIXOS.slice().sort(), com("rh"));
  assert.deepEqual(D.RHDASH_FIXOS.slice().sort(), com("rhDash"));
});

test("SQL colado no Editor: tabela com a chave do upsert, RLS ligada, nada para anon/authenticated, sem CPF", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "docs", "turnover-banco.sql"), "utf8").replace(/\r\n/g, "\n");
  assert.match(sql, /create table if not exists public\.rh_demissoes/);
  assert.match(sql, new RegExp("unique \\(" + R.CHAVE.split(",").join(", ") + "\\)"), "a unique tem de ser a chave do on_conflict");
  assert.match(sql, /alter table public\.rh_demissoes enable row level security/);
  assert.match(sql, /revoke all on public\.rh_demissoes from anon, authenticated/);
  assert.doesNotMatch(sql, /to authenticated|to anon/);
  assert.doesNotMatch(sql, /^\s*(cpf|observacao)\s/im, "nem CPF nem observação viram coluna");
  for (const c of R.CAMPOS) assert.match(sql, new RegExp("\\n  " + c + "\\s"), "coluna " + c);
  assert.match(sql, /begin;[\s\S]*commit;/);
});

test("api/ continua com no máximo 12 funções (plano Hobby da Vercel)", () => {
  const funcs = fs.readdirSync(path.join(__dirname, "..", "api")).filter(f => f.endsWith(".js") && !f.startsWith("_"));
  assert.ok(funcs.length <= 12, funcs.join(", "));
});

test("planilha com a guia DEMISSÕES: o envio grava em rh_demissoes, fora do snapshot, e reenviar não duplica", async () => {
  const tabelas = base();
  tabelas.dashboard_snapshots = [];
  supabaseFalso(tabelas);
  const imp = require("../api/import");
  // como o leitor da planilha entrega a guia: só as colunas lidas, datas já em AAAA-MM-DD
  const guia = [["RE", "NOMEFUNCIONARIO", "DESC_CARGO", "DTADMISSAO", "DTDEMISSAO", "EXPERIENCIA", "COD_EMPRESA", "EMPRESA", "AREASUPERVISAO", "CAUSARESCISAO"],
    [10, "PESSOA A", "ZELADOR", "2025-03-01", "2026-06-05", "NÃO", 778, "SERV CAMP FACILITES", "FRANK PIMENTEL", "INIC.EMPREGADO S/ JUSTA CAUSA"],
    [11, "PESSOA B", "PORTEIRO (A)", "2026-05-02", "2026-06-20", "SIM", 778, "SERV CAMP FACILITES", "EDNEY FERRAZ", "FIM ANTECIPADO C.T.- EMPRESA"]];
  const data = { ativos: [{ RE: 1, NOME: "X", ADMISSAO: "2025-01-01" }], demissoes: guia };
  const enviar = () => chamar(imp, { method: "POST", query: { etapas: "cliente" }, usuario: "joaoygor", headers: { "content-type": "application/json" }, body: { data, source_filename: "Base dados.xlsx" } });
  const r = await enviar();
  assert.equal(r.statusCode, 200);
  assert.equal(tabelas.rh_demissoes.length, 2);
  assert.equal(tabelas.rh_demissoes[0].importado_por, "joaoygor");
  assert.ok(!("demissoes" in tabelas.dashboard_snapshots[0].data), "a guia não vai para o snapshot");
  assert.ok(tabelas.fm_auditoria.some(a => a.acao === "DEMISSOES_IMPORTADAS" && a.chave === "planilha"));
  await enviar();
  assert.equal(tabelas.rh_demissoes.length, 2, "reenviar não duplica");
  // planilha sem a guia não mexe em nada
  data.demissoes = [];
  await enviar();
  assert.equal(tabelas.rh_demissoes.length, 2);
});
