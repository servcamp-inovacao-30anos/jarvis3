// api/_pd_regras.js — Ponto de Decisão: regras puras da coordenação (sem banco). Prefixo "_" → não vira rota.
// Spec: docs/ponto-de-decisao.md. Teste: test/pd_regras.test.js.
//
// Entra no Ponto de Decisão só de duas maneiras, as duas automáticas (o painel do SAC diz quem):
//   sem_retorno  2 mensagens do SAC sem retorno, com falta nova entre elas (situação "base" do painel)
//   feedback     fez o feedback com o SAC e faltou sem justificativa dentro dos 30 dias (acompanhamento com falta depois)
// Depois a coordenação move a pessoa entre as etapas, sempre com motivo. Tudo é evento na fm_auditoria:
//   PD_ETAPA     { para, de, motivo, re, nome, entrada?, acordo?, alerta?, desligado? }  (o último de cada pessoa vale)
//   PD_REGISTRO  { tipo: convocacao|nao_compareceu|conversa|ocorrencia, texto, forma?, data?, re, nome }
"use strict";

const L = require("./_lig_regras");

const ACAO_ETAPA = "PD_ETAPA";
const ACAO_REGISTRO = "PD_REGISTRO";
const ETAPAS = { novos: "Novos casos", convocacao: "Chamados para conversar", acordo: "Em acordo", concluido: "Concluídos", alerta: "Em alerta", desligado: "Demitidos", blacklist: "Black List" };
const PORTAS = { sem_retorno: "Não retornou as mensagens do SAC", feedback: "Voltou a faltar depois de conversar com o SAC" };
const REGISTROS = { convocacao: "Conversa marcada", nao_compareceu: "Não compareceu", conversa: "Conversa", ocorrencia: "Ocorrência" };
const FORMAS = { base: "Conversa na base", ligacao: "Ligação" };
const PRAZO_ACORDO_DIAS = 60;       // padrão sugerido na tela; a coordenação muda em cada acordo
const MAX_ACORDOS_POR_CASO = 2;     // um acordo e no máximo uma renegociação
const EXPERIENCIA = [45, 90];       // contrato de experiência 45 + 45 (dia da admissão é o dia 1)
const AVISO_EXPERIENCIA_DIAS = 10;  // a janela de decisão abre 10 dias antes de cada vencimento
const COBRAR_DESLIGAMENTO_DIAS = 7; // desligamento decidido sem o D na planilha vira pendência depois disso
const MIN_MOTIVO = 10;
const INJUST = ["I", "T"], ABONO = ["A", "J", "L"];

const iso = v => (v == null ? "" : String(v).slice(0, 10));
const dataSP = ts => { const t = Date.parse(ts); return isNaN(t) ? "" : new Date(t - 3 * 3600000).toISOString().slice(0, 10); };
const diasEntre = (a, b) => Math.round((Date.parse(iso(b) + "T12:00:00Z") - Date.parse(iso(a) + "T12:00:00Z")) / 86400000);
const chaveDe = (re, nome) => L.reDe(re) + "|" + L.primeiroNome(nome);

// Casos: { chave → { chave, re, nome, etapa, desde, por, motivo, entrada, dados, ciclo:[eventos do caso atual], eventos:[todos], ciclos } }
// Um caso novo começa a cada entrada automática; o que veio antes fica em "eventos" (a ficha anterior).
function casos(eventos) {
  const out = {};
  [...(eventos || [])].sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0)).forEach(e => {
    if (!e.depois || (e.acao !== ACAO_ETAPA && e.acao !== ACAO_REGISTRO)) return;
    const k = String(e.chave), d = e.depois;
    const c = out[k] || (out[k] = { chave: k, re: L.reDe(d.re || k.split("|")[0]), nome: d.nome || "", etapa: null, eventos: [], ciclo: [], ciclos: 0 });
    if (d.nome) c.nome = d.nome;
    c.eventos.push(e);
    if (e.acao === ACAO_ETAPA && d.entrada) { c.ciclo = []; c.ciclos++; c.entrada = { ...d.entrada, em: dataSP(e.criado_em) }; }
    c.ciclo.push(e);
    if (e.acao === ACAO_ETAPA && ETAPAS[d.para]) {
      c.etapa = d.para; c.desde = dataSP(e.criado_em); c.por = e.ator || ""; c.motivo = d.motivo || "";
      c.dados = { acordo: d.acordo || null, alerta: d.alerta || null, desligado: d.desligado || null };
    }
  });
  return out;
}

