// Batimento de 15 s do /api/hq: os cards da Visão Geral (vg_extras, saude_clientes, ligações, auditoria)
// ficam guardados em vez de ir ao banco a cada batimento de cada aba. Até 18/12/2026 eram 63% do tempo do Supabase.
const test = require("node:test");
const assert = require("node:assert/strict");
const _auth = require("../api/_auth");
const handler = require("../api/hq");

const SEGREDO = "segredo-de-teste-hq-cache";
const fetchReal = global.fetch, agoraReal = Date.now;
let pedidos = [], planilha = "2026-12-18T10:00:00Z", falhaExtras = false, agora = 1e12;

async function bater() {
  const req = { method: "GET", query: { me: "joaoygor" }, body: null, headers: { authorization: "Bearer " + _auth.sign("joaoygor", SEGREDO, 1) } };
  let status = 200, dados;
  const res = { status(s) { status = s; return this; }, json(d) { dados = d; return this; }, setHeader() {} };
  await handler(req, res);
  return { status, dados };
}
const conta = trecho => pedidos.filter(u => u.includes(trecho)).length;

test.beforeEach(() => {
  process.env.SUPABASE_URL = "https://falso.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "chave-falsa";
  process.env.AUTH_SECRET = SEGREDO;
  delete process.env.AUTH_ENFORCE;
  _auth.esquecerBloqueio();
  handler._limparCacheVg();
  pedidos = []; planilha = "2026-12-18T10:00:00Z"; falhaExtras = false; agora = 1e12;
  Date.now = () => agora;
  global.fetch = async url => {
    const u = String(url); pedidos.push(u);
    let corpo = [], ok = true;
    if (u.includes("/rest/v1/app_users")) corpo = [{ user_key: "joaoygor", presence_page: "visao", presence_at: null, ativo: true }];
    else if (u.includes("dashboard_snapshots")) corpo = [{ created_at: planilha }];
    else if (u.includes("/rpc/vg_extras")) { if (falhaExtras) ok = false; corpo = { rh: 3 }; }
    else if (u.includes("/rpc/saude_clientes")) corpo = [{ cliente: "A", saude: 80 }];
    else if (u.includes("rh_vagas")) corpo = [{ id: 1 }, { id: 2 }];
    else if (u.includes("hist_efetivo")) corpo = [{ dia: "2026-12-18", ativos: 540 }, { dia: "2026-12-17", ativos: 539 }];
    return { ok, status: ok ? 200 : 500, json: async () => corpo, text: async () => JSON.stringify(corpo) };
  };
});
test.after(() => { global.fetch = fetchReal; Date.now = agoraReal; });

test("batimentos seguidos não refazem as consultas pesadas, mas presença e chat vêm sempre", async () => {
  const a = await bater(), b = await bater();
  assert.equal(a.status, 200);
  assert.deepEqual(b.dados.extras, { rh: 3 });
  assert.equal(b.dados.vagasAbertas, 2);
  assert.deepEqual(b.dados.saudeClientes, [{ cliente: "A", saude: 80 }]);
  assert.deepEqual(b.dados.histEfetivo.map(h => h.dia), ["2026-12-17", "2026-12-18"], "série do mais antigo para o mais novo, também no cache");
  assert.equal(conta("/rpc/vg_extras"), 1);
  assert.equal(conta("/rpc/saude_clientes"), 1);
  assert.equal(conta("lig_contatos"), 1);
  assert.equal(conta("acao=eq.LIG_RESULTADO"), 1);
  assert.equal(conta("/rest/v1/app_users?select=user_key,presence_page,presence_at"), 2);
  assert.equal(conta("hq_mensagens"), 2);
});

test("ligações, vagas e RH/Comercial voltam ao banco depois de 2 minutos; a Saúde só depois de 30", async () => {
  await bater();
  agora += 2 * 60000 + 1;
  await bater();
  assert.equal(conta("/rpc/vg_extras"), 2);
  assert.equal(conta("/rpc/saude_clientes"), 1);
  agora += 30 * 60000;
  await bater();
  assert.equal(conta("/rpc/saude_clientes"), 2);
});

test("planilha nova refaz tudo na hora", async () => {
  await bater();
  planilha = "2026-12-18T15:00:00Z";
  await bater();
  assert.equal(conta("/rpc/vg_extras"), 2);
  assert.equal(conta("/rpc/saude_clientes"), 2);
});

test("falha no banco não fica guardada", async () => {
  falhaExtras = true;
  const a = await bater();
  assert.equal(a.dados.extras, null);
  falhaExtras = false;
  const b = await bater();
  assert.deepEqual(b.dados.extras, { rh: 3 });
  assert.equal(conta("/rpc/vg_extras"), 2);
});

test("abas batendo ao mesmo tempo esperam a mesma busca", async () => {
  await Promise.all([bater(), bater(), bater()]);
  assert.equal(conta("/rpc/vg_extras"), 1);
  assert.equal(conta("/rpc/saude_clientes"), 1);
});
