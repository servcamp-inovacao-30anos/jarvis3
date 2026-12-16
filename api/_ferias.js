// api/_ferias.js — Programação de Férias (Gestão), /api/rh?modulo=ferias. Passa pelo api/rh.js porque o
// plano Hobby da Vercel já está nas 12 funções; o rh.js já conferiu o token e o bloqueio antes de chegar aqui.
//
// A plataforma (ferias.html) é a mesma que rodava no Supabase próprio dela, com o cliente supabase-js
// apontado para cá. As regras continuam no banco (docs/ferias-banco.sql): esta rota só
//   1. descobre quem é o login do Jarvis na tabela usuarios da plataforma (coluna jarvis_user;
//      quem entra pela primeira vez ganha uma linha de Consulta — todos veem, só edita quem a dona liberar);
//   2. repassa o pedido ao PostgREST com a SUPABASE_SERVICE_ROLE_KEY de sempre e o id dessa pessoa no
//      cabeçalho x-fe-uid: a função fe_pre_request do banco troca para o papel fe_app com esse id, e é assim
//      que as políticas, travas e o histórico do banco sabem quem é (o mesmo que o login do Supabase fazia);
//   3. faz o que a função de borda "usuarios" fazia (tela Usuários), com as mesmas regras.
//   POST t=aso-importar  importa o relatório do ASO (Excel): simular (padrão) mostra o que muda; simular:false grava
//   POST t=aso-documento lê a foto/PDF do ASO de 1 colaborador (OCR local, nada do arquivo é gravado) e devolve
//                      o que leu para conferir; quem grava de fato é t=aso-ultimo, depois da conferência
//   GET  t=eu          quem sou eu na plataforma (o id que a página usa como "login")
//   *    (sem t)       PostgREST: o caminho vem no cabeçalho x-fe-path (/rest/v1/<tabela|rpc/função>?...)
//                      ou, para a tela Usuários, /functions/v1/usuarios

"use strict";

const crypto = require("crypto");
const _auth = require("./_auth");
const ponto = require("./_ponto");
const importarAsoLib = require("./_aso_importar");
const { ADMINS } = require("./users");   // administradores fixos da Servix (editam por padrão)

// O que a página usa. Nada fora daqui passa (backups, importações, lixeira, snapshots).
const TABELAS = new Set(["afastamentos", "demissoes_pendentes", "config", "fechamento_prazos", "feriados", "fora_da_programacao", "funcionarios",
  "historico", "meses_abertos", "periodos", "turnos", "usuarios", "vw_aso", "vw_escala", "vw_ficha_saidas",
  "vw_financeiro_13", "vw_financeiro_ferias", "vw_historica"]);
const RPCS = new Set(["confirmar_demissao", "demitir", "gerar_proximo_periodo", "reativar_demitido",
  "registrar_retorno", "sar2g_pendentes", "supervisor_do_login"]);
const RPC_SO_LEITURA = new Set(["sar2g_pendentes", "supervisor_do_login"]);
const CABECALHOS = ["accept", "content-type", "prefer", "range", "range-unit"];

// Mesmas listas da função de borda "usuarios" (funcoes_edge/usuarios/index.ts do pacote de migração)
const PAPEIS = ["master", "administrador", "consulta"];
const ITENS = {
  abas: ["programacao", "afastados", "aso", "historico", "usuarios"],
  acoes: ["deletar", "fechar_mes", "gerenciar_usuarios", "sar2g"],
  campos: ["datas", "dias", "abono", "cobertura", "supervisor", "escala", "situacao", "turno", "funcao", "retorno", "cliente"]
};
const ABAS_PADRAO = ["programacao", "afastados", "aso"];

