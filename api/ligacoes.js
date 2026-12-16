// api/ligacoes.js — módulo Feedback de Faltas (contato do SAC com quem faltou) e WhatsApp do SAC.
// Uma função só (o plano Hobby da Vercel já está nas 12): a ação vem em ?acao=.
//
//   GET                    lista os contatos + o que a apuração diz de cada falta + permissões
//   POST                   registra contato (com { baixar:true }, só coordenação, dá a baixa na cobrança)
//   PATCH                  edita contato (guarda o antes e o depois)
//   DELETE ?id=            exclui (só coordenação; o contato inteiro fica no registro)
//   POST   ?acao=baixa     { id, baixar:true|false, re? } só coordenação
//   POST   ?acao=pasta     { key, re, nome, pasta:"inss"|"abandono"|"demitido"|null } só coordenação (null devolve à fila)
//   POST   ?acao=acordo    { id, status:"cumprido"|"descumprido" } (descumprido só coordenação: desfaz a baixa)
//   POST   ?acao=atividade { id, op:"concluir"|"cancelar"|"reagendar", data? }  próxima ação do contato
//   (POST e PATCH aceitam { resultado, proxima, retorno }: tentativa sem conversa não permite retirar da cobrança)
//   GET    ?acao=painel        cada pessoa em uma situação: mandar mensagem, aguardando retorno, chamar na base, acompanhando
//   GET    ?acao=indicadores   números do topo e da aba Desempenho (faltas por dia e supervisor, quem teve feedback, conversas)
//   GET    ?acao=colaborador&re=&nome=   histórico geral de qualquer colaborador (até 400 dias)
//   GET    ?acao=motivos       motivos de falta (padrões e criados pelo SAC)
//   POST   ?acao=motivo        { nome } cria (qualquer pessoa do SAC) · { chave, nome?, ativo? } renomeia ou desativa (coordenação)
//   GET    ?acao=sem_retorno   pasta "Sem posicionamento" (regra antiga, sem uso na tela)
//   GET    ?acao=blacklist         Black List (só coordenação): quem está nela, com medidas, faltas e o registro de alterações
//   GET    ?acao=blacklist_busca&q=   procura na lista de ativos da última planilha, por nome ou RE
//   POST   ?acao=blacklist        { re, nome, obs? } inclui · { chave, obs } edita a anotação · { chave, remover:true } retira
//                                  · { chave, ocorrencia } registra uma ocorrência datada no perfil
//   GET    ?acao=pd            Ponto de Decisão (só coordenação): casos, experiência, números (regras em _pd_regras.js)
//   POST   ?acao=pd_confirmar { chave, decisao: confirmar|recusar|cancelar, motivo? } segunda aprovação · ?acao=pd_aviso_enviado { id } aviso já enviado pelo WhatsApp do SAC
//   POST   ?acao=pd_mover      { chave | re+nome, para, motivo, ... } muda de etapa · ?acao=pd_registro { chave, tipo, ... } registra na ficha
//   POST   ?acao=pd_chave_excel · pd_revogar_excel   Excel conectado do Ponto de Decisão (só coordenação): cria a chave (90 dias) ou cancela todas
//   GET    ?acao=pd_planilha&tabela=resumo|casos|experiencia|historico|listas&sup=&k=   o que o Excel lê (formato=json: tudo de uma vez)
//   GET/POST ?acao=zap_estado | zap_comando | zap_enviar | zap_resultado | zap_registrar | zap_modelo   WhatsApp do SAC
//   (o Baileys roda no computador da empresa, wa-sac/, e conversa com o sistema só pelo banco: ver wa-sac/ponte.js)
//
// Regras em _lig_regras.js. Autorização no servidor: quem não tem "lig" não lê nem grava nada,
// e a baixa na cobrança é só da coordenação (Raphael, Jussilene, João). Quem registrou vem do token, não da tela.

const _auth = require("./_auth");
const ponto = require("./_ponto");
const L = require("./_lig_regras");
const P = require("./_lig_painel");
const IND = require("./_lig_indicadores");
const FR = require("./_faltas_regras");
const PD = require("./_pd_regras");
const PDX = require("./_pd_excel");

const erro = (res, status, mensagem, codigo) => res.status(status).json({ error: mensagem, codigo });
const hojeSP = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const ehId = v => /^\d{1,12}$/.test(String(v == null ? "" : v));
const reNum = v => { const r = L.reDe(v); return /^\d{1,15}$/.test(r) ? Number(r) : null; };
const enc = encodeURIComponent;
const MAX_IMAGEM_B64 = 3400000; // ~2,5 MB de foto; a Vercel corta o pedido em 4,5 MB
const TIPOS_IMAGEM = ["image/jpeg", "image/png", "image/webp"];
const MAX_ENVIOS_DIA_POR_PESSOA = 3, MIN_SEGUNDOS_ENTRE_ENVIOS = 60;

// ── apoio ───────────────────────────────────────────────────────────────────
const evento = (ator, acao, chave, antes, depois) => ({ ator, acao, entidade: L.ENTIDADE, chave: String(chave), antes: antes || null, depois: depois || null });
const eventosDe = (db, acoes, extra) => db.listar(`fm_auditoria?select=id,ator,acao,chave,antes,depois,criado_em&entidade=eq.${L.ENTIDADE}&acao=in.(${acoes.join(",")})${extra || ""}&order=id.asc`);

// INSS: quem está com a situação INSS na última planilha (aba de presença), como o card "Funcionários no INSS" do Dashboard
async function inssDaUltimaPlanilha(db) {
  try {
    const r = await db.obter("dashboard_snapshots?select=presenca:data->presenca,created_at&order=created_at.desc&limit=1");
    const lista = (Array.isArray(r) && r[0] && Array.isArray(r[0].presenca)) ? r[0].presenca : [], em = r[0] ? P.dataSP(r[0].created_at) : "";
    return lista.filter(p => L.norm(p.DESCSITUACAO) === "INSS").map(p => ({ re: p.RE, nome: p.NOME, em }));
  } catch (e) { console.error("[ligacoes] situação INSS da planilha:", e && e.message); return []; }
}
// pastas em vigor: as automáticas (Demitido, Abandono, INSS) com as escolhas da coordenação por cima
async function pastasDe(db, faltasRecentes) {
  const [ev, inss] = await Promise.all([eventosDe(db, [L.ACAO_PASTA]), inssDaUltimaPlanilha(db)]);
  return L.pastasEmVigor(L.pastasAtuais(ev), L.pastasAutomaticas(faltasRecentes, inss));
}

async function contatoPorId(db, id) {
  const [row] = await db.obter(`lig_contatos?select=*&id=eq.${id}&limit=1`);
  return row || null;
}

// RE da pessoa: o que a tela mandou, conferido com as faltas guardadas; sem RE, pelo nome exato (se só um RE tiver esse nome).
async function resolverRE(db, nome, reTela) {
  const nome1 = L.primeiroNome(nome);
  const re = reNum(reTela);
  if (re != null) {
    const ls = await db.obter(`fm_faltas?select=nome&re=eq.${re}&limit=60`);
    const conhecidos = ls.filter(x => x.nome);
    if (conhecidos.length && !conhecidos.some(x => L.primeiroNome(x.nome) === nome1)) return { erro: "O RE informado é de outra pessoa." };
    return { re, nome1 };
  }
  const ls = await db.obter(`fm_faltas?select=re,nome&nome=eq.${enc(String(nome).trim())}&limit=60`);
  const res = [...new Set(ls.map(x => Number(x.re)))];
  if (res.length === 1) return { re: res[0], nome1 };
  return { erro: res.length ? "Há mais de uma pessoa com esse nome: informe o RE." : "Não achei o RE dessa pessoa nas faltas do módulo." };
}

// resultado e próxima ação de cada contato (eventos LIG_RESULTADO e LIG_ATIVIDADE)
async function atividadesDe(db, extra) { return L.atividadesAtuais(await eventosDe(db, [L.ACAO_RESULTADO, L.ACAO_ATIVIDADE], extra)); }
const SO_CONVERSA = "Só dá para retirar da cobrança depois de conversar com o colaborador. Tentativa sem contato não conta.";

async function reapurar(db) {
  try { return { reapuradas: await require("./_faltas").reapurarComBanco(db) }; }
  catch (e) { console.error("[ligacoes] reapuração falhou:", e && e.message); return { reapuradas: 0, aviso: "A baixa foi registrada, mas a conferência das faltas falhou; ela roda de novo na próxima planilha." }; }
}

// Dá (ou refaz, com a data nova) a baixa do contato: as faltas injustificadas da janela saem da cobrança.
async function darBaixa(db, ator, contato, reTela) {
  const r = await resolverRE(db, contato.colaborador, reTela);
  if (r.erro) return { ok: false, motivo: r.erro };
  const dataContato = String(contato.data_contato || contato.criado_em || hojeSP()).slice(0, 10);
  await db.inserir("fm_auditoria", [evento(ator, L.ACAO_BAIXA, contato.id, null, { re: r.re, nome1: r.nome1, nome: contato.colaborador, dataContato })]);
  const ap = await reapurar(db);
  return { ok: true, re: r.re, janela: L.janela(dataContato), ...ap };
}
async function desfazerBaixa(db, ator, contato) {
  const ativas = L.baixasAtivas(await eventosDe(db, [L.ACAO_BAIXA, L.ACAO_BAIXA_FIM], `&chave=eq.${contato.id}`));
  if (!ativas.length) return { ok: true, desfeita: false };
  await db.inserir("fm_auditoria", [evento(ator, L.ACAO_BAIXA_FIM, contato.id, { re: ativas[0].re }, { motivo: "baixa desfeita" })]);
  return { ok: true, desfeita: true, ...(await reapurar(db)) };
}
async function salvarPrazo(db, ator, contatoId, prazo, status) {
  if (!L.ehData(prazo)) return;
  await db.inserir("fm_auditoria", [evento(ator, L.ACAO_ACORDO, contatoId, null, { prazo, status: status || "aberto" })]);
}

