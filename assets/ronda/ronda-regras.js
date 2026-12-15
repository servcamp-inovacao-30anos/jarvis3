/* Ronda — regras puras (sem tela e sem banco). Mesmo arquivo no navegador (window.RondaRegras, carregado pelo
   index.html) e no servidor (require em api/_ronda.js), para a leitura dos relatórios ser uma só.

   Dois relatórios do sistema de rondas, importados na guia Ronda:
   • Rondas Cadastradas: uma linha por ponto de ronda (NOMELOCAL = cliente, NOMEPONTO = ponto).
   • Rondas Analíticas: uma linha por ponto marcado de cada ronda programada. A ronda é a combinação de
     CLIENTE + NOMERONDA + HRINIPROGRONDA (início programado) + RE; as linhas dela viram uma só.

   Regras combinadas com a Mesa (15/12/2026):
   • SITRONDA "EXECUÇÃO" conta como CONCLUÍDA (feita).
   • Feita = REALIZADO + EXECUÇÃO + ESTOURO TEMPO (foi feita, mas passou do tempo). Não feita = PERDIDA.
   • SITOCORLOCAL: JUSTIFICADA ou PENDENTE; qualquer outra coisa ("-", vazio) é SEM JUSTIFICATIVA.
     Vale para as rondas que pedem justificativa: as não feitas e as com estouro de tempo.
   • Motivo = MOTIVOOCORLOCAL; Submotivo = DESCRICAOOCORRENCIA (texto livre: espaços e maiúsculas não separam).
   • Tempo médio = HRFIMRONDA − HRINICIORONDA, só das rondas com início e fim.
   As datas vêm como número do Excel (sem fuso) e viram "AAAA-MM-DDTHH:MM" no horário do próprio relatório. */