// ---------- as permissões vêm da Servix ----------
// A Programação de Férias é da Servix: quem vê e quem edita cada tela é decidido nas guias de cada pessoa (Configurações › 👁️ Guias),
// e não mais na tela Usuários da plataforma (que acabou). Tudo vem de app_users.perms.guias, mais a lista de administradores da Servix:
//   VER      guias ferias, feriasafast, asoferias (padrão: todos veem) e feriashist (padrão: só administrador) → abas da plataforma;
//   EDITAR   editferias → campos da Programação + marcar o Sar2G;  editafast → situação e retorno dos afastados;
//            editdemissoes → concluir demissão, reativar e apagar afastado (ação "deletar");  editmeses → fechar e abrir mês (ação "fechar_mes");  editaso → editar a data do último periódico do ASO (rota t=aso-ultimo, sem mudar o papel);
//   FINANCEIRO  guia finferias ligada de propósito (o Financeiro tem campo próprio, ser administrador não dá acesso).
// Administrador da Servix edita por padrão; a marca da pessoa, ligada ou desligada, vale por cima. A trava de verdade continua no banco:
// aqui a rota só põe a linha da pessoa na tabela usuarios da plataforma no papel certo (Administrador ou Consulta) a cada pedido,
// e as políticas e travas de coluna do banco passam a deixar ou barrar as escritas. A dona (dono) e os Master nunca são mexidos.
const CAMPOS_PROGRAMACAO = ["datas", "dias", "abono", "cobertura", "supervisor", "escala", "turno", "funcao", "cliente"];
const CAMPOS_AFASTADOS = ["situacao", "retorno"];
const ACOES_DA_SERVIX = ["sar2g", "deletar", "fechar_mes"];   // gerenciar_usuarios acabou (a Servix cuida); o resto da lista a Servix não toca
const MARCAS_TTL = 15 * 1000;   // a marca nova vale em até 15 s; antes disso reaproveita a leitura, para não consultar a cada pedido
const _marcas = new Map();

async function marcasDaServix(db, chave) {
  const agora = Date.now(), guardada = _marcas.get(chave);
  if (guardada && agora - guardada.em < MARCAS_TTL) return guardada.v;
  const [a] = await db.obter(`app_users?select=nome,perms,ativo&user_key=eq.${encodeURIComponent(chave)}&limit=1`);
  const perms = (a && a.perms && typeof a.perms === "object") ? a.perms : {};
  const guias = (perms.guias && typeof perms.guias === "object") ? perms.guias : {};
  const admin = ADMINS.indexOf(chave) >= 0 || !!(a && a.nome && a.ativo !== false && perms.admin === true);
  const marca = (k, padrao) => typeof guias[k] === "boolean" ? guias[k] : padrao;
  const v = {
    ferias: marca("editferias", admin), afast: marca("editafast", admin), aso: marca("editaso", admin), demissoes: marca("editdemissoes", admin), meses: marca("editmeses", admin),
    abas: [marca("ferias", true) ? "programacao" : null, marca("feriasafast", true) ? "afastados" : null,
           marca("asoferias", true) ? "aso" : null, marca("feriashist", admin) ? "historico" : null].filter(Boolean),
    financeiro: guias.finferias === true,
    admin
  };
  _marcas.set(chave, { em: agora, v });
  return v;
}

const mesmos = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...(b || [])].sort());