// ── contatos ────────────────────────────────────────────────────────────────
// cada contato com a baixa, o prazo do acordo e o resultado em vigor (eventos da fm_auditoria)
async function contatosCompletos(db) {
  const [rows, baixasEv, acordosEv, atv] = await Promise.all([
    db.listar("lig_contatos?select=*&order=id.desc"),
    eventosDe(db, [L.ACAO_BAIXA, L.ACAO_BAIXA_FIM]),
    eventosDe(db, [L.ACAO_ACORDO]),
    atividadesDe(db)
  ]);
  const baixas = {}; L.baixasAtivas(baixasEv).forEach(b => { baixas[b.contato] = b; });
  const acordos = L.acordosAtuais(acordosEv);
  return rows.slice(0, 5000).map(c => {
    const b = baixas[String(c.id)], a = acordos[String(c.id)], t = atv[String(c.id)];
    return { ...c, resultado: t ? t.resultado : null, proxima: t ? t.proxima : null, retorno: t ? t.retorno : null, atividade: t ? t.situacao : null, atividade_em: t ? t.em : null, baixa: b ? { por: L.NOMES[b.por] || b.por, em: b.em, de: b.de, ate: b.ate, re: b.re } : null, acordo_prazo: a ? a.prazo : null, acordo_status: a ? a.status : null };
  });
}

async function listar({ res, db, ator }) {
  const hoje = hojeSP();
  const [lista, fm] = await Promise.all([
    contatosCompletos(db),
    // o que a apuração do módulo de faltas diz de cada falta recente que NÃO é injustificada: A/J/L abonada, AF afastamento,
    // D demitido, T feedback baixado. Quem não está aqui é injustificada (ou não é do módulo: vale o código da planilha).
    db.listar(`fm_faltas?select=re,data,nome,codigo&codigo=in.(A,J,L,AF,D,T)&data=gte.${L.somaDias(hoje, -120)}&order=re.asc,data.asc`)
  ]);
  const codigos = {};
  fm.forEach(f => { codigos[L.reDe(f.re) + "|" + L.primeiroNome(f.nome) + "|" + String(f.data).slice(0, 10)] = f.codigo; });
  return res.status(200).json({ ok: true, rows: lista, codigos, hoje, pode_baixar: L.podeBaixar(ator), resultados: L.RESULTADOS, proximas: L.PROXIMAS, usuario: L.NOMES[ator] || ator, janela_dias: L.JANELA_DIAS });
}

// ── painel: cada pessoa em uma situação (mensagem, aguardando, base, acompanhando) ──
async function painel({ res, db, ator }) {
  const { hoje, r } = await dadosPainel(db);
  // Ponto de Decisão: quem entrou agora fica registrado; quem a coordenação está tratando sai da fila de mensagens do SAC
  try {
    const casos = await sincronizarPD(db, r.pessoas);
    r.pessoas = r.pessoas.filter(p => {
      const c = casos[p.key], tratando = c && c.etapa && c.etapa !== "concluido";
      if (tratando) p.pd = c.etapa;
      if (tratando && (p.situacao === "mensagem" || p.situacao === "aguardando")) { r.resumo[p.situacao]--; return false; }
      return true;
    });
  } catch (e) { console.error("[ligacoes] Ponto de Decisão no painel:", e && e.message); }
  return res.status(200).json({ ok: true, hoje, pode_baixar: L.podeBaixar(ator), prazo_resposta_dias: P.PRAZO_RESPOSTA_DIAS, tentativas_para_base: P.TENTATIVAS_PARA_BASE, ...r });
}
async function dadosPainel(db) {
  const hoje = hojeSP(), desde = L.somaDias(hoje, -105), desdeEnvios = L.somaDias(hoje, -45);
  const [lista, faltas, envEv] = await Promise.all([
    contatosCompletos(db),
    db.listar(`fm_faltas?select=re,data,nome,posto,supervisor,codigo,tipo&data=gte.${desde}&order=re.asc,data.asc`),
    eventosDe(db, [L.ACAO_ZAP_ENVIO], `&criado_em=gte.${desdeEnvios}T00:00:00Z`)
  ]);
  const pastas = await pastasDe(db, faltas);
  const contatos = lista.map(c => ({ ...c, efetivo: L.efetivo(c.resultado) }));
  const envios = envEv.filter(e => e.depois && e.depois.ok === true).map(e => ({ chave: e.chave, data: P.dataSP(e.criado_em) }));
  // telefones que o sistema já tem (base de contatos do ponto): só de quem faltou há pouco ou tem contato
  const res_ = new Set(faltas.filter(f => String(f.data) >= desdeEnvios).map(f => L.reDe(f.re)));
  contatos.forEach(c => { if (c.baixa && c.baixa.re) res_.add(L.reDe(c.baixa.re)); });
  const lista_re = [...res_].filter(r => /^\d{1,15}$/.test(r));
  const telefones = {};
  try {
    for (let i = 0; i < lista_re.length; i += 150) {
      const lote = lista_re.slice(i, i + 150);
      const linhas = await db.listar(`pt_contatos?select=re,telefone_e164,enviavel&re=in.(${lote.join(",")})&order=re.asc`);
      linhas.forEach(l => { const n = l.enviavel ? L.celular(l.telefone_e164) : null; if (n) telefones[L.reDe(l.re)] = n; });
    }
  } catch (e) { console.error("[ligacoes] telefones do cadastro:", e && e.message); }
  return { hoje, r: P.montarPainel({ hoje, faltas, contatos, envios, telefones, pastas }) };
}

async function criar({ res, db, ator, body }) {
  const baixar = body.baixar === true;
  if (baixar && !L.podeBaixar(ator)) return erro(res, 403, "Só a coordenação dá a baixa na cobrança.", "NAO_AUTORIZADO");
  const hoje = hojeSP();
  const s = L.sanitizarContato(body, { completo: true, hoje, motivos: IND.motivosAceitos(await lerMotivos(db)) });
  if (!s.ok) return erro(res, 400, s.erro, "DADOS_INVALIDOS");
  const rs = L.sanitizarResultado(body, hoje);
  if (!rs.ok) return erro(res, 400, rs.erro, "DADOS_INVALIDOS");
  if (baixar && rs.valor && !L.efetivo(rs.valor.resultado)) return erro(res, 422, SO_CONVERSA, "SO_CONVERSA");
  if (body.acordo_prazo && !L.ehData(body.acordo_prazo)) return erro(res, 400, "Prazo do acordo inválido.", "DADOS_INVALIDOS");
  const row = { ...s.row, criado_por: L.NOMES[ator] || ator };
  const criado = ((await fetchContato("POST", "lig_contatos", row)) || [])[0];
  if (!criado) return erro(res, 500, "Não consegui salvar o contato.", "ERRO_BANCO");
  if (body.acordo_prazo) await salvarPrazo(db, ator, criado.id, body.acordo_prazo);
  if (rs.valor) await db.inserir("fm_auditoria", [evento(ator, L.ACAO_RESULTADO, criado.id, null, rs.valor)]);
  const out = { ok: true, row: criado };
  if (baixar) out.baixa = await darBaixa(db, ator, criado, body.re);
  return res.status(200).json(out);
}
// insert/patch com retorno das linhas (o db.inserir do módulo de ponto não devolve nada)
async function fetchContato(metodo, caminho, corpo) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(`${url}/rest/v1/${caminho}`, { method: metodo, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(corpo) });
  if (!r.ok) throw new Error("Supabase " + r.status + ": " + (await r.text().catch(() => "")).slice(0, 200));
  return r.json();
}

async function editar({ res, db, ator, body }) {
  if (!ehId(body.id)) return erro(res, 400, "Campo id é obrigatório.", "SEM_ID");
  const antes = await contatoPorId(db, body.id);
  if (!antes) return erro(res, 404, "Contato não encontrado.", "NAO_ENCONTRADO");
  if ((body.baixar === true || body.baixar === false) && !L.podeBaixar(ator)) return erro(res, 403, "Só a coordenação dá ou desfaz a baixa na cobrança.", "NAO_AUTORIZADO");
  const s = L.sanitizarContato(body, { completo: false, hoje: hojeSP(), motivos: body.motivo ? IND.motivosAceitos(await lerMotivos(db)) : undefined });
  if (!s.ok) return erro(res, 400, s.erro, "DADOS_INVALIDOS");
  const rs = L.sanitizarResultado(body, hojeSP());
  if (!rs.ok) return erro(res, 400, rs.erro, "DADOS_INVALIDOS");
  if (body.baixar === true) {
    const atual = rs.valor ? rs.valor.resultado : ((await atividadesDe(db, `&chave=eq.${body.id}`))[String(body.id)] || {}).resultado;
    if (!L.efetivo(atual)) return erro(res, 422, SO_CONVERSA, "SO_CONVERSA");
  }
  if (body.acordo_prazo && !L.ehData(body.acordo_prazo)) return erro(res, 400, "Prazo do acordo inválido.", "DADOS_INVALIDOS");
  let depois = antes;
  if (Object.keys(s.row).length) {
    const rows = await fetchContato("PATCH", `lig_contatos?id=eq.${body.id}`, s.row);
    depois = (rows && rows[0]) || { ...antes, ...s.row };
    const mudou = {}, era = {};
    Object.keys(s.row).forEach(k => { if (String(antes[k] == null ? "" : antes[k]) !== String(depois[k] == null ? "" : depois[k])) { mudou[k] = depois[k]; era[k] = antes[k]; } });
    if (Object.keys(mudou).length) await db.inserir("fm_auditoria", [evento(ator, L.ACAO_EDITADO, body.id, era, mudou)]);
  }
  if (body.acordo_prazo) await salvarPrazo(db, ator, body.id, body.acordo_prazo);
  if (rs.valor) await db.inserir("fm_auditoria", [evento(ator, L.ACAO_RESULTADO, body.id, null, rs.valor)]);
  const out = { ok: true, row: depois };
  const ativas = L.baixasAtivas(await eventosDe(db, [L.ACAO_BAIXA, L.ACAO_BAIXA_FIM], `&chave=eq.${body.id}`));
  if (body.baixar === false) out.baixa = await desfazerBaixa(db, ator, depois);
  else if (body.baixar === true) out.baixa = await darBaixa(db, ator, depois, body.re);
  else if (ativas.length && s.row.data_contato && s.row.data_contato !== String(antes.data_contato || "").slice(0, 10)) out.baixa = await darBaixa(db, ator, depois, ativas[0].re); // mudou a data do contato: a janela anda junto
  return res.status(200).json(out);
}

