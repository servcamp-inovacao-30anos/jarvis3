// api/_ronda.js — guia Ronda (/api/rh?modulo=ronda). Passa pelo api/rh.js porque o plano Hobby da Vercel já está
// nas 12 funções; o rh.js já conferiu o token e o bloqueio antes de chegar aqui.
//
// Dois relatórios do sistema de rondas, lidos no navegador com as mesmas regras de assets/ronda/ronda-regras.js
// e conferidos de novo aqui. Cada importação SUBSTITUI o relatório do mesmo tipo (o arquivo traz o período todo).
// Tabela ronda_relatorios (docs/ronda-banco.sql): uma linha por tipo ("cadastradas" e "analiticas").
//
//   GET  t=dados     quem tem a guia Ronda: os dois relatórios e quem/quando importou.
//   POST t=importar  {tipo, dados, arquivo}: administrador, ou quem foi liberado em Configurações › 👁️ Guias
//                    › ✏️ Pode editar › Ronda (guia editronda). Fica registrado na fm_auditoria.
// A guia Ronda desligada para a pessoa na Configuração (guias.ronda = false) fecha as duas rotas.

"use strict";

const _auth = require("./_auth");
const ponto = require("./_ponto");
const R = require("../assets/ronda/ronda-regras.js");
const ADMINS = require("./users").ADMINS;

const TABELA = "ronda_relatorios";
const TIPOS = ["cadastradas", "analiticas"];
const MAX_ITENS = 40000;

function erro(res, status, mensagem, codigo) { return res.status(status).json({ error: mensagem, codigo }); }

function quemPede(req) {
  const ga = _auth.requireAuth(req);
  return ga.ok && ga.enforced && ga.user && !ga.user.s && ga.user.u ? String(ga.user.u) : null;
}

// { ve, importa }. Administrador fixo pode tudo; criado pela tela vale pelas marcas do app_users.
async function poderes(db, ator) {
  if (!ator) return { ve: false, importa: false };
  const fixo = ADMINS.indexOf(ator) >= 0;
  const [u] = await db.obter(`app_users?select=user_key,nome,perms,ativo&user_key=eq.${encodeURIComponent(ator)}&limit=1`);
  if (u && u.ativo === false) return { ve: false, importa: false };
  const p = (u && u.perms && typeof u.perms === "object") ? u.perms : {};
  const g = (p.guias && typeof p.guias === "object") ? p.guias : {};
  const tem = k => Object.prototype.hasOwnProperty.call(g, k);
  const admin = fixo || (!!(u && u.nome) && p.admin === true);
  const ve = tem("ronda") ? g.ronda === true : true; // a guia não tem data-perm: todo mundo vê por padrão
  const importa = ve && (tem("editronda") ? g.editronda === true : admin);
  return { ve, importa };
}

async function dados({ res, db, ator }) {
  const pode = await poderes(db, ator);
  if (!pode.ve) return erro(res, 403, "A guia Ronda não está liberada para você.", "NAO_AUTORIZADO");
  const rows = await db.obter(`${TABELA}?select=tipo,dados,linhas,de,ate,arquivo,importado_em,importado_por`);
  const porTipo = {};
  rows.forEach(r => { if (TIPOS.indexOf(r.tipo) >= 0) porTipo[r.tipo] = r; });
  return res.status(200).json({ ok: true, podeImportar: pode.importa, cadastradas: porTipo.cadastradas || null, analiticas: porTipo.analiticas || null });
}

async function importar({ res, db, ator, body }) {
  const pode = await poderes(db, ator);
  if (!pode.importa) return erro(res, 403, "Só administrador ou quem foi liberado em Configurações (Pode editar › Ronda) importa os relatórios.", "NAO_AUTORIZADO");
  const tipo = String(body.tipo || "");
  if (TIPOS.indexOf(tipo) < 0) return erro(res, 400, "Tipo de relatório desconhecido.", "TIPO");
  if (!Array.isArray(body.dados)) return erro(res, 400, "Mande os dados do relatório.", "SEM_DADOS");
  if (body.dados.length > MAX_ITENS) return erro(res, 413, "O relatório é grande demais. Puxe um período menor.", "GRANDE_DEMAIS");
  const v = R.validar(tipo, body.dados);
  if (v.erro) return erro(res, 400, v.erro, "RELATORIO");
  let de = null, ate = null;
  if (tipo === "analiticas") v.dados.forEach(r => { const d = r.prog.slice(0, 10); if (!de || d < de) de = d; if (!ate || d > ate) ate = d; });
  const arquivo = String(body.arquivo || "").slice(0, 120) || null;
  const agora = new Date().toISOString();
  await db.upsert(TABELA, [{ tipo, dados: v.dados, linhas: v.dados.length, de, ate, arquivo, importado_em: agora, importado_por: ator }], "tipo");
  await db.inserir("fm_auditoria", [{ ator, acao: "RONDA_IMPORTADA", entidade: TABELA, chave: tipo, antes: null, depois: { arquivo, linhas: v.dados.length, de, ate } }])
    .catch(e => console.error("[ronda] registro:", e && e.message)); // a importação vale mesmo se o registro falhar
  return res.status(200).json({ ok: true, tipo, linhas: v.dados.length, de, ate, importadoEm: agora, importadoPor: ator });
}

const ROTAS = { "GET dados": dados, "POST importar": importar };

module.exports = async function ronda(req, res) {
  const t = String((req.query && req.query.t) || "");
  const rota = ROTAS[`${req.method} ${t}`];
  if (!rota) return erro(res, 404, `Rota desconhecida: ${req.method} ${t || "(sem t)"}`, "ROTA_DESCONHECIDA");
  const db = ponto.conectar();
  if (!db) return erro(res, 500, "SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configuradas.", "CONFIG_AUSENTE");
  res.setHeader("Cache-Control", "no-store");
  try {
    return await rota({ req, res, db, ator: quemPede(req), body: req.body || {} });
  } catch (e) {
    const msg = String((e && e.message) || e);
    console.error("[ronda] " + msg);
    if (/ronda_relatorios/.test(msg) && /\b(404|42P01|PGRST205)\b/.test(msg)) return erro(res, 503, "A tabela das rondas ainda não foi criada no banco (docs/ronda-banco.sql).", "SEM_TABELA");
    return erro(res, 500, "Falha ao falar com o banco.", "ERRO_BANCO");
  }
};
module.exports.poderes = poderes;