// Põe a linha da pessoa no papel que as marcas da Servix pedem. Devolve a linha (já atualizada).
async function aplicarMarcasDaServix(db, u, chave) {
  if (!u || !u.ativo || u.dono || u.papel === "master") return u;
  const base = (u.permissoes && typeof u.permissoes === "object") ? u.permissoes : {};
  const m = await marcasDaServix(db, chave);
  const campos = [...(m.ferias ? CAMPOS_PROGRAMACAO : []), ...(m.afast ? CAMPOS_AFASTADOS : [])];
  // ações que a Servix não controla (gerenciar_usuarios...) ficam como estavam; sar2g, deletar e fechar_mes vêm das marcas
  const acoes = [...(Array.isArray(base.acoes) ? base.acoes : []).filter(a => !ACOES_DA_SERVIX.includes(a)),
                 ...(m.ferias ? ["sar2g"] : []), ...(m.demissoes ? ["deletar"] : []), ...(m.meses ? ["fechar_mes"] : [])];
  const papel = (campos.length || acoes.some(a => ACOES_DA_SERVIX.includes(a))) ? "administrador" : "consulta";
  const permissoes = { abas: m.abas, acoes, campos, servix: true };
  const financeiro = m.financeiro;
  if (u.papel === papel && !!u.financeiro === financeiro && base.servix === true &&
      mesmos(base.abas, permissoes.abas) && mesmos(base.campos, campos) && mesmos(base.acoes, acoes)) return u;
  await db.atualizar(`usuarios?id=eq.${encodeURIComponent(u.id)}`, { papel, permissoes, financeiro });
  // Não registra no Histórico: isto é só a sincronização automática do papel/permissões a partir das
  // marcas da Servix (Configurações → Usuários), e não uma alteração feita por alguém na Programação,
  // nos Afastados ou no ASO. Além disso, antes gravava autor_id/autor_nome da PESSOA sincronizada
  // (u), não de quem mexeu nas marcas — então aparecia no Histórico como se o próprio colaborador
  // tivesse feito a alteração.
  return { ...u, papel, permissoes, financeiro };
}
const SELECT_USUARIO = "id,nome,email,papel,ativo,dono,financeiro,permissoes,jarvis_user,criado_em";

function limpar(p) {
  const o = p && typeof p === "object" ? p : {};
  const pega = k => Array.isArray(o[k]) ? [...new Set(o[k].map(String).filter(x => ITENS[k].includes(x)))] : [];
  return { abas: pega("abas"), acoes: pega("acoes"), campos: pega("campos") };
}
// o que um login pode — a mesma regra da função pode() do banco
function tem(u, tipo, item) {
  if (u.dono) return true;
  const lista = (u.permissoes && u.permissoes[tipo]) || (tipo === "abas" ? ABAS_PADRAO : []);
  if (u.papel === "master") {
    if (tipo === "campos") return true;
    if (tipo === "acoes" && item === "deletar") return true;
    if (tipo === "abas" && ["programacao", "afastados", "aso", "historico"].includes(item)) return true;
    return lista.includes(item);
  }
  if (u.papel === "administrador") return lista.includes(item);
  if (u.papel === "consulta") return tipo === "abas" && lista.includes(item);
  return false;
}
const editor = u => !!(u && u.ativo && (u.dono || u.papel === "master" || u.papel === "administrador"));

function quemPede(req) {
  const ga = _auth.requireAuth(req);
  return ga.ok && ga.enforced && ga.user && !ga.user.s && ga.user.u ? String(ga.user.u) : null;
}
const nomeLimpo = v => String(v || "").trim().replace(/\s+/g, " ").slice(0, 120);

// O login do Jarvis na tabela usuarios da plataforma. Primeira vez: entra como Consulta.
async function euDe(db, chave, nomeSugerido) {
  const ler = () => db.obter(`usuarios?select=${SELECT_USUARIO}&jarvis_user=eq.${encodeURIComponent(chave)}&limit=1`);
  const [u] = await ler();
  if (u) return u;
  const [a] = await db.obter(`app_users?select=nome&user_key=eq.${encodeURIComponent(chave)}&limit=1`);
  const novo = {
    id: crypto.randomUUID(), nome: nomeLimpo(a && a.nome) || nomeLimpo(nomeSugerido) || chave,
    papel: "consulta", ativo: true, dono: false, financeiro: false,
    permissoes: { abas: ABAS_PADRAO, acoes: [], campos: [] }, jarvis_user: chave
  };
  await db.upsert("usuarios", [novo], "jarvis_user", { ignorar: true }); // dois pedidos juntos não duplicam
  const [depois] = await ler();
  return depois;
}

// Erro no formato do PostgREST, que a página já sabe mostrar (error.message)
const recusa = (res, status, message) => res.status(status).json({ code: String(status), message, erro: message });