async function excluir({ req, res, db, ator, body }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, "Só a coordenação exclui contatos.", "NAO_AUTORIZADO");
  const id = (req.query && req.query.id) || body.id;
  if (!ehId(id)) return erro(res, 400, "Parâmetro id é obrigatório.", "SEM_ID");
  const antes = await contatoPorId(db, id);
  if (!antes) return erro(res, 404, "Contato não encontrado.", "NAO_ENCONTRADO");
  await db.inserir("fm_auditoria", [evento(ator, L.ACAO_EXCLUIDO, id, antes, null)]); // primeiro o registro: se o apagar falhar, nada se perde
  await db.remover(`lig_contatos?id=eq.${id}`);
  const out = { ok: true };
  const b = await desfazerBaixa(db, ator, antes);
  if (b.desfeita) out.baixa = b;
  return res.status(200).json(out);
}

// pasta INSS / Abandono / Demitido: a pessoa sai da fila do SAC (não recebe mais cobrança); pasta null devolve
async function pasta({ res, db, ator, body }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, "Só a coordenação move pessoas para as pastas.", "NAO_AUTORIZADO");
  const lista = Array.isArray(body.pessoas) ? body.pessoas.slice(0, 200) : [];
  const destino = body.pasta == null ? null : String(body.pasta);
  if (destino !== null && !L.PASTAS[destino]) return erro(res, 400, "Pasta inválida.", "PASTA");
  const ok = lista.filter(p => p && /^\d{0,15}\|[^|]{1,60}$/.test(String(p.key || "")));
  if (!ok.length) return erro(res, 400, "Escolha ao menos uma pessoa.", "SEM_PESSOA");
  await db.inserir("fm_auditoria", ok.map(p => evento(ator, L.ACAO_PASTA, p.key, null, { pasta: destino, re: L.reDe(p.re || String(p.key).split("|")[0]), nome: String(p.nome || "").slice(0, 120) })));
  return res.status(200).json({ ok: true, movidas: ok.length, pasta: destino });
}

// ── Black List da coordenação ────────────────────────────────────────────────
// Só lê o histórico (fm_faltas, fm_medidas, lista de ativos): incluir ou retirar não muda nada no RH.
const BL_NAO = "Só a coordenação acessa a Black List.";
const BL_INJUST = ["I", "T"], BL_ABONO = ["A", "J", "L", "AF"];
async function ativosDaUltimaPlanilha(db) {
  const r = await db.obter("dashboard_snapshots?select=ativos:data->ativos&order=created_at.desc&limit=1");
  return (Array.isArray(r) && r[0] && Array.isArray(r[0].ativos) ? r[0].ativos : []).filter(a => a && a.RE != null && a.NOME);
}
const dadosDoAtivo = a => ({ re: L.reDe(a.RE), nome: L.limpa(a.NOME, 120), cargo: L.limpa(a.CARGO, 80), admissao: L.ehData(String(a.ADMISSAO || "").slice(0, 10)) ? String(a.ADMISSAO).slice(0, 10) : "", posto: L.limpa(a.LOCAL || a.TPCLIENTE, 120), supervisor: L.limpa(FR.supervisorAtual(a.AREA) || a.AREA, 80) });
// medidas (sem as canceladas), faltas sem justificativa (I e T), abonadas e os dados atuais de cada pessoa, em ordem de data
async function historicoBL(db, lista, ocorrenciasEv) {
  const res_ = [...new Set(lista.map(p => reNum(p.re)).filter(x => x != null))];
  if (!res_.length) return [];
  const chaves = new Set(lista.map(p => p.chave));
  const [faltas, medidas, ativos, envEv, contatos, geradas] = await Promise.all([
    db.listar(`fm_faltas?select=re,data,nome,codigo,posto,supervisor&re=in.(${res_.join(",")})&order=data.asc`),
    db.listar(`fm_medidas?select=re,data,tipo,grau,dias,fase,motivo_sar2g,motivo,nome&re=in.(${res_.join(",")})&order=data.asc`),
    ativosDaUltimaPlanilha(db),
    eventosDe(db, [L.ACAO_ZAP_ENVIO]).then(l => l.filter(e => chaves.has(String(e.chave)) && e.depois && e.depois.ok === true)),
    contatosCompletos(db),
    require("./_faltas").lerGeradas(db).catch(e => { console.error("[ligacoes] medidas geradas:", e && e.message); return []; })
  ]);
  const hoje = hojeSP();
  const mesma = (x, p) => L.reDe(x.re != null ? x.re : x.RE) === L.reDe(p.re) && (!(x.nome || x.NOME) || L.primeiroNome(x.nome || x.NOME) === L.primeiroNome(p.nome));
  return lista.map(p => {
    const fs = faltas.filter(f => mesma(f, p)), at = ativos.find(a => mesma(a, p)), atual = at ? dadosDoAtivo(at) : null;
    const ultPosto = [...fs].reverse().find(f => f.posto), ultSup = [...fs].reverse().find(f => f.supervisor);
    return {
      chave: p.chave, re: p.re, silhueta: p.silhueta || "", nome: (atual && atual.nome) || p.nome, cargo: (atual && atual.cargo) || p.cargo || "", admissao: (atual && atual.admissao) || p.admissao || "",
      posto: (atual && atual.posto) || (ultPosto && ultPosto.posto) || p.posto || "", ativo: !!atual, obs: p.obs || "",
      supervisor: (atual && atual.supervisor) || (ultSup && FR.supervisorAtual(ultSup.supervisor)) || p.supervisor || "",
      // medida gerada no sistema que a planilha do SAR2G ainda não trouxe
      pendentesSar2g: geradas.filter(g => mesma(g, p) && g.status === "PENDENTE").length,
      incluidoPor: p.incluidoPor, incluidoEm: p.incluidoEm, alteradoPor: p.alteradoPor, alteradoEm: p.alteradoEm, incluidoPorNome: L.NOMES[p.incluidoPor] || p.incluidoPor || "", alteradoPorNome: L.NOMES[p.alteradoPor] || p.alteradoPor || "",
      medidas: medidas.filter(m => mesma(m, p) && !/CANCEL/i.test(String(m.fase || ""))).map(m => ({ data: String(m.data).slice(0, 10), tipo: m.tipo || "", grau: m.grau || "", dias: Number(m.dias) || 0, motivo: m.motivo || m.motivo_sar2g || "" })),
      injustificadas: fs.filter(f => BL_INJUST.includes(f.codigo || "I")).map(f => String(f.data).slice(0, 10)),
      abonadas: fs.filter(f => BL_ABONO.includes(f.codigo)).map(f => [String(f.data).slice(0, 10), f.codigo]),
      deslig: fs.filter(f => f.codigo === "D").map(f => String(f.data).slice(0, 10)),
      semRetorno: P.semRetorno(envEv.filter(e => String(e.chave) === p.chave).map(e => P.dataSP(e.criado_em)).sort(),
        contatos.filter(c => L.norm(c.colaborador) === L.norm(p.nome) || (c.baixa && L.reDe(c.baixa.re) === L.reDe(p.re)))
          .map(c => ({ data_contato: c.data_contato, criado_em: c.criado_em, efetivo: L.efetivo(c.resultado), rot: (L.RESULTADOS[c.resultado] || {}).rot || "" })), hoje),
      // documentos assinados das medidas geradas no sistema (o arquivo abre pela rota medida_assinado do módulo Faltas)
      documentos: geradas.filter(g => mesma(g, p) && g.status !== "CANCELADA" && g.assinado)
        .map(g => ({ chave: g.chave, numero: g.numero, medida: fbRot(g), data: P.dataSP(g.assinado.em || g.geradaEm), arquivo: g.assinado.nome || "", tipo: g.assinado.tipo || "", digital: !!g.assinado.digital })),
      ocorrencias: (ocorrenciasEv || []).filter(e => String(e.chave) === p.chave && e.depois && e.depois.texto)
        .map(e => ({ em: e.criado_em || null, por: L.NOMES[e.ator] || e.ator || "", texto: e.depois.texto }))
    };
  });
}
const fbRot = g => [g.tipo, g.grau && g.grau !== g.tipo ? g.grau : ""].filter(Boolean).join(" ") + (g.dias ? " · " + g.dias + (g.dias === 1 ? " dia" : " dias") : "");
async function blacklist({ req, res, db, ator }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, BL_NAO, "NAO_AUTORIZADO");
  const q = req.query || {};
  if (q.re != null) { // prévia de quem vai ser incluído: o mesmo histórico, sem gravar nada
    const at = (await ativosDaUltimaPlanilha(db)).find(a => L.reDe(a.RE) === L.reDe(q.re) && L.primeiroNome(a.NOME) === L.primeiroNome(q.nome));
    if (!at) return erro(res, 404, "Colaborador não encontrado na lista de ativos.", "NAO_ENCONTRADO");
    const d = dadosDoAtivo(at);
    return res.status(200).json({ ok: true, pessoa: (await historicoBL(db, [{ ...d, chave: d.re + "|" + L.primeiroNome(d.nome) }]))[0] });
  }
  const ev = await eventosDe(db, [L.ACAO_BLACKLIST, L.ACAO_BL_OCORRENCIA]);
  const pessoas = (await historicoBL(db, Object.values(L.blacklistAtual(ev)), ev.filter(e => e.acao === L.ACAO_BL_OCORRENCIA))).sort((a, b) => String(b.incluidoEm || "").localeCompare(String(a.incluidoEm || "")));
  const historico = ev.filter(e => e.depois).map(e => ({ por: L.NOMES[e.ator] || e.ator || "", em: e.criado_em || null, nome: e.depois.nome || "", re: e.depois.re || "",
    tipo: e.acao === L.ACAO_BL_OCORRENCIA ? "ocorrencia" : !e.depois.ativo ? "removeu" : !e.antes ? "incluiu" : e.antes.silhueta !== e.depois.silhueta ? "silhueta" : "editou" })).reverse().slice(0, 200);
  return res.status(200).json({ ok: true, pessoas, historico });
}
async function blacklistBusca({ req, res, db, ator }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, BL_NAO, "NAO_AUTORIZADO");
  const q = L.norm(L.limpa((req.query || {}).q, 80)), qd = q.replace(/\D/g, "").replace(/^0+/, "");
  if (q.length < 2 && !qd) return res.status(200).json({ ok: true, pessoas: [] });
  const pessoas = (await ativosDaUltimaPlanilha(db)).map(dadosDoAtivo)
    .filter(a => (/^\d+$/.test(q) ? a.re.replace(/^0+/, "").startsWith(qd) : L.norm(a.nome).includes(q))).slice(0, 15);
  return res.status(200).json({ ok: true, pessoas });
}
async function blacklistSalvar({ res, db, ator, body }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, BL_NAO, "NAO_AUTORIZADO");
  const atual = L.blacklistAtual(await eventosDe(db, [L.ACAO_BLACKLIST]));
  if (body.chave != null) { // editar a anotação, registrar ocorrência ou retirar
    const p = atual[String(body.chave)];
    if (!p) return erro(res, 404, "Essa pessoa não está na Black List.", "NAO_ENCONTRADO");
    if (body.ocorrencia != null) {
      const texto = L.limpaTexto(body.ocorrencia, 1000);
      if (texto.length < 3) return erro(res, 400, "Escreva a ocorrência.", "DADOS_INVALIDOS");
      await db.inserir("fm_auditoria", [evento(ator, L.ACAO_BL_OCORRENCIA, p.chave, null, { texto, re: p.re, nome: p.nome })]);
      return res.status(200).json({ ok: true });
    }
    const { chave, incluidoPor, incluidoEm, alteradoPor, alteradoEm, ...dados } = p;
    // { obs } troca a anotação; { silhueta: "m"|"f" } corrige a silhueta da ficha (o sistema não tem o sexo: a tela deduz pelo nome)
    if (body.silhueta != null && !["m", "f"].includes(body.silhueta)) return erro(res, 400, "Silhueta inválida.", "DADOS_INVALIDOS");
    const depois = body.remover === true ? { ...dados, ativo: false } : { ...dados, obs: body.obs === undefined ? dados.obs || "" : L.limpaTexto(body.obs, 2000), ...(body.silhueta ? { silhueta: body.silhueta } : {}) };
    await db.inserir("fm_auditoria", [evento(ator, L.ACAO_BLACKLIST, chave, dados, depois)]);
    return res.status(200).json({ ok: true });
  }
  const r = await incluirNaBL(db, ator, body, atual);
  if (r.erro) return erro(res, r.status, r.erro, r.codigo);
  return res.status(200).json({ ok: true, chave: r.chave });
}
// incluir: só quem está na lista de ativos (os dados vêm de lá, não da tela). O Ponto de Decisão usa a mesma inclusão.
async function incluirNaBL(db, ator, body, atual) {
  const re = reNum(body.re), nome1 = L.primeiroNome(body.nome);
  if (re == null || !nome1) return { status: 400, erro: "Escolha o colaborador na busca.", codigo: "DADOS_INVALIDOS" };
  const at = (await ativosDaUltimaPlanilha(db)).find(a => L.reDe(a.RE) === String(re) && L.primeiroNome(a.NOME) === nome1);
  if (!at) return { status: 404, erro: "Colaborador não encontrado na lista de ativos.", codigo: "NAO_ENCONTRADO" };
  const chave = re + "|" + nome1;
  if (atual[chave]) return { status: 409, erro: "Esse colaborador já está na Black List.", codigo: "DUPLICADO", chave };
  await db.inserir("fm_auditoria", [evento(ator, L.ACAO_BLACKLIST, chave, null, { ...dadosDoAtivo(at), obs: L.limpaTexto(body.obs, 2000), ativo: true })]);
  return { chave };
}

