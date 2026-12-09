// api/_demissoes.js — demissões do SAR2G (/api/rh?modulo=demissoes). Passa pelo api/rh.js porque o plano
// Hobby da Vercel já está nas 12 funções; o rh.js já conferiu o token e o bloqueio antes de chegar aqui.
// A leitura do relatório mora em api/_demissoes_regras.js. A tabela é a rh_demissoes (docs/turnover-banco.sql).
//
// Desde 27/11/2026 o "Relatório de Demissão" do SAR2G é a fonte de TODOS os números de desligamento do
// painel: card Turnover e card Desligamentos da Visão Geral, RH › Desligamentos e Painel RH — Diretoria.
// Os lançamentos à mão (rh_desligamentos, CRUD genérico do rh.js) continuam, mas não entram nas contas.
//
// Quem vê o quê — a tela só esconde; quem barra é aqui:
//   GET  t=lista     todo mundo logado: as demissões com datas, cargo, supervisor e motivo, que o card
//                    Turnover da Visão Geral usa. O NOME só vai para quem tem RH, Painel RH ou é
//                    administrador (comNomes:true na resposta).
//   POST t=importar  o relatório lido no navegador ({linhas, arquivo}); sem "confirmar", só a prévia.
//                    Com "substituir", também tira do banco o que é das empresas e do período do arquivo
//                    e não veio nele (demissão cancelada ou corrigida no SAR2G). Só quem tem RH ou é
//                    administrador; fica registrado na fm_auditoria.
// Sem AUTH_SECRET, ou com AUTH_ENFORCE=0 (modo de emergência), não há como saber quem pede: a lista sai
// sem nomes e a importação é recusada.

"use strict";

const _auth = require("./_auth");
const ponto = require("./_ponto");
const R = require("./_demissoes_regras");
const ADMINS = require("./users").ADMINS;

const TABELA = "rh_demissoes";
const MAX_LINHAS = 20000;
// Usuários fixos com rh:true / rhDash:true no USERS do index.html (o servidor não tem essas marcas de
// quem não foi criado pela tela). test/demissoes.test.js confere que as listas batem com o index.html.
const RH_FIXOS = ["sandraalves"];   // a Joyce virou administradora (ADMINS), que já pode tudo aqui
const RHDASH_FIXOS = ["paulocampana", "ingridycampana"];

function erro(res, status, mensagem, codigo) { return res.status(status).json({ error: mensagem, codigo }); }

// Quem pede: só com a exigência de token ligada e token de sessão. A chave do Excel (escopo "xl"/"xlb")
// nunca vale aqui, nem no modo de emergência.
function quemPede(req) {
  const ga = _auth.requireAuth(req);
  return ga.ok && ga.enforced && ga.user && !ga.user.s && ga.user.u ? String(ga.user.u) : null;
}

// O que a pessoa pode: { importa, nomes }. Administrador fixo pode tudo. Fixo com RH importa e vê nomes;
// com Painel RH só vê nomes. Quem foi criado pela tela vale pelas marcas do app_users (perms.admin e
// perms.rh/perms.rhDash só contam para quem tem nome, isto é, foi criado pela tela; a guia liberada em
// Configurações › 👁️ Guias vale para todos). Bloqueado na Configuração não pode nada.
async function poderes(db, ator) {
  if (!ator) return { importa: false, nomes: false };
  if (ADMINS.indexOf(ator) >= 0) return { importa: true, nomes: true };
  const [u] = await db.obter(`app_users?select=user_key,nome,perms,ativo&user_key=eq.${encodeURIComponent(ator)}&limit=1`);
  if (u && u.ativo === false) return { importa: false, nomes: false };
  const p = (u && u.perms && typeof u.perms === "object") ? u.perms : {};
  const g = (p.guias && typeof p.guias === "object") ? p.guias : {};
  const criadoPelaTela = !!(u && u.nome);
  const admin = criadoPelaTela && p.admin === true;
  // a guia gravada em Configurações › 👁️ Guias vale por cima do perfil, como na tela: desligada, não pode
  const tem = k => Object.prototype.hasOwnProperty.call(g, k);
  const rhPerfil = admin || RH_FIXOS.indexOf(ator) >= 0 || (criadoPelaTela && p.rh === true);
  const rh = tem("rhdesl") ? g.rhdesl === true : rhPerfil;
  const dashPerfil = rhPerfil || RHDASH_FIXOS.indexOf(ator) >= 0 || (criadoPelaTela && p.rhDash === true);
  const rhDash = rh || (tem("rhdash") ? g.rhdash === true : dashPerfil);
  return { importa: rh, nomes: rhDash };
}