async function repassar(req, res, eu, caminho) {
  const m = caminho.match(/^\/rest\/v1\/(rpc\/)?([a-z0-9_]+)(\?[^#]*)?$/);
  if (!m || !(m[1] ? RPCS : TABELAS).has(m[2])) return recusa(res, 404, "Caminho fora da Programação de Férias.");
  const metodo = req.method;
  if (!["GET", "HEAD", "POST", "PATCH", "DELETE"].includes(metodo)) return recusa(res, 405, "Método não aceito.");
  const leitura = metodo === "GET" || metodo === "HEAD" || (m[1] && RPC_SO_LEITURA.has(m[2]));
  if (!leitura && !editor(eu)) return recusa(res, 403, "Seu acesso à Programação de Férias é só de consulta.");

  const base = String(process.env.SUPABASE_URL).replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const h = {};
  for (const k of CABECALHOS) if (req.headers[k]) h[k] = req.headers[k];
  Object.assign(h, { apikey: chave, Authorization: "Bearer " + chave, "x-fe-uid": eu.id }); // o id vem daqui, nunca da página
  const init = { method: metodo, headers: h };
  if (metodo !== "GET" && metodo !== "HEAD" && req.body !== undefined && req.body !== null && req.body !== "") {
    init.body = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
  }
  const consulta = m[3] || "";
  const endereco = `${base}/rest/v1/${m[1] || ""}${m[2]}`;
  // O PostgREST do Jarvis devolve no máximo 1000 linhas por pedido e a página lê tabelas inteiras sem
  // paginar (a Programação passaria de 1000 e gente sumiria da tela sem aviso): aqui busca página a página.
  if (metodo === "GET" && !m[1] && CHAVE[m[2]] && !/[?&](limit|offset)=/.test(consulta) && !req.headers.range) {
    return paginar(res, endereco, consulta, CHAVE[m[2]], init);
  }
  const r = await fetch(endereco + consulta, init);
  for (const k of ["content-type", "content-range", "preference-applied"]) {
    const v = r.headers && r.headers.get(k);
    if (v) res.setHeader(k, v);
  }
  return res.status(r.status).send(metodo === "HEAD" ? "" : await r.text());
}

// Coluna(s) que desempatam a ordem, para as páginas não repetirem nem pularem linhas
const PAGINA = 1000;
const CHAVE = {
  vw_escala: "periodo_id", vw_ficha_saidas: "periodo_id", vw_historica: "periodo_id", vw_aso: "funcionario_id",
  vw_financeiro_13: "emp,codigo", vw_financeiro_ferias: "ano,mes,codigo,nome",
  funcionarios: "id", periodos: "id", historico: "id", afastamentos: "id"
};
async function paginar(res, endereco, consulta, chave, init) {
  const desempate = chave.split(",").map(c => c + ".asc").join(",");
  let q = consulta ? consulta : "?";
  q = /[?&]order=/.test(q) ? q.replace(/([?&]order=)([^&]*)/, (_, a, b) => a + b + "," + desempate)
                           : q + (q === "?" ? "" : "&") + "order=" + desempate;
  let lista = [];
  for (let de = 0; ; de += PAGINA) {
    const r = await fetch(`${endereco}${q}&limit=${PAGINA}&offset=${de}`, init);
    const texto = await r.text();
    if (!r.ok) { res.setHeader("content-type", "application/json"); return res.status(r.status).send(texto); }
    const pag = JSON.parse(texto);
    if (!Array.isArray(pag)) { res.setHeader("content-type", "application/json"); return res.status(200).send(texto); } // .single()
    lista = lista.concat(pag);
    if (pag.length < PAGINA) break;
  }
  res.setHeader("content-type", "application/json; charset=utf-8");
  return res.status(200).send(JSON.stringify(lista));
}

// ---------- ASO: a data do último periódico é editável ----------
// A tabela aso só tem política de leitura no banco, então a gravação passa por esta rota (chave de serviço), travada pela marca
// "ASO" (editaso) das guias da Servix. Administrador da Servix tem por padrão; dona e Master sempre. Fica no histórico.
async function podeEditarAso(db, eu, chave) {
  if (!eu || !eu.ativo) return false;
  if (eu.dono || eu.papel === "master") return true;
  return !!(await marcasDaServix(db, chave)).aso;
}
function dataValida(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  if (isNaN(d) || d.toISOString().slice(0, 10) !== v) return false;
  return v >= "2000-01-01" && v <= new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);   // não pode ser no futuro (hoje, em Brasília)
}
async function gravarUltimoAso(db, req, res, eu) {
  const b = (req.body && typeof req.body === "object") ? req.body : {};
  const id = Number(b.funcionario_id);
  if (!Number.isInteger(id) || id <= 0) return recusa(res, 400, "Colaborador inválido.");
  const nova = b.ultimo_exame === null || b.ultimo_exame === "" ? null : String(b.ultimo_exame);
  if (nova !== null && !dataValida(nova)) return recusa(res, 400, "Data inválida. Informe uma data real, de 2000 até hoje.");
  const [f] = await db.obter(`funcionarios?select=id,nome&id=eq.${id}&limit=1`);
  if (!f) return recusa(res, 404, "Colaborador não encontrado.");
  const [antes] = await db.obter(`aso?select=ultimo_exame&funcionario_id=eq.${id}&limit=1`);
  const antiga = (antes && antes.ultimo_exame) || null;
  if (antiga === nova) return res.status(200).json({ ok: true, funcionario_id: id, ultimo_exame: nova, mudou: false });
  // exemplo=false: a data deixou de ser de exemplo; carregado_em não muda (é a hora da última carga da planilha)
  await db.upsert("aso", [{ funcionario_id: id, ultimo_exame: nova, exemplo: false }], "funcionario_id");
  await db.inserir("historico", [{
    tabela: "aso", registro_id: id, funcionario_id: id, funcionario_nome: f.nome, operacao: "alteracao", campo: "ultimo_exame",
    valor_antigo: antiga, valor_novo: nova, autor_id: eu.id, autor_nome: eu.nome
  }]);
  return res.status(200).json({ ok: true, funcionario_id: id, ultimo_exame: nova, mudou: true });
}

// Importar o relatório "Relação de exames a vencer" (Excel): lê Código, Nome e Últ.Exame, confere com o cadastro e, só se
// `simular` for false, grava as datas que são mais novas que as do sistema. Mesma trava e mesmo histórico da edição manual.
async function importarAso(db, req, res, eu) {
  const b = (req.body && typeof req.body === "object") ? req.body : {};
  const b64 = typeof b.arquivo === "string" ? b.arquivo.replace(/^data:[^,]*,/, "") : "";
  if (!b64) return recusa(res, 400, "Escolha o arquivo do relatório (Excel).");
  if (b64.length > 4.5 * 1024 * 1024) return recusa(res, 413, "O arquivo é grande demais para o relatório do ASO.");
  let linhas;
  try { linhas = importarAsoLib.lerRelatorio(Buffer.from(b64, "base64")); } catch (e) { return recusa(res, 400, e.message); }
  if (!linhas.length) return recusa(res, 400, "Não encontrei nenhum colaborador neste arquivo.");
  if (linhas.length > 5000) return recusa(res, 400, "O arquivo tem linhas demais para o relatório do ASO.");
  let cadastro = [];
  if (linhas.some(l => l.refazer)) {                  // sem código no arquivo: casa por empresa + nome, então precisa do cadastro todo
    cadastro = await db.listar("funcionarios?select=id,codigo,nome,empresa&order=id");
  } else {
    const codigos = [...new Set(linhas.map(l => l.codigo))];
    for (let i = 0; i < codigos.length; i += 200) {
      cadastro = cadastro.concat(await db.listar(`funcionarios?select=id,codigo,nome,empresa&codigo=in.(${codigos.slice(i, i + 200).join(",")})&order=id`));
    }
  }
  const atual = new Map();
  for (let i = 0; i < cadastro.length; i += 200) {
    const ids = cadastro.slice(i, i + 200).map(f => f.id);
    (await db.listar(`aso?select=funcionario_id,ultimo_exame&funcionario_id=in.(${ids.join(",")})&order=funcionario_id`)).forEach(a => atual.set(a.funcionario_id, a.ultimo_exame || null));
  }
  const hoje = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  const plano = importarAsoLib.planejar(linhas, cadastro, atual, hoje);
  const mudar = plano.itens.filter(i => i.status === "atualizar");
  const simular = b.simular !== false;                 // sem dizer nada, só simula
  if (!simular && mudar.length) {
    await db.upsert("aso", mudar.map(i => ({ funcionario_id: i.funcionario_id, ultimo_exame: i.nova, exemplo: false })), "funcionario_id");
    await db.inserir("historico", mudar.map(i => ({
      tabela: "aso", registro_id: i.funcionario_id, funcionario_id: i.funcionario_id, funcionario_nome: i.nome_sistema, operacao: "alteracao",
      campo: "ultimo_exame", valor_antigo: i.atual, valor_novo: i.nova, autor_id: eu.id, autor_nome: eu.nome
    })));
  }
  return res.status(200).json({ ok: true, simulado: simular, gravados: simular ? 0 : mudar.length, resumo: plano.resumo, itens: plano.itens });
}

// Lê a foto ou o PDF do ASO de 1 colaborador (OCR local, em vendor/tessdata — nada sai daqui): tira a
// matrícula, o nome e a data do exame ("Avaliação Clínica e Exames Complementares Realizados"), casa com
// o cadastro e devolve para a tela conferir. Não grava nada e não guarda o arquivo em lugar nenhum — só
// grava quem confere, pela mesma rota t=aso-ultimo de sempre.
async function lerDocumentoAso(db, req, res, eu) {
  const b = (req.body && typeof req.body === "object") ? req.body : {};
  const b64 = typeof b.arquivo === "string" ? b.arquivo.replace(/^data:[^,]*,/, "") : "";
  if (!b64) return recusa(res, 400, "Escolha a foto ou o PDF do ASO.");
  if (b64.length > 4.5 * 1024 * 1024) return recusa(res, 413, "O arquivo é grande demais.");
  let buf;
  try { buf = Buffer.from(b64, "base64"); } catch (e) { return recusa(res, 400, "Arquivo inválido."); }

  // só carrega o tesseract.js (pesado) quando alguém de fato usa esta rota, nunca nas outras chamadas do módulo
  const documentoAsoLib = require("./_aso_documento");
  let texto;
  try { texto = await documentoAsoLib.lerTexto(buf, b.mime); }
  catch (e) { return recusa(res, 400, e.message || "Não consegui ler esse documento."); }

  const campos = documentoAsoLib.extrairCampos(texto);
  const dataLida = campos.data_sugerida && dataValida(campos.data_sugerida) ? campos.data_sugerida : null;
  const lido = { matricula: campos.matricula, nome: campos.nome, datas_candidatas: campos.datas_candidatas, data: dataLida };

  const cadastro = await db.listar("funcionarios?select=id,codigo,nome&order=id");
  let candidatos = campos.matricula ? cadastro.filter(f => f.codigo === Number(campos.matricula)) : [];
  if (!candidatos.length && campos.nome) candidatos = cadastro.filter(f => importarAsoLib.mesmoNome(f.nome, campos.nome));

  if (!candidatos.length) return res.status(200).json({ ok: true, status: "sem_cadastro", lido, funcionario: null, candidatos: [] });
  if (candidatos.length > 1) {
    return res.status(200).json({
      ok: true, status: "varios_candidatos", lido, funcionario: null,
      candidatos: candidatos.map(f => ({ id: f.id, codigo: f.codigo, nome: f.nome }))
    });
  }
  const f = candidatos[0];
  const [a] = await db.obter(`aso?select=ultimo_exame&funcionario_id=eq.${f.id}&limit=1`);
  const atual = (a && a.ultimo_exame) || null;
  let status;
  if (!dataLida) status = "sem_data";
  else if (atual === dataLida) status = "igual";
  else if (atual && atual > dataLida) status = "mais_antiga";
  else status = "atualizar";
  return res.status(200).json({ ok: true, status, lido, atual, funcionario: { id: f.id, codigo: f.codigo, nome: f.nome }, candidatos: [] });
}

// ---------- Solicitações de férias: o supervisor manda (escrito ou falado — a fala já chega transcrita
// pelo navegador, aqui só entra texto) um pedido para alguém da equipe dele; quem já pode EDITAR a
// Programação (a marca "editferias", a mesma do resto da tela) vê todas e decide (Atendida/Recusada).
// Quem pode mandar é automático: todo mundo que já aparece como supervisor de algum colaborador ativo
// no cadastro, sem precisar de permissão própria para isso. ----------
async function souSupervisorAtivo(db, nome) {
  if (!nome) return false;
  const linhas = await db.obter(`funcionarios?select=id&situacao=eq.ativo&supervisor=ilike.${encodeURIComponent(nome)}&limit=1`);
  return linhas.length > 0;
}
// Supervisor de alguém ativo, ou administrador/dona/master da Servix (a pedido dela em 11/12:
// os administradores também mandam solicitação, não só quem supervisiona alguém)
async function podeSolicitar(db, eu, ator) {
  if (!eu || !eu.ativo) return false;
  if (eu.dono || eu.papel === "master" || (await marcasDaServix(db, ator)).admin) return true;
  return souSupervisorAtivo(db, eu.nome);
}
// Quem recebe as solicitações e decide (Atendida/Recusada, ou Em pauta: fica para a reunião do operacional): quem edita a Programação — dona e master sempre
async function podeReceberSolicitacoes(db, eu, ator) {
  if (!eu || !eu.ativo) return false;
  if (eu.dono || eu.papel === "master") return true;
  return !!(await marcasDaServix(db, ator)).ferias;
}
const SOLICITACAO_STATUS = new Set(["em_pauta", "atendida", "recusada"]);
async function criarSolicitacao(db, req, res, eu, ator) {
  if (!(await podeSolicitar(db, eu, ator))) return recusa(res, 403, "Só quem é supervisor de alguém na Programação (ou administrador da Servix) pode mandar uma solicitação.");
  const b = (req.body && typeof req.body === "object") ? req.body : {};
  const descricao = String(b.descricao || "").trim().slice(0, 2000);
  if (!descricao) return recusa(res, 400, "Escreva ou grave a solicitação antes de enviar.");
  await db.inserir("solicitacoes_ferias", [{ supervisor_id: eu.id, supervisor_nome: eu.nome, descricao, status: "pendente" }]);
  return res.status(200).json({ ok: true });
}
async function listarSolicitacoes(db, req, res, eu, ator) {
  const revisor = await podeReceberSolicitacoes(db, eu, ator);
  const filtro = revisor ? "" : `&supervisor_id=eq.${encodeURIComponent(eu.id)}`;
  const linhas = await db.listar(`solicitacoes_ferias?select=*&order=criado_em.desc${filtro}`);
  return res.status(200).json({ ok: true, revisor, linhas });
}
async function responderSolicitacao(db, req, res, eu, ator) {
  if (!(await podeReceberSolicitacoes(db, eu, ator))) return recusa(res, 403, "Só quem recebe as solicitações pode marcar o status.");
  const b = (req.body && typeof req.body === "object") ? req.body : {};
  const id = Number(b.id);
  const status = String(b.status || "");
  if (!Number.isInteger(id) || id <= 0) return recusa(res, 400, "Solicitação inválida.");
  if (!SOLICITACAO_STATUS.has(status)) return recusa(res, 400, "Status inválido.");
  // Em pauta só sai de pendente; Aceitar/Recusar valem para pendente e para o que já está em pauta
  const de = status === "em_pauta" ? "eq.pendente" : "in.(pendente,em_pauta)";
  try {
    await db.atualizar(`solicitacoes_ferias?id=eq.${id}&status=${de}`, {
      status, respondido_por: eu.id, respondido_nome: eu.nome, respondido_em: new Date().toISOString()
    });
  } catch (e) {
    // banco ainda sem o status novo (falta rodar docs/ferias-banco-10): diz o que falta em vez de "falha ao falar com o banco"
    if (status === "em_pauta" && /23514|status_check/.test(String((e && e.message) || e))) {
      return recusa(res, 409, "O banco ainda não aceita \"Em pauta\". Rode o SQL docs/ferias-banco-10-solicitacao-em-pauta.sql no Supabase.");
    }
    throw e;
  }
  return res.status(200).json({ ok: true });
}

// ---------- tela Usuários: acabou. Logins e permissões são da Servix (Configurações › Usuários e 👁️ Guias) ----------
function usuarios(req, res) {
  return res.status(410).json({ erro: "A gestão de logins e permissões passou para a Servix (Configurações)." });
}

module.exports = async function ferias(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const ator = quemPede(req);
  if (!ator) return recusa(res, 401, "Sua sessão terminou. Entre de novo para abrir a Programação de Férias.");
  const db = ponto.conectar();
  if (!db) return recusa(res, 500, "SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configuradas.");
  try {
    const q = req.query || {};
    const eu = await aplicarMarcasDaServix(db, await euDe(db, ator, q.nome), ator);
    if (q.t === "eu" && req.method === "GET") {
      return res.status(200).json({
        uid: eu.id, email: eu.email || null, nome: eu.nome, aso: await podeEditarAso(db, eu, ator),
        solicitante: await podeSolicitar(db, eu, ator), revisor: await podeReceberSolicitacoes(db, eu, ator)
      });
    }
    if (q.t === "solicitacao-criar") {
      if (req.method !== "POST") return recusa(res, 405, "Método não aceito.");
      return await criarSolicitacao(db, req, res, eu, ator);
    }
    if (q.t === "solicitacoes-listar") {
      if (req.method !== "GET") return recusa(res, 405, "Método não aceito.");
      return await listarSolicitacoes(db, req, res, eu, ator);
    }
    if (q.t === "solicitacao-responder") {
      if (req.method !== "POST") return recusa(res, 405, "Método não aceito.");
      return await responderSolicitacao(db, req, res, eu, ator);
    }
    if (q.t === "aso-ultimo") {
      if (req.method !== "POST") return recusa(res, 405, "Método não aceito.");
      if (!(await podeEditarAso(db, eu, ator))) return recusa(res, 403, "Você não tem permissão para editar o ASO. Peça à Joyce para marcar \"ASO\" em Pode editar.");
      return await gravarUltimoAso(db, req, res, eu);
    }
    if (q.t === "aso-importar") {
      if (req.method !== "POST") return recusa(res, 405, "Método não aceito.");
      if (!(await podeEditarAso(db, eu, ator))) return recusa(res, 403, "Você não tem permissão para editar o ASO. Peça à Joyce para marcar \"ASO\" em Pode editar.");
      return await importarAso(db, req, res, eu);
    }
    if (q.t === "aso-documento") {
      if (req.method !== "POST") return recusa(res, 405, "Método não aceito.");
      if (!(await podeEditarAso(db, eu, ator))) return recusa(res, 403, "Você não tem permissão para editar o ASO. Peça à Joyce para marcar \"ASO\" em Pode editar.");
      return await lerDocumentoAso(db, req, res, eu);
    }
    const caminho = String(req.headers["x-fe-path"] || "");
    if (caminho === "/functions/v1/usuarios" && req.method === "POST") return usuarios(req, res);
    return await repassar(req, res, eu, caminho);
  } catch (e) {
    const msg = String((e && e.message) || e);
    console.error("[ferias] " + msg);
    if (/usuarios/.test(msg) && /\b(404|42P01|PGRST205)\b/.test(msg)) return recusa(res, 503, "As tabelas da Programação de Férias ainda não foram criadas no banco (docs/ferias-banco.sql).");
    return recusa(res, 500, "Falha ao falar com o banco.");
  }
};
module.exports.tem = tem;
module.exports.aplicarMarcasDaServix = aplicarMarcasDaServix;
module.exports.limparMarcas = () => _marcas.clear();