// ── Ponto de Decisão (só coordenação) ───────────────────────────────────────
// Regras em _pd_regras.js. Quem o painel do SAC põe em "base" ou quem faltou depois do feedback entra sozinho
// (evento com ator "sistema"), na leitura do painel do SAC ou do próprio Ponto de Decisão.
const PD_NAO = "Só a coordenação acessa o Ponto de Decisão.";
async function sincronizarPD(db, pessoas) {
  const ev = await eventosDe(db, PD.ACOES);
  const novos = PD.entradasNovas(pessoas, PD.casos(ev));
  if (!novos.length) return PD.casos(ev);
  await db.inserir("fm_auditoria", novos.map(n => evento("sistema", PD.ACAO_ETAPA, n.chave, null,
    { para: "novos", de: null, motivo: PD.PORTAS[n.porta], re: n.re, nome: n.nome, entrada: { porta: n.porta, gatilho: n.gatilho, detalhe: n.detalhe } })));
  return PD.casos(await eventosDe(db, PD.ACOES));
}
const pdTipo = e => ({ [PD.ACAO_ETAPA]: "etapa", [PD.ACAO_PENDENTE]: "pendente", [PD.ACAO_CONFIRMACAO]: "confirmacao" })[e.acao] || e.depois.tipo;
const pdTexto = e => e.acao === PD.ACAO_PENDENTE ? (e.depois.para === "blacklist" ? "Inclusão na Black List" : "Demissão") + " aguardando confirmação da " + PD.RESPONSAVEL + ": " + (e.depois.motivo || "") : e.acao === PD.ACAO_CONFIRMACAO ? (e.depois.decisao === "recusar" ? "Recusado: " : "Pedido cancelado: ") + (e.depois.motivo || "")
  : e.acao === PD.ACAO_ETAPA ? e.depois.motivo || "" : e.depois.texto || "";
const pdLinha = c => c.eventos.map(e => ({ em: e.criado_em || null, por: e.ator === "sistema" ? "Sistema" : L.NOMES[e.ator] || e.ator || "",
  tipo: pdTipo(e), para: e.depois.para || null, de: e.depois.de || null, texto: pdTexto(e),
  forma: e.depois.forma || null, data: e.depois.data || null, entrada: e.depois.entrada || null, acordo: e.depois.acordo || null })).reverse();