// Quem o painel do SAC diz que entra agora. pessoas: saída de _lig_painel.montarPainel; atuais: casos().
// Quem já está no Ponto de Decisão não entra de novo; quem concluiu entra se o motivo novo é depois da conclusão.
function entradasNovas(pessoas, atuais) {
  const out = [];
  (pessoas || []).forEach(p => {
    let porta = null, gatilho = "", detalhe = null;
    // card "Não responderam" do Feedback de Faltas: a mensagem venceu sem retorno (aguardando + sem_retorno) ou já está com a coordenação (base)
    if (p.situacao === "base" || (p.situacao === "aguardando" && p.envio === "sem_retorno")) { porta = "sem_retorno"; gatilho = iso(p.ultima_marca || p.ultima_tentativa || p.ultima_falta); detalhe = { faltas: p.faltas || [], tentativas: p.tentativas || 0 }; }
    else if (p.situacao === "acomp" && p.acomp && p.acomp.depois > 0) {
      porta = "feedback"; gatilho = iso(p.acomp.faltas_depois[0]);
      detalhe = { feedback: iso(p.contato && p.contato.data), por: (p.contato && p.contato.por) || "", antes: p.acomp.antes, depois: p.acomp.depois, faltas: p.acomp.faltas_depois };
    }
    if (!porta || !gatilho) return;
    const c = atuais && atuais[p.key];
    if (c && c.etapa && (c.etapa !== "concluido" || gatilho <= c.desde)) return;
    out.push({ chave: p.key, re: p.re, nome: p.nome, porta, gatilho, detalhe });
  });
  return out;
}

// Contrato de experiência pela admissão: datas de vencimento e se a janela de decisão está aberta. null fora dos 90 dias.
function experiencia(admissao, hoje) {
  const a = iso(admissao);
  if (!L.ehData(a)) return null;
  const dia = diasEntre(a, hoje) + 1;
  if (dia < 1 || dia > EXPERIENCIA[1]) return null;
  const fim1 = L.somaDias(a, EXPERIENCIA[0] - 1), fim2 = L.somaDias(a, EXPERIENCIA[1] - 1);
  const alvo = iso(hoje) <= fim1 ? fim1 : fim2, faltam = diasEntre(hoje, alvo);
  return { admissao: a, dia, fim1, fim2, proximo: alvo, faltam, janela: faltam <= AVISO_EXPERIENCIA_DIAS };
}

// Acordo em vigor: prazo efetivo (dias de afastamento estendem o prazo) e situação pelas faltas e ocorrências.
// h: { injustificadas:[datas], abonadas:[[data, cod]] }; ocorrencias: [datas]
function situacaoAcordo(acordo, inicio, h, ocorrencias, hoje) {
  if (!acordo || !L.ehData(acordo.prazo)) return null;
  const ab = (h.abonadas || []).filter(x => x[0] > inicio);
  const af = ab.filter(x => x[1] === "AF" && x[0] <= acordo.prazo).length;
  const prazo = L.somaDias(acordo.prazo, af);
  const dentro = d => d > inicio && d <= prazo;
  const quebra = [...(h.injustificadas || []).filter(dentro).map(d => ({ data: d, por: "falta" })), ...(ocorrencias || []).filter(dentro).map(d => ({ data: d, por: "ocorrencia" }))]
    .sort((a, b) => a.data.localeCompare(b.data))[0] || null;
  const analisar = ab.filter(x => ABONO.includes(x[1]) && dentro(x[0])).map(x => x[0]);
  const status = quebra ? "quebrado" : iso(hoje) > prazo ? "pronto" : "em_dia";
  return { combinado: acordo.combinado || "", prazo: acordo.prazo, prazo_efetivo: prazo, afastamento: af, status, quebra, analisar };
}

