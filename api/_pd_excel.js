// api/_pd_excel.js — dados do "Excel conectado" do Ponto de Decisão.
// Arquivo com prefixo "_" → NÃO vira rota na Vercel; só é importado por api/ligacoes.js.
//
// Mesmo modelo do Faltas x Medidas (api/_faltas_excel.js): o arquivo puxa estas tabelas direto do Jarvis
// (consultas "Da Web" gravadas dentro dele). Tudo sai do que GET ?acao=pd já devolve: nenhuma regra nova.
// A prioridade é a mesma da tela "Mesa de campo" (tomDe em docs/pd-previas/rodada4/v2b-campo-plus.html).

const PD = require("./_pd_regras");
const { serial, html } = require("./_faltas_excel");

const ETAPAS_TELA = ["novos", "convocacao", "acordo", "concluido", "alerta", "desligado"];
const TOM_NOME = { urgente: "Decidir agora", prazo: "Com prazo correndo", rotina: "Acompanhar", sem: "Sem pendência" };
const ORDEM_TOM = { urgente: 0, prazo: 1, rotina: 2, sem: 3 };
const PORTAS = { ...PD.PORTAS, experiencia: "Veio do contrato de experiência" };
const PORTA_EXCEL = PD.AVISO_EXPERIENCIA_DIAS; // "portas da experiência nos próximos 15 dias" (a agenda da tela)

const CASOS_CAB = ["Nome", "RE", "Posto", "Supervisor", "Etapa", "Desde", "Como entrou", "Prioridade", "O que decidir", "Prazo", "Prazo de", "Faltas", "Medidas", "Responsável", "Atrasado há (dias úteis)", "Pedido esperando confirmação da Jussilene", "Sem baixa no RH há (dias úteis)"];
const EXP_CAB = ["Nome", "RE", "Posto", "Supervisor", "Admissão", "Fim do 1º período (dia 45)", "Fim da experiência (dia 90)", "Dia do contrato", "Faltas", "Medidas", "Sugestão"];
const HIST_CAB = ["Data", "Colaborador", "RE", "Supervisor", "Quem fez", "O que foi", "De", "Para", "Motivo"];
const RESULTADOS_CAB = ["Tipo", "Nome", "Casos abertos", "Acordos cumpridos", "Acordos quebrados", "Voltaram a faltar depois do acordo", "Tempo médio até decidir (dias)"];
const RESUMO_CAB = ["Indicador", "Valor"];
const LISTAS_CAB = ["Supervisor"];

const dm = d => (d ? String(d).slice(8, 10) + "/" + String(d).slice(5, 7) : "");
const reNum = v => (/^\d{1,15}$/.test(String(v)) ? Number(v) : String(v == null ? "" : v));
const supDe = p => String(p.supervisor || "").trim() || "Sem supervisor";
const dataSP = ts => { const t = Date.parse(ts); return isNaN(t) ? "" : new Date(t - 3 * 3600000).toISOString().slice(0, 10); };
const nEtapa = k => (k === "experiencia" ? "Em experiência" : PD.ETAPAS[k] || k || "");
const pedidoLimpo = t => String(t).replace(/vence em 0 dias/, "vence hoje").replace(/em 1 dias/, "em 1 dia");
const faltasExp = p => (p.faltas || p.injustificadas || []).length;

const pendenteTxt = x => (x ? (PD.ETAPAS[x.para] || x.para) + ", pedido por " + x.por + " em " + dm(x.em) : "");
const TIPO_LINHA = { pendente: "Pedido esperando confirmação (demissão ou Black List)", confirmacao: "Confirmação" };