async function pdPainel({ res, db, ator }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, PD_NAO, "NAO_AUTORIZADO");
  const hoje = hojeSP(), { r } = await dadosPainel(db);
  const casos = Object.values(await sincronizarPD(db, r.pessoas)).filter(c => c.etapa);
  const feriados = new Set(FR.comFeriadosNacionais((await db.listar("fm_feriados?select=data")).map(f => f.data), hoje));
  const ativos = (await ativosDaUltimaPlanilha(db)).map(dadosDoAtivo);
  const emCaso = new Set(casos.map(c => c.chave));
  const exp = ativos.map(a => ({ ...a, chave: PD.chaveDe(a.re, a.nome), experiencia: PD.experiencia(a.admissao, hoje) })).filter(a => a.experiencia && !emCaso.has(a.chave));
  const [hist, blEv] = await Promise.all([historicoBL(db, [...casos, ...exp]), eventosDe(db, [L.ACAO_BLACKLIST])]);
  const porChave = {}; hist.forEach(h => { porChave[h.chave] = h; });
  const naBL = L.blacklistAtual(blEv), temAtivos = ativos.length > 0;
  const pessoas = casos.map(c => {
    const h = porChave[c.chave] || {}, av = PD.avaliar(c, h, hoje, temAtivos), x = PD.experiencia(h.admissao, hoje);
    if (x && x.janela) av.pedidos.push("Experiência vence em " + x.faltam + (x.faltam === 1 ? " dia" : " dias"));
    const g = PD.gestao(c, av, hoje, feriados);
    if (g.pendente_confirmacao) g.pendente_confirmacao.por = L.NOMES[g.pendente_confirmacao.por] || g.pendente_confirmacao.por;
    if (g.atraso_dias) av.pedidos.push("Atrasado há " + g.atraso_dias + (g.atraso_dias === 1 ? " dia útil" : " dias úteis"));
    if (g.rh_sem_baixa_dias) av.pedidos.push("Sem baixa no RH há " + g.rh_sem_baixa_dias + " dias úteis");
    if (g.pendente_confirmacao) av.pedidos.push((g.pendente_confirmacao.para === "blacklist" ? "Inclusão na Black List" : "Demissão") + " aguardando confirmação da " + PD.RESPONSAVEL);
    return { ...h, chave: c.chave, re: c.re, nome: h.nome || c.nome, etapa: av.etapa, etapa_registrada: c.etapa, desde: c.desde, por: L.NOMES[c.por] || (c.por === "sistema" ? "Sistema" : c.por), motivo: c.motivo,
      entrada: c.entrada || null, anteriores: Math.max(0, c.ciclos - 1), experiencia: x, na_blacklist: !!naBL[c.chave], linha: pdLinha(c), ...av, ...g };
  });
  const pessoasOrd = PD.atrasadosPrimeiro(pessoas);
  const experiencia = exp.map(a => {
    const h = porChave[a.chave] || {}, desde = a.experiencia.admissao;
    const faltas = (h.injustificadas || []).filter(d => d >= desde), medidas = (h.medidas || []).filter(m => m.data >= desde);
    return { ...h, ...a, faltas, medidas, sinal: faltas.length + medidas.length > 0, pedidos: a.experiencia.janela && faltas.length + medidas.length ? ["Experiência vence em " + a.experiencia.faltam + (a.experiencia.faltam === 1 ? " dia" : " dias")] : [] };
  }).sort((a, b) => Number(b.sinal) - Number(a.sinal) || a.experiencia.proximo.localeCompare(b.experiencia.proximo));
  const numeros = PD.numeros(casos.map(c => ({ ...c, admissao: (porChave[c.chave] || {}).admissao })));
  const resumo = { atrasados: pessoas.filter(p => p.atraso_dias > 0).length, aguardando_confirmacao: pessoas.filter(p => p.pendente_confirmacao).length, rh_sem_baixa: pessoas.filter(p => p.rh_sem_baixa_dias != null).length };
  const enviados = new Set((await eventosDe(db, [PD.ACAO_AVISO])).map(e => String(e.chave)));
  return res.status(200).json({ ok: true, hoje, eu: { login: ator, nome: L.NOMES[ator] || ator, responsavel: ator === PD.LOGIN_RESPONSAVEL }, pessoas: pessoasOrd, experiencia, numeros, resumo, resultados: PD.resultados(pessoas), avisos_pendentes: PD.avisos(pessoas, experiencia, enviados),
    etapas: PD.ETAPAS, portas: PD.PORTAS, prazo_acordo_dias: PD.PRAZO_ACORDO_DIAS });
}
// ── Excel conectado do Ponto de Decisão ──────────────────────────────────────
// Mesmo mecanismo do Faltas x Medidas (api/_faltas.js): a chave é um token de escopo "xlpd" que vale 90 dias,
// só abre pd_planilha e deixa de valer quando a coordenação cancela as chaves (corte de data na fm_auditoria).
// Quem lê é o dono da chave: se ele perder o acesso ao Ponto de Decisão, o arquivo para de atualizar.
const DIAS_CHAVE_XL = 90, ACAO_PD_XL_CHAVE = "PD_XL_CHAVE", ACAO_PD_XL_REVOGAR = "PD_XL_REVOGAR";
async function pdChaveValida(req, db) {
  const secret = process.env.AUTH_SECRET;
  const p = secret ? _auth.verify(_auth.tokenFrom(req) || String((req.query && req.query.k) || ""), secret) : null;
  if (!p || !p.s) return true; // sessão normal (a tela gera o arquivo); a assinatura já foi conferida no handler
  if (p.s !== "xlpd") return false;
  const [corte] = await db.obter(`fm_auditoria?select=criado_em&entidade=eq.${L.ENTIDADE}&acao=eq.${ACAO_PD_XL_REVOGAR}&order=criado_em.desc,id.desc&limit=1`);
  return !(corte && Date.parse(corte.criado_em) > Number(p.i || 0));
}
async function pdPlanilha({ req, res, db, ator }) {
  if (!(await pdChaveValida(req, db))) return erro(res, 401, "Chave do Excel inválida, vencida ou cancelada. Gere o arquivo de novo no Ponto de Decisão.", "CHAVE_INVALIDA");
  // lê o mesmo GET ?acao=pd da tela (mesmas contas e a mesma permissão)
  const cap = { codigo: 200, corpo: null, status(c) { this.codigo = c; return this; }, json(o) { this.corpo = o; return this; } };
  await pdPainel({ db, ator, res: cap });
  if (cap.codigo !== 200) return res.status(cap.codigo).json(cap.corpo);
  const q = req.query || {}, d = PDX.montar(cap.corpo, q.sup);
  if (String(q.formato || "").toLowerCase() === "json") return res.status(200).json({ ok: true, ...d });
  const t = d.tabelas[String(q.tabela || "casos")];
  if (!t) return erro(res, 400, "Tabela desconhecida.", "TABELA_DESCONHECIDA");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).send(PDX.html(t, "Ponto de Decisão"));
}
async function pdChaveExcel({ res, db, ator }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, PD_NAO, "NAO_AUTORIZADO");
  const secret = process.env.AUTH_SECRET;
  if (!secret) return erro(res, 400, "O login por token não está ativo; não há como emitir a chave do Excel.", "SEM_SEGREDO");
  const agora = Date.now(), jti = require("crypto").randomBytes(6).toString("hex");
  const chave = _auth.sign(ator, secret, DIAS_CHAVE_XL * 24, { s: "xlpd", i: agora, j: jti });
  const validaAte = new Date(agora + DIAS_CHAVE_XL * 86400000).toISOString();
  await db.inserir("fm_auditoria", [evento(ator, ACAO_PD_XL_CHAVE, jti, null, { validaAte })]);
  return res.status(200).json({ ok: true, chave, validaAte, dias: DIAS_CHAVE_XL });
}
// cancelar todas: só a coordenação (no Faltas x Medidas, só os aprovadores; aqui quem usa o Ponto de Decisão já é a coordenação)
async function pdRevogarExcel({ res, db, ator }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, PD_NAO, "NAO_AUTORIZADO");
  await db.inserir("fm_auditoria", [evento(ator, ACAO_PD_XL_REVOGAR, "todas")]);
  return res.status(200).json({ ok: true });
}
// { chave, para, motivo, combinado?, prazo?, revisao?, nao_recontratar? } · quem ainda não está: { re, nome, ... } (só Alerta, Desligados, Black List)
async function pdMover({ res, db, ator, body }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, PD_NAO, "NAO_AUTORIZADO");
  const hoje = hojeSP(), casos = PD.casos(await eventosDe(db, PD.ACOES));
  let caso = body.chave != null ? casos[String(body.chave)] : null;
  if (body.chave != null && !caso) return erro(res, 404, "Essa pessoa não está no Ponto de Decisão.", "NAO_ENCONTRADO");
  let re = caso ? caso.re : null, nome = caso ? caso.nome : "";
  if (!caso) {
    const at = (await ativosDaUltimaPlanilha(db)).find(a => L.reDe(a.RE) === String(reNum(body.re)) && L.primeiroNome(a.NOME) === L.primeiroNome(body.nome));
    if (!at) return erro(res, 404, "Colaborador não encontrado na lista de ativos.", "NAO_ENCONTRADO");
    re = L.reDe(at.RE); nome = L.limpa(at.NOME, 120); caso = casos[PD.chaveDe(re, nome)] || null;
  }
  const v = PD.validarMovimento(caso, null, body, hoje);
  if (v.erro) return erro(res, 400, v.erro, "DADOS_INVALIDOS");
  const chave = PD.chaveDe(re, nome), sensivel = PD.DECISOES_SENSIVEIS.includes(v.depois.para);
  if (caso && caso.pendente && ator !== PD.LOGIN_RESPONSAVEL) return erro(res, 409, "Já existe um pedido de demissão ou de Black List esperando a confirmação da " + PD.RESPONSAVEL + ". Cancele-o antes de decidir de novo.", "PENDENTE");
  // Demitir e Black List por quem não é a responsável: segunda aprovação. A pessoa não muda de etapa até a confirmação.
  if (sensivel && ator !== PD.LOGIN_RESPONSAVEL) {
    const evs = [];
    // quem ainda não está no Ponto de Decisão entra em Novos casos para a pendência aparecer na fila
    if (!caso || !caso.etapa) evs.push(evento("sistema", PD.ACAO_ETAPA, chave, null, { para: "novos", de: null, motivo: "Decisão aguardando confirmação da " + PD.RESPONSAVEL, re, nome, entrada: { porta: "sem_retorno", gatilho: hoje, detalhe: { manual: true } } }));
    evs.push(evento(ator, PD.ACAO_PENDENTE, chave, null, { para: v.depois.para, motivo: v.depois.motivo, nao_recontratar: !!(v.depois.desligado && v.depois.desligado.nao_recontratar), re, nome }));
    await db.inserir("fm_auditoria", evs);
    return res.status(200).json({ ok: true, chave, pendente: true, etapa: caso && caso.etapa || "novos" });
  }
  const r = await aplicarMovimento(db, ator, caso, chave, re, nome, v.depois);
  if (r.erro) return erro(res, r.status, r.erro, r.codigo);
  return res.status(200).json({ ok: true, chave, etapa: v.depois.para });
}
// grava a mudança de etapa (e a Black List, quando é o caso). Usada na decisão direta e na confirmação.
async function aplicarMovimento(db, ator, caso, chave, re, nome, depois) {
  if (depois.para === "blacklist") {
    const b = await incluirNaBL(db, ator, { re, nome, obs: depois.motivo }, L.blacklistAtual(await eventosDe(db, [L.ACAO_BLACKLIST])));
    if (b.erro && b.codigo !== "DUPLICADO") return b;
  }
  // enviado à mão pelo card "Não responderam": abre um caso novo, como a entrada automática
  if (depois.para === "novos" && (!caso || !caso.etapa || caso.etapa === "concluido")) depois.entrada = { porta: "sem_retorno", gatilho: hojeSP(), detalhe: { manual: true } };
  await db.inserir("fm_auditoria", [evento(ator, PD.ACAO_ETAPA, chave, null, { ...depois, re, nome })]);
  return {};
}
// { chave, decisao: confirmar|recusar|cancelar, motivo? } · confirmar e recusar só da responsável (a decisão dela vale na hora);
// cancelar só de quem pediu. Recusar exige o motivo e mantém a etapa.
async function pdConfirmar({ res, db, ator, body }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, PD_NAO, "NAO_AUTORIZADO");
  const caso = PD.casos(await eventosDe(db, PD.ACOES))[String(body.chave || "")];
  if (!caso) return erro(res, 404, "Essa pessoa não está no Ponto de Decisão.", "NAO_ENCONTRADO");
  const pend = caso.pendente, decisao = String(body.decisao || "");
  if (!["confirmar", "recusar", "cancelar"].includes(decisao)) return erro(res, 400, "Escolha confirmar, recusar ou cancelar.", "DADOS_INVALIDOS");
  if (!pend) return erro(res, 409, "Não há decisão aguardando confirmação para essa pessoa.", "SEM_PENDENCIA");
  if (decisao === "cancelar") {
    if (ator !== pend.por) return erro(res, 403, "Só quem fez o pedido pode cancelá-lo.", "NAO_AUTORIZADO");
    await db.inserir("fm_auditoria", [evento(ator, PD.ACAO_CONFIRMACAO, caso.chave, null, { decisao, motivo: "Pedido cancelado por quem fez", re: caso.re, nome: caso.nome })]);
    return res.status(200).json({ ok: true, chave: caso.chave, etapa: caso.etapa });
  }
  if (ator !== PD.LOGIN_RESPONSAVEL) return erro(res, 403, "Só a " + PD.RESPONSAVEL + " confirma ou recusa essa decisão.", "NAO_AUTORIZADO");
  if (decisao === "recusar") {
    const motivo = L.limpaTexto(body.motivo, 1000);
    if (motivo.length < PD.MIN_MOTIVO) return erro(res, 400, "Escreva o motivo da recusa (pelo menos " + PD.MIN_MOTIVO + " letras).", "DADOS_INVALIDOS");
    await db.inserir("fm_auditoria", [evento(ator, PD.ACAO_CONFIRMACAO, caso.chave, null, { decisao, motivo, re: caso.re, nome: caso.nome })]);
    return res.status(200).json({ ok: true, chave: caso.chave, etapa: caso.etapa });
  }
  const v = PD.validarMovimento(caso, null, { para: pend.para, motivo: pend.motivo, nao_recontratar: pend.nao_recontratar }, hojeSP());
  if (v.erro) return erro(res, 400, v.erro, "DADOS_INVALIDOS");
  const r = await aplicarMovimento(db, ator, caso, caso.chave, caso.re, caso.nome, { ...v.depois, pedido_por: pend.por });
  if (r.erro) return erro(res, r.status, r.erro, r.codigo);
  return res.status(200).json({ ok: true, chave: caso.chave, etapa: v.depois.para });
}
// { id } · a tela do computador do SAC avisa que mandou o aviso pelo WhatsApp: ele não é gerado de novo
async function pdAvisoEnviado({ res, db, ator, body }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, PD_NAO, "NAO_AUTORIZADO");
  const id = String(body.id || "");
  if (!/^(atraso|fim_periodo)\|[^|]{1,20}\|[^|]{1,80}\|\d{4}-\d{2}-\d{2}$/.test(id)) return erro(res, 400, "Aviso inválido.", "DADOS_INVALIDOS");
  if (!(await eventosDe(db, [PD.ACAO_AVISO], `&chave=eq.${enc(id)}`)).length) await db.inserir("fm_auditoria", [evento(ator, PD.ACAO_AVISO, id, null, { enviado: true })]);
  return res.status(200).json({ ok: true });
}
// { chave, tipo: convocacao|nao_compareceu|conversa|ocorrencia, texto?, forma?, data? }
async function pdRegistro({ res, db, ator, body }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, PD_NAO, "NAO_AUTORIZADO");
  const caso = PD.casos(await eventosDe(db, PD.ACOES))[String(body.chave || "")];
  const v = PD.validarRegistro(caso, body, hojeSP());
  if (v.erro) return erro(res, caso ? 400 : 404, v.erro, caso ? "DADOS_INVALIDOS" : "NAO_ENCONTRADO");
  const evs = [evento(ator, PD.ACAO_REGISTRO, caso.chave, null, { ...v.depois, re: caso.re, nome: caso.nome })];
  // marcar a conversa de um caso novo leva para Chamados para conversar
  if (v.depois.tipo === "convocacao" && caso.etapa === "novos") evs.push(evento(ator, PD.ACAO_ETAPA, caso.chave, null, { para: "convocacao", de: "novos", motivo: "Conversa marcada: " + (PD.FORMAS[v.depois.forma] || "") + " em " + v.depois.data, re: caso.re, nome: caso.nome }));
  await db.inserir("fm_auditoria", evs);
  return res.status(200).json({ ok: true });
}