const COLUNAS_LISTA = "re,cod_empresa,dt_admissao,dt_demissao,cargo,empresa,vinculo,supervisor,motivo,causa,tipo_mov,experiencia,importado_em,importado_por";

async function lista({ res, db, ator }) {
  const pode = await poderes(db, ator);
  const rows = await db.listar(`${TABELA}?select=${COLUNAS_LISTA}${pode.nomes ? ",nome" : ""}&order=dt_demissao.asc,re.asc,cod_empresa.asc`);
  // a última importação: a linha gravada por último diz quando e por quem
  let ultima = null;
  rows.forEach(r => { if (r.importado_em && (!ultima || r.importado_em > ultima.importado_em)) ultima = r; });
  return res.status(200).json({
    ok: true, comNomes: pode.nomes, podeImportar: pode.importa,
    demissoes: rows.map(r => { const o = Object.assign({}, r); delete o.importado_em; delete o.importado_por; return o; }),
    status: {
      total: rows.length,
      de: rows.length ? rows[0].dt_demissao : null,
      ate: rows.length ? rows[rows.length - 1].dt_demissao : null,
      importadoEm: ultima ? ultima.importado_em : null,
      importadoPor: ultima ? ultima.importado_por : null
    }
  });
}

async function importar({ res, db, ator, body }) {
  const pode = await poderes(db, ator);
  if (!pode.importa) return erro(res, 403, "Só quem tem a guia RH › Desligamentos ou é administrador importa o relatório.", "NAO_AUTORIZADO");
  if (!Array.isArray(body.linhas)) return erro(res, 400, "Mande as linhas do relatório.", "SEM_LINHAS");
  if (body.linhas.length > MAX_LINHAS) return erro(res, 413, `O relatório tem mais de ${MAX_LINHAS} linhas. Puxe um período menor.`, "GRANDE_DEMAIS");
  const lido = R.lerRelatorio(body.linhas);
  if (lido.erro) return erro(res, 400, lido.erro, "RELATORIO");
  if (!lido.demissoes.length) return erro(res, 400, "O relatório não tem nenhuma demissão que dê para ler.", "VAZIO");
  const banco = await db.listar(`${TABELA}?select=${R.CAMPOS.join(",")}&order=dt_demissao.asc,re.asc,cod_empresa.asc`);
  const cmp = R.comparar(lido, banco);
  const previa = {
    lidas: lido.demissoes.length, de: lido.de, ate: lido.ate, porMes: R.porMes(lido.demissoes),
    novas: cmp.novas.length, atualizadas: cmp.atualizadas.length, iguais: cmp.iguais,
    ignoradas: lido.ignoradas.length, ignoradasEx: lido.ignoradas.slice(0, 20), vazias: lido.vazias,
    sumiram: cmp.sumiram.length, sumiramEx: cmp.sumiram.slice(0, 20).map(d => ({ nome: d.nome, dt_demissao: d.dt_demissao, re: d.re })),
    empresas: [...new Set(lido.demissoes.map(d => d.empresa || String(d.cod_empresa)))].sort()
  };
  if (!body.confirmar) return res.status(200).json({ ok: true, previa, gravadas: 0, removidas: 0 });
  const agora = new Date().toISOString();
  const gravar = cmp.novas.concat(cmp.atualizadas).map(d => R.paraGravar(d, { importado_em: agora, importado_por: ator }));
  if (gravar.length) await db.upsert(TABELA, gravar, R.CHAVE);
  const arquivo = String(body.arquivo || "").slice(0, 120) || null;
  let removidas = 0;
  if (body.substituir && cmp.sumiram.length) {
    // registra ANTES de apagar: se o tempo acabar no meio, fica dito o que se pediu
    await db.inserir("fm_auditoria", [{ ator, acao: "DEMISSOES_REMOVIDAS", entidade: TABELA, chave: "relatorio", antes: cmp.sumiram.map(d => ({ cod_empresa: d.cod_empresa, re: d.re, dt_admissao: d.dt_admissao, dt_demissao: d.dt_demissao })), depois: { arquivo } }]);
    // em lote: um DELETE por empresa + admissão, com os REs juntos
    const grupos = new Map();
    cmp.sumiram.forEach(d => { const k = (Number(d.cod_empresa) || 0) + "|" + d.dt_admissao; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(Number(d.re)); });
    for (const [k, res_] of grupos) {
      const [emp, adm] = k.split("|");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(adm)) continue;
      await db.remover(`${TABELA}?cod_empresa=eq.${Number(emp)}&dt_admissao=eq.${adm}&re=in.(${res_.filter(Number.isFinite).join(",")})`);
      removidas += res_.length;
    }
  }
  await db.inserir("fm_auditoria", [{
    ator, acao: "DEMISSOES_IMPORTADAS", entidade: TABELA, chave: "relatorio", antes: null,
    depois: { arquivo, de: lido.de, ate: lido.ate, lidas: previa.lidas, novas: previa.novas, atualizadas: previa.atualizadas, iguais: previa.iguais, ignoradas: previa.ignoradas, removidas }
  }]).catch(e => console.error("[demissoes] registro:", e && e.message)); // a importação vale mesmo se o registro falhar
  return res.status(200).json({ ok: true, previa, gravadas: gravar.length, removidas });
}