// O que o caso pede hoje e o estado de cada etapa. h: histórico da pessoa (historicoBL); ativo: está na lista de ativos.
function avaliar(c, h, hoje, temAtivos) {
  h = h || {};
  const ciclo = c.ciclo || [], regs = ciclo.filter(e => e.acao === ACAO_REGISTRO);
  const desligEm = (h.deslig || []).filter(d => d >= (c.entrada ? c.entrada.em : c.desde)).sort()[0] || "";
  const fora = temAtivos && h.ativo === false;
  // faltas sem justificativa depois do motivo da entrada: continuam no histórico e pesam como prova a mais
  const ini = c.entrada ? iso(c.entrada.gatilho) || c.entrada.em : c.desde;
  const out = { etapa: c.etapa, pedidos: [], faltas_no_caso: (h.injustificadas || []).filter(d => d > ini) };
  const pede = t => out.pedidos.push(t);
  // desligado pelo RH (D na planilha, ou fora da lista de ativos) enquanto estava no Ponto de Decisão: vale o RH
  if ((desligEm || fora) && c.etapa !== "desligado" && c.etapa !== "concluido") { out.etapa = "desligado"; out.desligado = { origem: "rh", confirmado: true, em: desligEm }; return out; }
  if (c.etapa === "novos") {
    pede("Caso novo: escolher o próximo passo");
    const n = out.faltas_no_caso.length;
    if (n) pede("Faltou " + n + (n === 1 ? " vez" : " vezes") + " enquanto aguarda decisão");
  }
  if (c.etapa === "convocacao") {
    const conv = regs.filter(e => e.depois.tipo === "convocacao").pop();
    const nao = regs.filter(e => e.depois.tipo === "nao_compareceu").pop();
    out.convocacao = conv ? { forma: conv.depois.forma || "", data: conv.depois.data || "" } : null;
    out.nao_compareceu = !!(nao && (!conv || nao.id > conv.id));
    if (out.nao_compareceu) pede("Não compareceu à conversa marcada");
    const n = out.faltas_no_caso.length;
    if (n) pede("Faltou " + n + (n === 1 ? " vez" : " vezes") + " enquanto aguarda decisão");
  }
  if (c.etapa === "acordo") {
    const inicio = c.desde, acordos = ciclo.filter(e => e.acao === ACAO_ETAPA && e.depois.para === "acordo").length;
    const oc = regs.filter(e => e.depois.tipo === "ocorrencia").map(e => dataSP(e.criado_em));
    out.acordo = { ...situacaoAcordo(c.dados.acordo, inicio, h, oc, hoje), numero: acordos, pode_renegociar: acordos < MAX_ACORDOS_POR_CASO };
    if (out.acordo.status === "quebrado") pede("Descumpriu o acordo");
    else if (out.acordo.status === "pronto") pede("Cumpriu o acordo: pode concluir");
    else if (out.acordo.analisar.length) pede("Falta com atestado durante o acordo: analisar");
  }
  if (c.etapa === "alerta" && c.dados.alerta) {
    out.alerta = { motivo: c.motivo, revisao: c.dados.alerta.revisao || "", vencida: !!c.dados.alerta.revisao && c.dados.alerta.revisao <= iso(hoje) };
    if (out.alerta.vencida) pede("Chegou a data de revisar o alerta");
  }
  if (c.etapa === "desligado") {
    const confirmado = !!(h.deslig || []).some(d => d >= c.desde) || fora;
    out.desligado = { origem: "coordenacao", confirmado, decidido_em: c.desde, nao_recontratar: !!(c.dados.desligado && c.dados.desligado.nao_recontratar) };
    if (!confirmado && diasEntre(c.desde, hoje) > COBRAR_DESLIGAMENTO_DIAS) pede("Demissão ainda não registrada pelo RH");
  }
  return out;
}