async function baixa({ res, db, ator, body }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, "Só a coordenação dá ou desfaz a baixa na cobrança.", "NAO_AUTORIZADO");
  if (!ehId(body.id)) return erro(res, 400, "Campo id é obrigatório.", "SEM_ID");
  const c = await contatoPorId(db, body.id);
  if (!c) return erro(res, 404, "Contato não encontrado.", "NAO_ENCONTRADO");
  if (body.baixar !== false && !L.efetivo(((await atividadesDe(db, `&chave=eq.${body.id}`))[String(body.id)] || {}).resultado)) return erro(res, 422, SO_CONVERSA, "SO_CONVERSA");
  const r = body.baixar === false ? await desfazerBaixa(db, ator, c) : await darBaixa(db, ator, c, body.re);
  if (!r.ok) return erro(res, 422, r.motivo, "SEM_RE");
  return res.status(200).json({ ok: true, baixa: r });
}

async function acordo({ res, db, ator, body }) {
  if (!ehId(body.id)) return erro(res, 400, "Campo id é obrigatório.", "SEM_ID");
  if (!["cumprido", "descumprido"].includes(body.status)) return erro(res, 400, "Status inválido.", "DADOS_INVALIDOS");
  if (body.status === "descumprido" && !L.podeBaixar(ator)) return erro(res, 403, "Só a coordenação registra o descumprimento (as faltas voltam à cobrança).", "NAO_AUTORIZADO");
  const c = await contatoPorId(db, body.id);
  if (!c) return erro(res, 404, "Contato não encontrado.", "NAO_ENCONTRADO");
  const atual = L.acordosAtuais(await eventosDe(db, [L.ACAO_ACORDO], `&chave=eq.${body.id}`))[String(body.id)];
  if (!atual) return erro(res, 404, "Este contato não tem prazo de acordo.", "SEM_ACORDO");
  await salvarPrazo(db, ator, body.id, atual.prazo, body.status);
  const out = { ok: true };
  if (body.status === "descumprido") out.baixa = await desfazerBaixa(db, ator, c); // não cumpriu: as faltas voltam à cobrança
  return res.status(200).json(out);
}

// ── próxima ação: concluir, cancelar ou reagendar ─────────────────────────
async function atividade({ res, db, ator, body }) {
  if (!ehId(body.id)) return erro(res, 400, "Campo id é obrigatório.", "SEM_ID");
  const op = String(body.op || "");
  if (!["concluir", "cancelar", "reagendar"].includes(op)) return erro(res, 400, "Operação inválida.", "DADOS_INVALIDOS");
  const hoje = hojeSP();
  if (op === "reagendar" && (!L.ehData(body.data) || body.data < hoje || body.data > L.somaDias(hoje, 90))) return erro(res, 400, "Escolha uma data a partir de hoje (até 90 dias).", "DADOS_INVALIDOS");
  if (!(await contatoPorId(db, body.id))) return erro(res, 404, "Contato não encontrado.", "NAO_ENCONTRADO");
  const atual = (await atividadesDe(db, `&chave=eq.${body.id}`))[String(body.id)];
  if (!atual || !atual.proxima) return erro(res, 404, "Este contato não tem próxima ação.", "SEM_ATIVIDADE");
  await db.inserir("fm_auditoria", [evento(ator, L.ACAO_ATIVIDADE, body.id, { situacao: atual.situacao, retorno: atual.retorno }, { op, data: op === "reagendar" ? body.data : null })]);
  return res.status(200).json({ ok: true });
}

// ── pasta "Sem posicionamento" ──────────────────────────────────────────────
async function semRetorno({ res, db }) {
  const hoje = hojeSP(), desde = L.somaDias(hoje, -L.JANELA_DIAS);
  const [faltas, contatosLidos, envios, atv] = await Promise.all([
    db.listar(`fm_faltas?select=re,data,nome,posto,supervisor,tipo&codigo=eq.I&data=gte.${desde}&order=re.asc,data.asc`).then(l => l.filter(f => f.tipo !== "HISTORICO")),
    db.listar("lig_contatos?select=id,colaborador,data_contato,criado_em&order=id.asc"),
    eventosDe(db, [L.ACAO_ZAP_ENVIO], `&criado_em=gte.${desde}T00:00:00Z`),
    atividadesDe(db)
  ]);
  const contatos = contatosLidos.map(c => ({ ...c, efetivo: L.efetivo((atv[String(c.id)] || {}).resultado) }));
  return res.status(200).json({ ok: true, hoje, desde, minimo: L.MIN_FALTAS_SEM_RETORNO, pessoas: L.semPosicionamento(faltas, contatos, envios) });
}

// ── motivos de falta ────────────────────────────────────────────────────────
async function lerMotivos(db) { return IND.motivosAtuais(await eventosDe(db, [IND.ACAO_MOTIVO])); }
async function motivos({ res, db, ator }) {
  const lista = await lerMotivos(db);
  return res.status(200).json({ ok: true, motivos: lista.map(m => ({ chave: m.chave, nome: m.nome, ativo: m.ativo, padrao: m.padrao, antigos: m.antigos })), pode_editar: L.podeBaixar(ator) });
}
async function motivo({ res, db, ator, body }) {
  const lista = await lerMotivos(db);
  if (body.chave) {
    if (!L.podeBaixar(ator)) return erro(res, 403, "Só a coordenação renomeia ou desativa motivos.", "NAO_AUTORIZADO");
    const m = lista.find(x => x.chave === String(body.chave));
    if (!m) return erro(res, 404, "Motivo não encontrado.", "NAO_ENCONTRADO");
    let nome = m.nome;
    if (body.nome !== undefined && L.limpa(body.nome, 40) !== m.nome) {
      const v = IND.validarNovoMotivo(body.nome, lista.filter(x => x.chave !== m.chave));
      if (!v.ok) return erro(res, 400, v.erro, "DADOS_INVALIDOS");
      nome = v.nome;
    }
    const ativo = body.ativo === undefined ? m.ativo : body.ativo !== false;
    await db.inserir("fm_auditoria", [evento(ator, IND.ACAO_MOTIVO, m.chave, { nome: m.nome, ativo: m.ativo }, { nome, ativo })]);
    return res.status(200).json({ ok: true, motivo: { chave: m.chave, nome, ativo } });
  }
  const v = IND.validarNovoMotivo(body.nome, lista);
  if (!v.ok) return erro(res, 400, v.erro, "DADOS_INVALIDOS");
  await db.inserir("fm_auditoria", [evento(ator, IND.ACAO_MOTIVO, v.chave, null, { nome: v.nome, ativo: true })]);
  return res.status(200).json({ ok: true, motivo: { chave: v.chave, nome: v.nome, ativo: true, padrao: false } });
}