// Prioridade de cada pessoa, igual à tela (texto curto quando não há pedido).
function tomDe(p) {
  if (p.etapa === "experiencia") {
    const x = p.experiencia, ocor = faltasExp(p) + (p.medidas || []).length > 0;
    const vence = x.faltam === 0 ? "Experiência vence hoje" : "Vence em " + x.faltam + (x.faltam === 1 ? " dia" : " dias");
    if (x.faltam <= PD.AVISO_EXPERIENCIA_DIAS && ocor) return { tom: "urgente", texto: vence + " e tem falta ou medida" };
    if (x.faltam <= PD.AVISO_EXPERIENCIA_DIAS) return { tom: "prazo", texto: vence };
    if (ocor) return { tom: "rotina", texto: faltasExp(p) + " falta(s) desde a admissão" };
    return { tom: "sem", texto: "Sem ocorrências" };
  }
  const ped = (p.pedidos || []).find(x => !/Caso novo/.test(x)) || (p.pedidos || [])[0];
  if (ped) return { tom: /RH|aguardando confirmação/i.test(ped) ? "prazo" : "urgente", texto: pedidoLimpo(ped) };
  if (p.etapa === "acordo" && p.acordo) return { tom: "prazo", texto: "Acordo até " + dm(p.acordo.prazo) };
  if (p.etapa === "alerta" && p.alerta) return { tom: "prazo", texto: "Revisão em " + dm(p.alerta.revisao) };
  if (p.etapa === "convocacao" && p.convocacao) return { tom: "prazo", texto: "Conversa em " + dm(p.convocacao.data) };
  if (p.etapa === "concluido" || p.etapa === "desligado") return { tom: "sem", texto: "Encerrado" };
  return { tom: "rotina", texto: "Acompanhar" };
}
// próxima data do caso e de quê (a mesma coluna "Próxima data" da tela)
function prazoDe(p) {
  if (p.etapa === "acordo" && p.acordo) return [p.acordo.prazo_efetivo || p.acordo.prazo, "Prazo do acordo"];
  if (p.etapa === "alerta" && p.alerta) return [p.alerta.revisao, "Revisão do alerta"];
  if (p.etapa === "convocacao" && p.convocacao) return [p.convocacao.data, "Conversa marcada"];
  return ["", ""];
}
// sugestão da agenda de portas (seção 2 do PROMPT-RODADA-FINAL): medida pesa mais que falta
function sugestao(p) {
  const n = faltasExp(p);
  if ((p.medidas || []).length) return "Tem medida: avaliar";
  if (n) return n + (n === 1 ? " falta" : " faltas") + ": avaliar antes de " + dm(p.experiencia.proximo);
  return "Sem faltas: seguir";
}