/* Guia DEMISSÕES da planilha diária (api/import.js): mesma leitura e mesma chave da importação manual,
   sem prévia e sem apagar nada. Quem manda a planilha já pode mandá-la (o import.js conferiu sessão ou
   token do robô); a planilha é o caminho de todo dia, não uma decisão de RH. */
async function gravarDaPlanilha(linhas, ator, arquivo) {
  const db = ponto.conectar();
  if (!db) return { ok: false, erro: "sem banco" };
  const lido = R.lerRelatorio(linhas);
  if (lido.erro || !lido.demissoes.length) return { ok: false, erro: lido.erro || "guia DEMISSÕES vazia" };
  try {
    const banco = await db.listar(`${TABELA}?select=${R.CAMPOS.join(",")}&order=dt_demissao.asc,re.asc,cod_empresa.asc`);
    const cmp = R.comparar(lido, banco);
    const gravar = cmp.novas.concat(cmp.atualizadas).map(d => R.paraGravar(d, { importado_em: new Date().toISOString(), importado_por: ator || "planilha" }));
    if (gravar.length) {
      await db.upsert(TABELA, gravar, R.CHAVE);
      await db.inserir("fm_auditoria", [{ ator: ator || null, acao: "DEMISSOES_IMPORTADAS", entidade: TABELA, chave: "planilha", antes: null,
        depois: { arquivo: arquivo ? String(arquivo).slice(0, 120) : null, de: lido.de, ate: lido.ate, lidas: lido.demissoes.length, novas: cmp.novas.length, atualizadas: cmp.atualizadas.length, iguais: cmp.iguais, ignoradas: lido.ignoradas.length, removidas: 0 } }])
        .catch(e => console.error("[demissoes] registro:", e && e.message));
    }
    return { ok: true, lidas: lido.demissoes.length, novas: cmp.novas.length, atualizadas: cmp.atualizadas.length };
  } catch (e) {
    console.error("[demissoes] guia da planilha: " + (e && e.message));
    return { ok: false, erro: String((e && e.message) || e).slice(0, 200) };
  }
}

const ROTAS = {
  "GET lista": lista,
  "POST importar": importar
};

module.exports = async function demissoes(req, res) {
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
    console.error("[demissoes] " + msg);
    // deploy antes de o SQL rodar: a tela explica em vez de mostrar "erro no banco"
    if (/rh_demissoes/.test(msg) && /\b(404|42P01|PGRST205)\b/.test(msg)) return erro(res, 503, "A tabela das demissões ainda não foi criada no banco (docs/turnover-banco.sql).", "SEM_TABELA");
    return erro(res, 500, "Falha ao falar com o banco.", "ERRO_BANCO");
  }
};

module.exports.gravarDaPlanilha = gravarDaPlanilha;
module.exports.RH_FIXOS = RH_FIXOS;
module.exports.RHDASH_FIXOS = RHDASH_FIXOS;