// ── indicadores: topo da tela e aba Desempenho ─────────────────────────────
async function indicadores({ res, db }) {
  const hoje = hojeSP(), desde = L.somaDias(hoje, -IND.DIAS_INDICADORES);
  const [todas, lista, mot, envEv] = await Promise.all([
    db.listar(`fm_faltas?select=re,data,nome,posto,supervisor,codigo,tipo,cargo&data=gte.${desde}&order=data.asc,re.asc`),
    contatosCompletos(db),
    lerMotivos(db),
    eventosDe(db, [L.ACAO_ZAP_ENVIO], `&criado_em=gte.${desde}T00:00:00Z`)
  ]);
  // quem está numa pasta (INSS, Abandono, Demitido) fica fora dos números e das listas; a identificação automática
  // olha a mesma janela do painel (105 dias), para não apagar dos números do ano quem saiu há muito tempo
  const corte = L.somaDias(hoje, -105);
  const pastas = await pastasDe(db, todas.filter(f => String(f.data).slice(0, 10) >= corte)), naPasta = Object.values(pastas);
  const faltas = todas.filter(f => !pastas[L.reDe(f.re) + "|" + L.primeiroNome(f.nome)]);
  const contatos = lista.filter(c => !naPasta.some(x => L.norm(x.nome) === L.norm(c.colaborador) || (c.baixa && c.baixa.re && x.re && L.reDe(c.baixa.re) === L.reDe(x.re))))
    .map(c => ({ ...c, efetivo: L.efetivo(c.resultado) }));
  const envios = envEv.filter(e => e.depois && e.depois.ok === true).map(e => ({ chave: e.chave, data: P.dataSP(e.criado_em) }));
  return res.status(200).json({ ok: true, prazo_resposta_dias: P.PRAZO_RESPOSTA_DIAS, ...IND.montarIndicadores({ hoje, faltas, contatos, motivos: mot, turnoDe: FR.turnoDoSupervisor, envios }) });
}

// ── histórico geral de qualquer colaborador (mesmo sem feedback) ───────────
async function colaborador({ req, res, db }) {
  const q = req.query || {}, hoje = hojeSP(), desde = L.somaDias(hoje, -IND.DIAS_INDICADORES);
  const re = reNum(q.re), nome = L.limpa(q.nome, 120);
  if (re == null && !nome) return erro(res, 400, "Informe o RE ou o nome.", "DADOS_INVALIDOS");
  const faltas = await db.listar(`fm_faltas?select=re,data,nome,posto,supervisor,codigo,tipo&${re != null ? "re=eq." + re : "nome=eq." + enc(nome)}&data=gte.${desde}&order=data.asc`);
  const nome1 = L.primeiroNome(nome || (faltas[0] && faltas[0].nome) || "");
  const minhas = faltas.filter(f => !nome1 || L.primeiroNome(f.nome) === nome1);
  const nomeCompleto = (minhas[minhas.length - 1] && minhas[minhas.length - 1].nome) || nome;
  if (!nomeCompleto) return erro(res, 404, "Colaborador não encontrado.", "NAO_ENCONTRADO");
  const chave = (re != null ? re : (minhas[0] ? L.reDe(minhas[0].re) : "0")) + "|" + L.primeiroNome(nomeCompleto);
  const [todos, envEv] = await Promise.all([contatosCompletos(db), eventosDe(db, [L.ACAO_ZAP_ENVIO], `&chave=eq.${enc(chave)}`)]);
  const contatos = todos.filter(c => L.norm(c.colaborador) === L.norm(nomeCompleto) || (re != null && c.baixa && Number(c.baixa.re) === re)).map(c => ({ ...c, efetivo: L.efetivo(c.resultado) }));
  const envios = envEv.filter(e => e.depois && e.depois.ok === true).map(e => ({ chave: e.chave, data: P.dataSP(e.criado_em) }));
  let telefone = "";
  if (re != null) {
    try { const [t] = await db.obter(`pt_contatos?select=telefone_e164,enviavel&re=eq.${re}&limit=1`); telefone = t && t.enviavel ? (L.celular(t.telefone_e164) || "") : ""; } catch (e) { /* sem telefone */ }
  }
  const r = P.montarPainel({ hoje, faltas: minhas, contatos, envios, telefones: re != null ? { [String(re)]: telefone } : {}, diasHist: IND.DIAS_INDICADORES });
  let p = r.pessoas.find(x => L.primeiroNome(x.nome) === L.primeiroNome(nomeCompleto)) || null;
  if (!p) { // sem pendência e sem acompanhamento: só o histórico
    const u = minhas[minhas.length - 1] || {};
    p = { key: chave, re: re != null ? String(re) : L.reDe(u.re), nome: nomeCompleto, posto: u.posto || (contatos[0] && contatos[0].posto) || "", supervisor: u.supervisor || (contatos[0] && contatos[0].supervisor) || "", telefone,
      hist: minhas.map(f => [String(f.data).slice(0, 10), f.codigo || "I"]), envios: envios.map(e => e.data).sort(), situacao: "sem", faltas: [] };
  } else p.hist = minhas.map(f => [String(f.data).slice(0, 10), f.codigo || "I"]); // o histórico inteiro, não só a janela do painel
  if (!p.acomp) p.fb_fim = resultadoUltimoFeedback(minhas, contatos, hoje); // feedback com mais de 30 dias: o mesmo resultado do Desempenho
  return res.status(200).json({ ok: true, hoje, pessoa: p });
}

// Resultado do último feedback efetivo pela regra única (P.antesDepois); null sem feedback ou se foi desligado depois dele.
function resultadoUltimoFeedback(faltas, contatos, hoje) {
  const dc = contatos.filter(c => c.efetivo).map(P.dataDoContato).filter(Boolean).sort().pop();
  if (!dc || faltas.some(f => f.codigo === "D" && String(f.data).slice(0, 10) >= dc)) return null;
  const ad = P.antesDepois(faltas.filter(f => P.conta(f.codigo || "I")).map(f => f.data), dc, hoje);
  return { data: dc, antes: ad.antes, depois: ad.depois, dias: ad.dias, veredito: ad.veredito };
}