(function (raiz) {
"use strict";

const semAcento = s => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "");
const norm = s => semAcento(s).toUpperCase().replace(/\s+/g, " ").trim();
const texto = v => { const s = String(v == null ? "" : v).replace(/\s+/g, " ").trim(); return s === "-" ? "" : s; };

// número do Excel (dias desde 30/12/1899, fração = hora) → "AAAA-MM-DDTHH:MM"; também aceita texto e Date
function dataHora(v) {
  if (v == null || v === "" || v === "-") return null;
  if (typeof v === "number" && isFinite(v) && v > 20000 && v < 80000) {
    const ms = Math.round((v - 25569) * 86400000 / 60000) * 60000; // arredonda ao minuto
    return new Date(ms).toISOString().slice(0, 16);
  }
  if (v instanceof Date && !isNaN(v)) {
    const p = n => String(n).padStart(2, "0");
    return v.getFullYear() + "-" + p(v.getMonth() + 1) + "-" + p(v.getDate()) + "T" + p(v.getHours()) + ":" + p(v.getMinutes());
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}T${(m[4] || "0").padStart(2, "0")}:${m[5] || "00"}`;
  return null;
}
const minutosEntre = (a, b) => (a && b) ? Math.round((Date.parse(b + ":00Z") - Date.parse(a + ":00Z")) / 60000) : null;

// acha a linha do cabeçalho (até a 15ª) que tem todas as colunas pedidas
function cabecalho(linhas, exigidas) {
  for (let i = 0; i < Math.min(linhas.length, 15); i++) {
    const l = linhas[i];
    if (!Array.isArray(l)) continue;
    const idx = {};
    l.forEach((c, j) => { const k = norm(c); if (k && !(k in idx)) idx[k] = j; });
    if (exigidas.every(k => k in idx)) return { linha: i, idx };
  }
  return null;
}

/* ── Rondas Cadastradas ─────────────────────────────────────────────────── */
function lerCadastradas(linhas) {
  if (!Array.isArray(linhas)) return { erro: "Arquivo vazio." };
  const h = cabecalho(linhas, ["NOMELOCAL", "NOMEPONTO"]);
  if (!h) return { erro: "Não achei as colunas NOMELOCAL e NOMEPONTO. É o relatório Rondas Cadastradas?" };
  const I = h.idx, val = (l, k) => (k in I ? l[I[k]] : null);
  const pontos = [], vistos = new Set();
  let vazias = 0;
  for (let i = h.linha + 1; i < linhas.length; i++) {
    const l = linhas[i];
    if (!Array.isArray(l)) continue;
    const local = texto(val(l, "NOMELOCAL")), ponto = texto(val(l, "NOMEPONTO"));
    if (!local || !ponto) { if (l.some(c => c != null && c !== "")) vazias++; continue; }
    const codigo = texto(val(l, "PONTORONDA")) || null;
    const chave = codigo ? "c" + codigo : "n" + norm(local) + "|" + norm(ponto);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    pontos.push({ codigo, cliente: texto(val(l, "NOMECLIENTE")) || local, local, ponto });
  }
  pontos.sort((a, b) => a.local.localeCompare(b.local, "pt-BR") || a.ponto.localeCompare(b.ponto, "pt-BR", { numeric: true }));
  return { pontos, vazias };
}

function resumoCadastradas(pontos) {
  const porLocal = new Map();
  (pontos || []).forEach(p => {
    if (!porLocal.has(p.local)) porLocal.set(p.local, { local: p.local, cliente: p.cliente, pontos: [] });
    porLocal.get(p.local).pontos.push(p.ponto);
  });
  const clientes = [...porLocal.values()].map(c => Object.assign(c, { n: c.pontos.length }))
    .sort((a, b) => b.n - a.n || a.local.localeCompare(b.local, "pt-BR"));
  const total = (pontos || []).length;
  return { clientes, totalClientes: clientes.length, totalPontos: total, media: clientes.length ? total / clientes.length : 0 };
}

/* ── Rondas Analíticas ──────────────────────────────────────────────────── */
const SIT = { "REALIZADO": "realizada", "REALIZADA": "realizada", "EXECUCAO": "concluida", "EM EXECUCAO": "concluida",
  "ESTOURO TEMPO": "estouro", "ESTOURO DE TEMPO": "estouro", "PERDIDA": "perdida" };
const SIT_NOME = { realizada: "Realizada", concluida: "Concluída", estouro: "Estouro de tempo", perdida: "Não realizada", outra: "Outra" };
const situacao = s => SIT[norm(s)] || "outra";
const feita = r => r.sit === "realizada" || r.sit === "concluida" || r.sit === "estouro";
const naoFeita = r => r.sit === "perdida";
function justificativa(v) {
  const k = norm(v);
  if (k === "JUSTIFICADA") return "Justificada";
  if (k === "PENDENTE") return "Pendente";
  return "Sem justificativa";
}
const pedeJustificativa = r => r.sit === "perdida" || r.sit === "estouro";

const COLS_ANALITICAS = ["EMPRESA", "CLIENTE", "LOCALSERVICO", "NOMERONDA", "SITRONDA", "TURNO", "AREASUPERVISAO", "RE", "NOMEFUNC",
  "HRINIPROGRONDA", "HRINICIORONDA", "HRFIMRONDA", "NOMEPONTO", "TIPOOCORRENCIA", "MOTIVOOCORLOCAL", "SITOCORLOCAL", "DESCRICAOOCORRENCIA"];

function lerAnaliticas(linhas) {
  if (!Array.isArray(linhas)) return { erro: "Arquivo vazio." };
  const h = cabecalho(linhas, ["SITRONDA", "HRINIPROGRONDA", "CLIENTE"]);
  if (!h) return { erro: "Não achei as colunas SITRONDA, HRINIPROGRONDA e CLIENTE. É o relatório Rondas Analíticas?" };
  const I = h.idx, val = (l, k) => (k in I ? l[I[k]] : null);
  const mapa = new Map();
  let vazias = 0, ignoradas = 0;
  for (let i = h.linha + 1; i < linhas.length; i++) {
    const l = linhas[i];
    if (!Array.isArray(l)) continue;
    const cliente = texto(val(l, "CLIENTE")), prog = dataHora(val(l, "HRINIPROGRONDA"));
    if (!cliente && !prog) { if (l.some(c => c != null && c !== "")) vazias++; continue; }
    if (!cliente || !prog) { ignoradas++; continue; }
    const nome = texto(val(l, "NOMERONDA")), re = texto(val(l, "RE"));
    const chave = [norm(cliente), norm(nome), prog, re].join("|");
    let r = mapa.get(chave);
    if (!r) {
      r = { cliente, local: texto(val(l, "LOCALSERVICO")) || cliente, nome, turno: norm(val(l, "TURNO")) || "",
        area: texto(val(l, "AREASUPERVISAO")), empresa: texto(val(l, "EMPRESA")), sitronda: texto(val(l, "SITRONDA")),
        sit: situacao(val(l, "SITRONDA")), prog, ini: dataHora(val(l, "HRINICIORONDA")), fim: dataHora(val(l, "HRFIMRONDA")),
        re: re || null, func: texto(val(l, "NOMEFUNC")) || null, pontos: 0, tipo: "", motivo: "", sitocor: "", desc: "" };
      mapa.set(chave, r);
    }
    if (texto(val(l, "NOMEPONTO"))) r.pontos++;
    // a ocorrência vem repetida nas linhas da ronda: vale a primeira preenchida
    if (!r.tipo) r.tipo = texto(val(l, "TIPOOCORRENCIA"));
    if (!r.motivo) r.motivo = texto(val(l, "MOTIVOOCORLOCAL"));
    if (!r.sitocor) r.sitocor = texto(val(l, "SITOCORLOCAL"));
    if (!r.desc) r.desc = texto(val(l, "DESCRICAOOCORRENCIA"));
    if (!r.ini) r.ini = dataHora(val(l, "HRINICIORONDA"));
    if (!r.fim) r.fim = dataHora(val(l, "HRFIMRONDA"));
  }
  const rondas = [...mapa.values()].sort((a, b) => a.prog < b.prog ? -1 : a.prog > b.prog ? 1 : a.cliente.localeCompare(b.cliente, "pt-BR"));
  return { rondas, vazias, ignoradas, de: rondas.length ? rondas[0].prog.slice(0, 10) : null, ate: rondas.length ? rondas[rondas.length - 1].prog.slice(0, 10) : null };
}

// confere o que o navegador mandou (o servidor não confia na leitura feita lá)
const CAMPOS_RONDA = ["cliente", "local", "nome", "turno", "area", "empresa", "sitronda", "sit", "prog", "ini", "fim", "re", "func", "pontos", "tipo", "motivo", "sitocor", "desc"];
const DH = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
function validar(tipo, dados) {
  if (!Array.isArray(dados) || !dados.length) return { erro: "O relatório veio vazio." };
  const corta = (v, n) => v == null ? null : String(v).slice(0, n);
  if (tipo === "cadastradas") {
    const ok = [];
    for (const p of dados) {
      if (!p || typeof p !== "object" || !texto(p.local) || !texto(p.ponto)) return { erro: "Ponto de ronda sem cliente ou sem nome." };
      ok.push({ codigo: corta(p.codigo, 30), cliente: corta(texto(p.cliente) || texto(p.local), 160), local: corta(texto(p.local), 160), ponto: corta(texto(p.ponto), 200) });
    }
    return { dados: ok };
  }
  if (tipo === "analiticas") {
    const ok = [];
    for (const r of dados) {
      if (!r || typeof r !== "object" || !texto(r.cliente) || !DH.test(String(r.prog || ""))) return { erro: "Ronda sem cliente ou sem início programado." };
      const o = {};
      CAMPOS_RONDA.forEach(k => { o[k] = r[k] == null ? (k === "pontos" ? 0 : (k === "ini" || k === "fim" || k === "re" || k === "func") ? null : "") : r[k]; });
      ["cliente", "local", "nome", "area", "empresa", "func"].forEach(k => { if (o[k] != null) o[k] = corta(texto(o[k]), 160); });
      ["tipo", "motivo", "sitocor", "sitronda"].forEach(k => { o[k] = corta(texto(o[k]), 80); });
      o.desc = corta(texto(o.desc), 300);
      o.turno = corta(norm(o.turno), 20);
      o.re = o.re == null ? null : corta(texto(o.re), 20);
      o.sit = o.sitronda ? situacao(o.sitronda) : (SIT_NOME[r.sit] ? r.sit : "outra");
      o.ini = DH.test(String(o.ini || "")) ? o.ini : null;
      o.fim = DH.test(String(o.fim || "")) ? o.fim : null;
      o.pontos = Math.max(0, Math.min(999, Number(o.pontos) || 0));
      ok.push(o);
    }
    return { dados: ok };
  }
  return { erro: "Tipo de relatório desconhecido." };
}

// submotivo: texto livre; "." "R" e afins não dizem nada
function submotivo(s) {
  const t = texto(s);
  if (semAcento(t).replace(/[^a-z0-9]/gi, "").length < 3) return "Sem descrição";
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}
function contar(lista, f) {
  const m = new Map();
  lista.forEach(x => { const k = f(x); if (k == null) return; const n = norm(k); if (!m.has(n)) m.set(n, { nome: k, n: 0 }); m.get(n).n++; });
  return [...m.values()].sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, "pt-BR"));
}

// A área do filtro do painel vem da planilha do sistema ("OSEAS", "PAULO SERGIO"); a do relatório de rondas pode
// trazer acento ou o turno junto ("PAULO SÉRGIO", "OSEAS - DIURNO"). Sem acento e sem o " - TURNO", vale igual ou
// um começar pelo outro ("OSEAS" e "OSEAS SILVA").
function areaIgual(a, b) {
  const limpa = s => norm(s).replace(/\s*-\s*(DIURNO|NOTURNO)$/, "").trim();
  const x = limpa(a), y = limpa(b);
  if (!x || !y) return false;
  return x === y || x.startsWith(y + " ") || y.startsWith(x + " ");
}

// filtro: { de, ate (AAAA-MM-DD, pela data programada), turno ("DIURNO"/"NOTURNO"), area, cliente }
function filtrar(rondas, f) {
  f = f || {};
  return (rondas || []).filter(r => {
    const d = r.prog.slice(0, 10);
    if (f.de && d < f.de) return false;
    if (f.ate && d > f.ate) return false;
    if (f.turno && r.turno !== f.turno) return false;
    if (f.area && !areaIgual(r.area, f.area)) return false;
    if (f.cliente && norm(r.cliente) !== norm(f.cliente)) return false;
    return true;
  });
}

function resumoAnaliticas(rondas) {
  const L = rondas || [];
  const n = s => L.filter(r => r.sit === s).length;
  const clientesTurno = t => new Set(L.filter(r => r.turno === t).map(r => norm(r.cliente))).size;
  const pedem = L.filter(pedeJustificativa), est = L.filter(r => r.sit === "estouro"), perd = L.filter(naoFeita);
  const just = lista => { const o = { Justificada: 0, Pendente: 0, "Sem justificativa": 0 }; lista.forEach(r => { o[justificativa(r.sitocor)]++; }); return o; };
  const dur = L.map(r => feita(r) ? minutosEntre(r.ini, r.fim) : null).filter(m => m != null && m >= 0 && m <= 24 * 60);
  const comOcorrencia = L.filter(r => r.motivo || r.desc);
  // por cliente
  const pc = new Map();
  L.forEach(r => {
    const k = norm(r.cliente);
    if (!pc.has(k)) pc.set(k, { cliente: r.cliente, turnos: new Set(), areas: new Set(), total: 0, feitas: 0, naoFeitas: 0, estouro: 0, semJust: 0, dur: [] });
    const c = pc.get(k);
    c.total++; if (r.turno) c.turnos.add(r.turno); if (r.area) c.areas.add(r.area);
    if (feita(r)) c.feitas++; if (naoFeita(r)) c.naoFeitas++; if (r.sit === "estouro") c.estouro++;
    if (pedeJustificativa(r) && justificativa(r.sitocor) === "Sem justificativa") c.semJust++;
    const m = feita(r) ? minutosEntre(r.ini, r.fim) : null; if (m != null && m >= 0 && m <= 1440) c.dur.push(m);
  });
  const porCliente = [...pc.values()].map(c => ({ cliente: c.cliente, turnos: [...c.turnos].sort(), areas: [...c.areas].sort(), total: c.total, feitas: c.feitas, naoFeitas: c.naoFeitas,
    estouro: c.estouro, semJust: c.semJust, pct: c.total ? c.feitas / c.total : null, tempoMedio: c.dur.length ? c.dur.reduce((a, b) => a + b, 0) / c.dur.length : null }))
    .sort((a, b) => (a.pct == null) - (b.pct == null) || a.pct - b.pct || b.total - a.total);
  return {
    total: L.length,
    feitas: L.filter(feita).length, naoFeitas: perd.length,
    realizadas: n("realizada"), concluidas: n("concluida"), estouro: est.length, outras: n("outra"),
    clientes: new Set(L.map(r => norm(r.cliente))).size,
    clientesDiurno: clientesTurno("DIURNO"), clientesNoturno: clientesTurno("NOTURNO"),
    // o mesmo cliente pode ter ronda nos dois turnos: Diurno + Noturno − ambos = clientes
    clientesAmbos: (() => { const d = new Set(L.filter(r => r.turno === "DIURNO").map(r => norm(r.cliente))); return new Set(L.filter(r => r.turno === "NOTURNO" && d.has(norm(r.cliente))).map(r => norm(r.cliente))).size; })(),
    estouroJust: just(est), naoFeitasJust: just(perd), pedemJust: just(pedem), totalPedem: pedem.length,
    tempoMedio: dur.length ? dur.reduce((a, b) => a + b, 0) / dur.length : null, tempoAmostra: dur.length,
    motivos: contar(comOcorrencia, r => r.motivo || "Sem motivo"),
    submotivos: contar(comOcorrencia, r => submotivo(r.desc)),
    porCliente
  };
}

const API = { dataHora, minutosEntre, lerCadastradas, resumoCadastradas, lerAnaliticas, resumoAnaliticas, validar, filtrar, areaIgual,
  situacao, feita, naoFeita, justificativa, pedeJustificativa, submotivo, norm, SIT_NOME, COLS_ANALITICAS };
if (typeof module !== "undefined" && module.exports) module.exports = API;
else raiz.RondaRegras = API;
})(typeof window !== "undefined" ? window : globalThis);