// j: resposta de GET ?acao=pd; sup: supervisor escolhido na célula do Resumo ("" ou "Todos" = todos)
function montar(j, sup, agora) {
  const hoje = j.hoje;
  const filtro = String(sup || "").trim();
  const passa = p => !filtro || filtro === "Todos" || supDe(p) === filtro;
  const todasP = (j.pessoas || []).filter(p => p.etapa !== "blacklist"); // a Black List é arquivo restrito: fica fora, como na tela
  const todasE = (j.experiencia || []).map(p => ({ ...p, etapa: "experiencia" }));
  const pessoas = todasP.filter(passa), exp = todasE.filter(passa);

  const linhasCasos = pessoas.map(p => ({ p, t: tomDe(p) }))
    .sort((a, b) => ORDEM_TOM[a.t.tom] - ORDEM_TOM[b.t.tom] || String(a.p.desde).localeCompare(String(b.p.desde)))
    .map(({ p, t }) => {
      const [pz, de] = prazoDe(p);
      return [p.nome || "", reNum(p.re), p.posto || "", supDe(p), nEtapa(p.etapa), serial(p.desde), PORTAS[(p.entrada && p.entrada.porta) || ""] || "",
        TOM_NOME[t.tom], (p.pedidos || []).map(pedidoLimpo).join(" / ") || t.texto, serial(pz), de, (p.injustificadas || []).length, (p.medidas || []).length,
        p.responsavel || PD.RESPONSAVEL, p.atraso_dias || "", pendenteTxt(p.pendente_confirmacao), p.rh_sem_baixa_dias || ""];
    });

  const linhasExp = exp.slice().sort((a, b) => String(a.experiencia.proximo).localeCompare(String(b.experiencia.proximo)) || String(a.nome).localeCompare(String(b.nome)))
    .map(p => { const x = p.experiencia; return [p.nome || "", reNum(p.re), p.posto || "", supDe(p), serial(x.admissao), serial(x.fim1), serial(x.fim2), x.dia, faltasExp(p), (p.medidas || []).length, sugestao(p)]; });

  const REG = PD.REGISTROS;
  const linhasHist = [];
  pessoas.forEach(p => (p.linha || []).forEach(l => {
    const conv = l.tipo === "convocacao" && l.data ? (PD.FORMAS[l.forma] || "Conversa") + " em " + dm(l.data) + (l.texto ? ". " : "") : "";
    linhasHist.push({ em: String(l.em || ""), l: [serial(dataSP(l.em)), p.nome || "", reNum(p.re), supDe(p), l.por || "", l.tipo === "etapa" ? (l.de ? "Mudou de etapa" : "Entrou no Ponto de Decisão") : REG[l.tipo] || TIPO_LINHA[l.tipo] || l.tipo || "",
      l.tipo === "etapa" ? nEtapa(l.de) : "", l.tipo === "etapa" ? nEtapa(l.para) : "", conv + (l.texto || "")] });
  }));
  linhasHist.sort((a, b) => b.em.localeCompare(a.em));

  // os números do topo da tela, refeitos para o supervisor escolhido com a mesma conta (PD.numeros) sobre a linha do tempo
  const eventos = p => (p.linha || []).slice().reverse().map(l => ({ acao: l.tipo === "etapa" ? PD.ACAO_ETAPA : PD.ACAO_REGISTRO, criado_em: l.em, depois: { para: l.para, de: l.de, entrada: l.entrada } }));
  const num = filtro && filtro !== "Todos" ? PD.numeros((j.pessoas || []).filter(passa).map(p => ({ eventos: eventos(p), admissao: p.admissao }))) : j.numeros || {};
  const res = filtro && filtro !== "Todos" || !j.resultados ? PD.resultados((j.pessoas || []).filter(passa).map(p => ({ eventos: eventos(p), admissao: p.admissao, etapa: p.etapa, supervisor: p.supervisor, posto: p.posto }))) : j.resultados;
  const linhasRes = (res.supervisores || []).map(x => ["Supervisor", x]).concat((res.postos || []).map(x => ["Posto", x]))
    .map(([tipo, x]) => [tipo, x.nome, x.casos_abertos, x.acordos_cumpridos, x.acordos_quebrados, x.voltaram_a_faltar, x.tempo_medio_dias == null ? "" : x.tempo_medio_dias]);
  const portas = exp.filter(p => p.experiencia.faltam >= 0 && p.experiencia.faltam <= PORTA_EXCEL).length;
  const urg = pessoas.concat(exp).filter(p => tomDe(p).tom === "urgente").length;
  const n = k => pessoas.filter(p => p.etapa === k).length;
  const v = x => (x == null ? "" : x);
  const t = agora ? new Date(agora) : new Date();
  const sp = new Date(t.getTime() - 3 * 3600000).toISOString();
  const linhasResumo = [
    ["Atualizado em", sp.slice(8, 10) + "/" + sp.slice(5, 7) + "/" + sp.slice(0, 4) + " às " + sp.slice(11, 16)], // texto com "às": o Excel não troca por data
    ["Supervisor", filtro || "Todos"],
    ...ETAPAS_TELA.map(k => [PD.ETAPAS[k], n(k)]),
    ["Em experiência", exp.length],
    ["Decisões pendentes hoje", urg],
    ["Acordos cumpridos", v(num.acordos_cumpridos)],
    ["Acordos quebrados", v(num.acordos_quebrados)],
    ["Acordos cumpridos (%)", v(num.pct_cumpridos)],
    ["Tempo médio até decidir (dias)", v(num.dias_ate_decisao)],
    ["Terminam um período de experiência em até " + PORTA_EXCEL + " dias", portas],
    ["Casos atrasados (mais de " + PD.PRAZO_DECISAO_DIAS + " dias úteis sem decisão)", pessoas.filter(p => p.atraso_dias > 0).length],
    ["Pedidos de demissão ou Black List esperando a confirmação da " + PD.RESPONSAVEL, pessoas.filter(p => p.pendente_confirmacao).length],
    ["Demitidos sem baixa no RH há mais de " + PD.COBRAR_RH_DIAS_UTEIS + " dias úteis", pessoas.filter(p => p.rh_sem_baixa_dias != null).length]
  ];

  const sups = [...new Set(todasP.concat(todasE).map(supDe))].sort((a, b) => a.localeCompare(b));
  return {
    hoje, supervisor: filtro || "Todos",
    tabelas: {
      resumo: { cab: RESUMO_CAB, linhas: linhasResumo },
      casos: { cab: CASOS_CAB, linhas: linhasCasos },
      experiencia: { cab: EXP_CAB, linhas: linhasExp },
      resultados: { cab: RESULTADOS_CAB, linhas: linhasRes },
      historico: { cab: HIST_CAB, linhas: linhasHist.map(x => x.l) },
      listas: { cab: LISTAS_CAB, linhas: [["Todos"]].concat(sups.map(s => [s])) }
    }
  };
}

module.exports = { montar, html, tomDe, sugestao, CASOS_CAB, EXP_CAB, HIST_CAB, RESUMO_CAB, RESULTADOS_CAB, LISTAS_CAB, TOM_NOME };