// Movimento pedido pela coordenação: confere e devolve o que gravar em PD_ETAPA.depois (sem re/nome, que o servidor põe).
// caso: o caso atual (ou null para quem ainda não está no Ponto de Decisão); aval: avaliar() dele.
function validarMovimento(caso, aval, body, hoje) {
  const para = String(body.para || "");
  if (!ETAPAS[para]) return { erro: "Etapa inválida." };
  const motivo = L.limpaTexto(body.motivo, 1000);
  if (motivo.length < MIN_MOTIVO) return { erro: "Escreva o motivo (pelo menos " + MIN_MOTIVO + " letras)." };
  const etapa = aval ? aval.etapa : caso && caso.etapa;
  if (!caso && !["novos", "alerta", "desligado", "blacklist"].includes(para)) return { erro: "Quem ainda não está no Ponto de Decisão entra em Novos casos, Em alerta, Demitidos ou Black List." };
  if (etapa === para && para !== "acordo" && para !== "alerta") return { erro: "A pessoa já está nessa etapa." };
  const depois = { para, de: etapa || null, motivo };
  if (para === "acordo") {
    const feitos = (caso && caso.ciclo || []).filter(e => e.acao === ACAO_ETAPA && e.depois.para === "acordo").length;
    if (feitos >= MAX_ACORDOS_POR_CASO) return { erro: "Já houve uma renegociação. Agora é decidir: Em alerta, Demitidos ou Black List." };
    const combinado = L.limpaTexto(body.combinado, 2000), prazo = iso(body.prazo);
    if (combinado.length < 5) return { erro: "Escreva o que foi combinado." };
    if (!L.ehData(prazo) || prazo <= iso(hoje)) return { erro: "O prazo do acordo precisa ser uma data futura." };
    depois.acordo = { combinado, prazo };
  }
  if (para === "alerta") {
    const revisao = iso(body.revisao);
    if (!L.ehData(revisao) || revisao <= iso(hoje)) return { erro: "Escolha a data de revisão do alerta (data futura)." };
    depois.alerta = { revisao };
  }
  if (para === "desligado") depois.desligado = { nao_recontratar: body.nao_recontratar === true };
  return { ok: true, depois };
}

// Registro na ficha, sem mudar de etapa.
function validarRegistro(caso, body, hoje) {
  if (!caso || !caso.etapa) return { erro: "Essa pessoa não está no Ponto de Decisão." };
  const tipo = String(body.tipo || "");
  if (!REGISTROS[tipo]) return { erro: "Registro inválido." };
  const texto = L.limpaTexto(body.texto, 2000);
  const depois = { tipo, texto };
  if (tipo === "convocacao") {
    if (!FORMAS[body.forma]) return { erro: "Escolha a forma: conversa na base ou ligação." };
    const data = iso(body.data);
    if (!L.ehData(data) || data < iso(hoje)) return { erro: "Escolha a data da convocação." };
    Object.assign(depois, { forma: body.forma, data });
  } else if (tipo !== "nao_compareceu" && texto.length < 3) return { erro: "Escreva o registro." };
  return { ok: true, depois };
}

// Números da coordenação. lista: casos já avaliados com { eventos, admissao }.
function numeros(lista) {
  let cumpridos = 0, quebrados = 0, voltaram = 0, somaDias = 0, decididos = 0, deslExp = 0, deslDepois = 0;
  (lista || []).forEach(c => {
    let entrada = null, concluiu = false;
    (c.eventos || []).forEach(e => {
      if (e.acao !== ACAO_ETAPA) return;
      const d = e.depois, em = dataSP(e.criado_em);
      if (d.entrada) { if (concluiu) voltaram++; concluiu = false; entrada = em; return; }
      if (entrada && (d.de === "novos" || d.de === "convocacao")) { somaDias += diasEntre(entrada, em); decididos++; entrada = null; }
      if (d.de === "acordo" && d.para === "concluido") { cumpridos++; concluiu = true; }
      else if (d.de === "acordo" && d.para !== "acordo") quebrados++;
      if (d.para === "desligado") { const x = experiencia(c.admissao, em); if (x) deslExp++; else deslDepois++; }
    });
  });
  return { acordos_cumpridos: cumpridos, acordos_quebrados: quebrados, pct_cumpridos: cumpridos + quebrados ? Math.round(100 * cumpridos / (cumpridos + quebrados)) : null,
    dias_ate_decisao: decididos ? Math.round(somaDias / decididos) : null, voltaram, desligados_experiencia: deslExp, desligados_depois: deslDepois };
}

module.exports = { ACAO_ETAPA, ACAO_REGISTRO, ETAPAS, PORTAS, REGISTROS, FORMAS, PRAZO_ACORDO_DIAS, MAX_ACORDOS_POR_CASO, EXPERIENCIA, AVISO_EXPERIENCIA_DIAS, COBRAR_DESLIGAMENTO_DIAS,
  chaveDe, casos, entradasNovas, experiencia, situacaoAcordo, avaliar, validarMovimento, validarRegistro, numeros };
