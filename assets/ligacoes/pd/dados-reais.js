/* Ponto de Decisão no Jarvis: os mesmos textos e ajudas da prévia do Território, com os dados reais de GET /api/ligacoes?acao=pd.
   shortcut: lê o servidor com XHR síncrono para manter o código da prévia (que usa PESSOAS na carga); trocar por fetch se a tela demorar. */
const PD_API = (function () {
  const x = new XMLHttpRequest();
  x.open("GET", "/api/ligacoes?acao=pd", false);
  try { x.send(); } catch (e) { return { erro: "Sem conexão com o servidor." }; }
  let j = {}; try { j = JSON.parse(x.responseText); } catch (e) {}
  return x.status === 200 ? j : { erro: j.error || "Erro " + x.status };
})();
const br = d => { d = String(d || "").slice(0, 10); return /^\d{4}-\d\d-\d\d$/.test(d) ? d.slice(8) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4) : ""; };
const dmy = d => br(d).slice(0, 5);
const HOJE = br(PD_API.hoje) || new Date().toLocaleDateString("pt-BR");


const ETAPAS = [
  { k: "novos", nome: "Novos casos", curto: "Novos casos", desc: "Acabaram de chegar: não responderam o SAC ou faltaram depois do feedback. Ninguém agiu ainda." },
  { k: "convocacao", nome: "Chamados para conversar", curto: "Para conversar", desc: "Convocados para conversar com a coordenação, na base ou por telefone." },
  { k: "acordo", nome: "Em acordo", curto: "Em acordo", desc: "Combinaram algo com a coordenação e estão cumprindo o prazo." },
  { k: "concluido", nome: "Concluídos", curto: "Concluídos", desc: "Cumpriram o acordo. O histórico continua guardado." },
  { k: "alerta", nome: "Em alerta", curto: "Em alerta", desc: "Observação de perto: contrato de experiência ou situação pontual." },
  { k: "desligado", nome: "Demitidos", curto: "Demitidos", desc: "Demissão decidida pela coordenação ou registrada pelo RH." },
  { k: "experiencia", nome: "Em experiência", curto: "Em experiência", desc: "Todos no contrato de experiência. Só monitoramento: mova para Em alerta ou Demitidos quando decidir." }
];

const ENTRADAS = {
  experiencia: "Contrato de experiência",
  sem_retorno: "Não retornou as mensagens do SAC",
  feedback: "Voltou a faltar depois de conversar com o SAC"
};

/* tom do aviso: urgente (precisa decidir já), prazo (tem data para acabar), rotina */

const BLACK_LIST = { nome: "Black List", desc: "Arquivo restrito: não recontratar.", total: 0 };
function silhueta(p) {
  const n = Number(String(p.re || "").replace(/\D/g, "")) || 0, f = parent && parent.blSexo ? parent.blSexo(p) === "f" : false;
  return f ? "f" + (n % 2 + 1) : "h" + (n % 4 + 1);
}
function pessoaReal(p, fora) {
  const x = p.experiencia || null, inj = p.injustificadas || [], abo = p.abonadas || [], med = p.medidas || [];
  const desde = p.desde || (x && x.admissao) || PD_API.hoje, dias = Math.max(0, Math.round((Date.parse(PD_API.hoje) - Date.parse(desde)) / 864e5));
  const ped = p.pedidos || [];
  return {
    re: String(p.re || ""), nome: p.nome || "", chave: p.chave, fora: !!fora, s: silhueta(p), cargo: p.cargo || "", posto: p.posto || "Posto não informado", sup: p.supervisor || "Sem supervisor",
    etapa: fora ? "experiencia" : p.etapa, desde: dmy(desde), dias,
    entrada: fora ? "experiencia" : (p.entrada && p.entrada.porta || ""), entradaTexto: fora ? "Em contrato de experiência" + (p.sinal ? ", com ocorrências desde a admissão." : ", sem ocorrências até agora.") : (p.motivo || ""),
    situacao: fora ? "Em experiência: decidir se continua antes de " + dmy(x.proximo) + "." : (ped[0] || p.motivo || ""),
    faltas: inj.map(d => [dmy(d), "antes"]).concat(abo.map(a => [dmy(a[0]), "abonada"])).sort((a, b) => a[0].split("/").reverse().join("").localeCompare(b[0].split("/").reverse().join(""))),
    resumoFaltas: inj.length + (inj.length === 1 ? " falta sem justificativa" : " faltas sem justificativa") + (abo.length ? ", " + abo.length + " abonada(s)" : "") + ".",
    medidas: med.length ? med.map(m => (m.tipo || "Medida") + " (" + dmy(m.data) + ")").join(", ") : "Nenhuma",
    pedido: ped.length ? { tom: /vence em [0-9] dia|Descumpriu|Não compareceu|Faltou/.test(ped[0]) ? "urgente" : "prazo", titulo: ped[0], detalhe: ped.join(". ") + ".", acao: "Decidir o caso" } : null,
    linha: (p.linha || []).map(l => [dmy(l.em), (l.tipo === "etapa" ? "Foi para " + ((PD_API.etapas || {})[l.para] || l.para) + ": " : "") + (l.texto || "") + (l.por ? " (" + l.por + ")" : "")]),
    experiencia: x ? "Contrato de experiência: " + (x.proximo === x.fim1 ? "1º" : "2º") + " período termina em " + br(x.proximo) : "",
    admissao: x ? br(x.admissao) : br(p.admissao), periodo1: x ? br(x.fim1) : "", termino: x ? br(x.fim2) : "",
    ocorrencias: inj.map(d => ({ data: br(d), tipo: "Falta injustificada", texto: "Falta sem justificativa na planilha." }))
      .concat(abo.map(a => ({ data: br(a[0]), tipo: "Falta abonada", texto: "Código " + a[1] + " na planilha." })))
      .concat(med.map(m => ({ data: br(m.data), tipo: "Medida disciplinar", texto: (m.tipo || "") + (m.grau ? " · " + m.grau : "") + (m.motivo ? ": " + m.motivo : "") })))
      .sort((a, b) => a.data.split("/").reverse().join("").localeCompare(b.data.split("/").reverse().join("")))
  };
}
const PESSOAS = PD_API.erro ? [] : (PD_API.pessoas || []).filter(p => p.etapa !== "blacklist").map(p => pessoaReal(p, false))
  .concat((PD_API.experiencia || []).map(p => pessoaReal(p, true)));