// ── WhatsApp do SAC ─────────────────────────────────────────────────────────
async function zapModelo({ req, res, db, ator, body }) {
  if (req.method === "POST") {
    if (!L.podeBaixar(ator)) return erro(res, 403, "Só a coordenação edita a mensagem padrão.", "NAO_AUTORIZADO");
    const texto = String(body.texto == null ? "" : body.texto).replace(/\r/g, "").trim();
    if (texto.length < 10 || texto.length > 1000) return erro(res, 400, "A mensagem padrão precisa ter de 10 a 1000 caracteres.", "DADOS_INVALIDOS");
    await db.inserir("fm_auditoria", [evento(ator, L.ACAO_ZAP_MODELO, "modelo", null, { texto })]);
    return res.status(200).json({ ok: true, texto });
  }
  const [e] = await db.obter(`fm_auditoria?select=depois&entidade=eq.${L.ENTIDADE}&acao=eq.${L.ACAO_ZAP_MODELO}&chave=eq.modelo&order=id.desc&limit=1`);
  return res.status(200).json({ ok: true, texto: (e && e.depois && e.depois.texto) || L.MODELO_PADRAO, padrao: !(e && e.depois && e.depois.texto), pode_editar: L.podeBaixar(ator) });
}
// Confere telefone, foto e limites. Devolve os dados validados, ou null depois de já ter respondido o erro.
async function validarEnvioZap({ res, db, body }) {
  const falha = (...a) => { erro(res, ...a); return null; };
  const texto = String(body.texto == null ? "" : body.texto).replace(/\r/g, "").trim();
  const img = body.imagem && typeof body.imagem === "object" ? body.imagem : null;
  if (!texto && !img) return falha(400, "Escreva a mensagem ou anexe uma foto.", "DADOS_INVALIDOS");
  if (texto.length > 1000) return falha(400, "Mensagem longa demais (máximo 1000 caracteres).", "DADOS_INVALIDOS");
  const numero = L.celular(body.telefone);
  if (!numero) return falha(422, "O telefone não é um celular válido (DDD + 9 dígitos).", "TELEFONE_INVALIDO");
  let imagem = null;
  if (img) {
    const b64 = String(img.base64 || "").replace(/^data:[^,]*,/, "");
    if (!TIPOS_IMAGEM.includes(img.mimetype)) return falha(400, "A foto precisa ser JPG, PNG ou WebP.", "DADOS_INVALIDOS");
    if (!/^[A-Za-z0-9+/=]+$/.test(b64) || b64.length < 100) return falha(400, "Foto inválida.", "DADOS_INVALIDOS");
    if (b64.length > MAX_IMAGEM_B64) return falha(413, "Foto grande demais (máximo ~2,5 MB).", "IMAGEM_GRANDE");
    imagem = { base64: b64, mimetype: img.mimetype, nome: L.limpa(img.nome, 80) || "foto" };
  }
  const nome = L.limpa(body.colaborador, 120);
  if (!nome) return falha(400, "Informe o colaborador.", "DADOS_INVALIDOS");
  const r0 = await resolverRE(db, nome, body.re);
  const chave = (r0.erro ? "0" : r0.re) + "|" + L.primeiroNome(nome);
  // Não vira disparo em massa: poucas mensagens por pessoa e um intervalo mínimo (o serviço também enfileira e espaça tudo)
  const hoje = hojeSP();
  const doDia = (await eventosDe(db, [L.ACAO_ZAP_ENVIO], `&chave=eq.${enc(chave)}&criado_em=gte.${hoje}T03:00:00Z`)).filter(e => e.depois && e.depois.ok === true);
  if (doDia.length >= MAX_ENVIOS_DIA_POR_PESSOA) return falha(429, "Já foram enviadas " + MAX_ENVIOS_DIA_POR_PESSOA + " mensagens para essa pessoa hoje.", "LIMITE_DIA");
  const ultimo = doDia[doDia.length - 1];
  if (ultimo && Date.now() - new Date(ultimo.criado_em).getTime() < MIN_SEGUNDOS_ENTRE_ENVIOS * 1000) return falha(429, "Aguarde um minuto antes de enviar outra mensagem para essa pessoa.", "INTERVALO");
  return { numero, chave, final: numero.slice(-4), tamanho: texto.length, comFoto: !!imagem, texto, imagem };
}
const VIVO_MS = 45000; // o programa do SAC atualiza o estado a cada 15 s; sem sinal há mais que isso, está desligado
const ZAP_OFF = "O programa do WhatsApp do SAC não está ligado no computador da empresa.";
async function estadoZap(db) {
  const [e] = await db.obter(`fm_auditoria?select=depois&entidade=eq.${L.ENTIDADE}&acao=eq.${L.ACAO_ZAP_ESTADO}&chave=eq.estado&order=id.desc&limit=1`);
  const d = e && e.depois;
  return d && Date.now() - new Date(d.vivo).getTime() < VIVO_MS ? d : null;
}
async function zapEstado({ res, db, ator }) {
  const d = await estadoZap(db), pode = L.podeBaixar(ator);
  if (!d) return res.status(200).json({ ok: false, configurado: false, motivo: ZAP_OFF, pode_conectar: pode });
  return res.status(200).json({ ok: true, configurado: true, state: d.state, numero: d.numero || null, qr: d.qr || null, desde: d.desde || null, pode_conectar: pode });
}
async function zapComando({ res, db, ator, body }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, "Só a coordenação conecta ou desconecta o WhatsApp.", "NAO_AUTORIZADO");
  const acao = String(body.acao || "");
  if (acao !== "connect" && acao !== "logout") return erro(res, 400, "Comando inválido.", "DADOS_INVALIDOS");
  if (!(await estadoZap(db))) return erro(res, 503, ZAP_OFF, "ZAP_DESLIGADO");
  await db.inserir("fm_auditoria", [evento(ator, L.ACAO_ZAP_COMANDO, acao, null, { pendente: true })]);
  return res.status(200).json({ ok: true });
}
// Aviso do Ponto de Decisão para a Jussilene: número fixo no servidor, só a coordenação, texto curto; o aviso só é dado como enviado depois do resultado
const PD_AVISO_NUMERO = "5519981661320";
async function zapAviso({ res, db, ator, body }) {
  if (!L.podeBaixar(ator)) return erro(res, 403, PD_NAO, "NAO_AUTORIZADO");
  const texto = String(body.texto == null ? "" : body.texto).replace(/\r/g, "").trim();
  if (!/^(atraso|fim_periodo)\|[^|]{1,20}\|[^|]{1,80}\|\d{4}-\d{2}-\d{2}$/.test(String(body.id || "")) || !texto || texto.length > 1000) return erro(res, 400, "Aviso inválido.", "DADOS_INVALIDOS");
  if (!(await estadoZap(db))) return erro(res, 503, ZAP_OFF, "ZAP_DESLIGADO");
  const id = require("crypto").randomUUID();
  await db.inserir("fm_auditoria", [evento(ator, L.ACAO_ZAP_PEDIDO, id, null, { pendente: true, ator, numero: PD_AVISO_NUMERO, texto })]);
  return res.status(200).json({ ok: true, pedido: id });
}
// Valida e põe a mensagem na fila; o programa do SAC envia e a tela acompanha por zap_resultado
async function zapEnviar(c) {
  const a = await validarEnvioZap(c);
  if (!a) return;
  if (!(await estadoZap(c.db))) return erro(c.res, 503, ZAP_OFF, "ZAP_DESLIGADO");
  const id = require("crypto").randomUUID();
  await c.db.inserir("fm_auditoria", [evento(c.ator, L.ACAO_ZAP_PEDIDO, id, null, { pendente: true, ator: c.ator, numero: a.numero, texto: a.texto, imagem: a.imagem || undefined })]);
  return c.res.status(200).json({ ok: true, pedido: id, numero: a.numero, chave: a.chave, final: a.final, tamanho: a.tamanho, comFoto: a.comFoto });
}
const PEDIDO_VALE_MS = 180000; // igual ao do wa-sac: depois disso o pedido expira e não é mais enviado
async function zapResultado({ req, res, db }) {
  const id = String((req.query && req.query.id) || "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return erro(res, 400, "Pedido inválido.", "DADOS_INVALIDOS");
  const [e] = await db.obter(`fm_auditoria?select=depois,criado_em&entidade=eq.${L.ENTIDADE}&acao=eq.${L.ACAO_ZAP_PEDIDO}&chave=eq.${enc(id)}&limit=1`);
  if (!e) return erro(res, 404, "Pedido não encontrado.", "NAO_ENCONTRADO");
  const d = e.depois || {};
  if (d.pendente && Date.now() - new Date(e.criado_em).getTime() < PEDIDO_VALE_MS) return res.status(200).json({ ok: true, pendente: true });
  return res.status(200).json({ ok: true, pendente: false, enviado: d.ok === true, motivo: d.ok === true ? null : d.motivo || "O programa do WhatsApp do SAC não respondeu. Tente de novo." });
}
// Depois que a tela mandou a mensagem pelo WhatsApp do SAC (Baileys rodando no PC), ela avisa aqui o resultado para ficar registrado
async function zapRegistrar({ res, db, ator, body }) {
  const chave = String(body.chave || "");
  if (!/^[0-9]{1,12}\|[A-ZÀ-Ú0-9 .'-]{1,60}$/i.test(chave)) return erro(res, 400, "Registro inválido.", "DADOS_INVALIDOS");
  const certo = body.ok === true;
  await db.inserir("fm_auditoria", [evento(ator, L.ACAO_ZAP_ENVIO, chave, null, { ok: certo, motivo: certo ? null : L.limpa(body.motivo, 160) || "falhou", comFoto: !!body.comFoto, tamanho: Math.min(1000, Math.max(0, Number(body.tamanho) || 0)), final: /^[0-9]{4}$/.test(String(body.final)) ? String(body.final) : "", contato: ehId(body.contato_id) ? Number(body.contato_id) : null })]).catch(() => {});
  return res.status(200).json({ ok: true });
}

// ── roteamento ──────────────────────────────────────────────────────────────
const ROTAS = {
  "GET ": listar, "POST ": criar, "PATCH ": editar, "DELETE ": excluir,
  "GET painel": painel, "GET indicadores": indicadores, "GET colaborador": colaborador, "GET motivos": motivos, "POST motivo": motivo, "POST baixa": baixa, "POST pasta": pasta, "POST acordo": acordo, "POST atividade": atividade, "GET sem_retorno": semRetorno, "GET blacklist": blacklist, "GET blacklist_busca": blacklistBusca, "POST blacklist": blacklistSalvar,
  "GET pd": pdPainel, "POST pd_mover": pdMover, "POST pd_confirmar": pdConfirmar, "POST pd_aviso_enviado": pdAvisoEnviado, "POST pd_registro": pdRegistro,
  "GET pd_planilha": pdPlanilha, "POST pd_chave_excel": pdChaveExcel, "POST pd_revogar_excel": pdRevogarExcel,
  "GET zap_estado": zapEstado, "POST zap_comando": zapComando, "POST zap_enviar": zapEnviar, "POST zap_aviso": zapAviso, "GET zap_resultado": zapResultado, "POST zap_registrar": zapRegistrar,
  "GET zap_modelo": zapModelo, "POST zap_modelo": zapModelo
};

module.exports = async function handler(req, res) {
  // Excel conectado do Ponto de Decisão: só pd_planilha aceita a chave de escopo "xlpd" (no cabeçalho ou em ?k=);
  // todas as outras ações recusam essa chave. Validade e cancelamento são conferidos em pdPlanilha.
  const _ga = req.query && req.query.acao === "pd_planilha" ? _auth.requireAuth(req, "xlpd", true) : _auth.requireAuth(req);
  if (!_ga.ok) return res.status(401).json({ error: "Não autenticado." });
  if (await _auth.recusarSeBloqueado(req, res, _ga)) return; // bloqueado na Configuração (inclui chave do Excel)
  const ator = _ga.user && _ga.user.u ? String(_ga.user.u) : null;
  if (!ator) return erro(res, 401, "Não autenticado.", "SEM_USUARIO");
  const db = ponto.conectar();
  if (!db) return erro(res, 500, "Envs do Supabase não configuradas.", "CONFIG_AUSENTE");
  const acao = String((req.query && req.query.acao) || "");
  const rota = ROTAS[`${req.method} ${acao}`];
  if (!rota) {
    if (acao === "" || ["baixa", "pasta", "acordo", "atividade", "sem_retorno", "painel", "indicadores", "colaborador", "motivos", "motivo", "blacklist", "blacklist_busca", "pd", "pd_mover", "pd_confirmar", "pd_aviso_enviado", "pd_registro", "pd_planilha", "pd_chave_excel", "pd_revogar_excel"].includes(acao) || acao.startsWith("zap_")) { res.setHeader("Allow", "GET, POST, PATCH, DELETE"); return erro(res, 405, "Método não permitido.", "METODO"); }
    return erro(res, 404, "Ação desconhecida.", "ROTA_DESCONHECIDA");
  }
  try {
    // quem não tem "lig" (nem na lista fixa, nem no perfil do banco) não passa
    let perms = null;
    if (!L.USUARIOS.has(ator)) {
      const [u] = await db.obter(`app_users?select=perms,ativo&user_key=eq.${enc(ator)}&limit=1`);
      perms = u && u.ativo !== false ? (u.perms || null) : null;
    }
    if (!L.podeUsar(ator, perms)) return erro(res, 403, "Sem permissão para o Feedback de Faltas.", "NAO_AUTORIZADO");
    let body = req.body;
    if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = null; } }
    if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
    return await rota({ req, res, db, ator, body });
  } catch (e) {
    console.error("[ligacoes] " + (e && e.message ? e.message : e));
    return erro(res, 500, "Falha ao falar com o banco.", "ERRO_BANCO");
  }
};