BLACK_LIST.total = PD_API.erro ? 0 : (PD_API.pessoas || []).filter(p => p.etapa === "blacklist").length;
/* grava a mudança de etapa no servidor e recarrega com os dados novos */
globalThis.PD_SALVAR = function (p, para, d) {
  const b = Object.assign({ para: para, motivo: d.motivo }, p.fora ? { re: p.re, nome: p.nome } : { chave: p.chave });
  if (para === "acordo") { b.combinado = d.combinado; b.prazo = d.prazo; }
  if (para === "alerta") b.revisao = d.revisao;
  if (para === "desligado") b.nao_recontratar = !!d.nao_recontratar;
  return fetch("/api/ligacoes?acao=pd_mover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) })
    .then(r => r.json().catch(() => ({})).then(j => { if (!r.ok) throw new Error(j.error || "Erro " + r.status); }))
    .then(() => setTimeout(() => location.reload(), 900), e => { alert("Não gravou: " + e.message); location.reload(); });
};


/* ajudas comuns */
const FOTO = s => "/assets/ligacoes/bx-sil-" + s + ".webp";
const ETAPA = k => ETAPAS.find(e => e.k === k);
const PEDIDOS = PESSOAS.filter(p => p.pedido);
const TOM = { urgente: "Decidir agora", prazo: "Tem prazo", rotina: "Acompanhar" };
const porEtapa = k => PESSOAS.filter(p => p.etapa === k);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/* legenda única das faltas, igual em todas as propostas */
/* conteúdo do caso, igual em todas: cada proposta só muda o estilo das classes */
function casoHTML(p) {
  const e = ETAPA(p.etapa);
  return '<section class="c-bloco c-por"><h4>Por que está aqui</h4><p><b>' + ENTRADAS[p.entrada] + '.</b> ' + esc(p.entradaTexto) + '</p></section>'
    + '<section class="c-bloco c-sit"><h4>Situação agora · ' + e.nome + ' desde ' + p.desde + '</h4><p>' + esc(p.situacao) + '</p>' + (p.experiencia ? '<p class="c-exp">' + esc(p.experiencia) + '</p>' : '') + '</section>'
    + (p.pedido ? '<section class="c-bloco c-pede c-' + p.pedido.tom + '"><h4>Precisa de decisão</h4><p><b>' + esc(p.pedido.titulo) + '.</b> ' + esc(p.pedido.detalhe) + '</p></section>' : '')
    + '<section class="c-bloco c-faltas"><h4>Faltas e conversas</h4><ol>' + p.faltas.map(f => '<li class="f-' + f[1] + '"><span class="f-d">' + f[0] + '</span><span class="f-t">' + FALTA_ROT[f[1]] + '</span></li>').join("") + '</ol><p class="c-res">' + esc(p.resumoFaltas) + ' Medidas: ' + esc(p.medidas) + '.</p></section>'
    + '<section class="c-bloco c-hist"><h4>Histórico</h4><ol>' + p.linha.map(l => '<li><span class="h-d">' + l[0] + '</span><span>' + esc(l[1]) + '</span></li>').join("") + '</ol></section>';
}
function acoesHTML(p) {
  return '<div class="c-acoes">' + (p.pedido ? '<button class="c-bt c-pri" type="button">' + esc(p.pedido.acao) + '</button>' : '')
    + '<button class="c-bt" type="button">Registrar conversa</button><button class="c-bt" type="button">Mudar de etapa</button><button class="c-bt" type="button">Gerar termo</button></div>';
}
const FALTA_ROT = { antes: "Falta sem justificativa", depois: "Faltou de novo depois da conversa", aguardando: "Faltou aguardando decisão", abonada: "Falta com atestado", conversa: "Conversa com o SAC" };
