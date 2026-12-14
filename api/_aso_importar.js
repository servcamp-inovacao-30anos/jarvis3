// api/_aso_importar.js — importa relatórios em Excel para o ASO da Programação de Férias. Dois formatos, reconhecidos pelo cabeçalho:
//   1. "Relação de exames a vencer": Código, Nome do Funcionario, Últ.Exame  → casa por código + nome.
//   2. "Convocação de Exames":        Empresa, Nome, Refazer em              → casa por empresa + nome; o último periódico
//      é "Refazer em" menos 365 dias (o mesmo prazo que o ASO usa: vence = último + 365).
// Compara com o que está no banco. Não grava nada aqui:
// quem grava é a rota (api/_ferias.js, t=aso-importar), depois que a pessoa conferiu a lista.
"use strict";

const XLSX = require("xlsx");

const semAcento = s => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "");
const chave = s => semAcento(s).toLowerCase().replace(/[^a-z0-9]/g, "");        // "Últ.Exame" -> "ultexame"
const nomeNorm = s => semAcento(s).toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

const ehCodigo = c => /^(codigo|re|matricula)$/.test(c);
const ehNome = c => /^nome(do)?(funcionario|colaborador)?$/.test(c);
const ehEmpresa = c => c === "empresa";
const ehRefazer = c => /^refazer(em)?$/.test(c);
const ehData = c => /^(ult(imo)?(s)?(exame|periodico)|dataultimoexame|dataultexame)$/.test(c);

const dois = n => String(n).padStart(2, "0");
// serial do Excel, Date, "dd/mm/aaaa" ou "aaaa-mm-dd" -> "aaaa-mm-dd" (ou "" se vazio, null se não entendi)
function lerData(v) {
  if (v == null || v === "") return "";
  if (v instanceof Date) return isNaN(v) ? null : `${v.getFullYear()}-${dois(v.getMonth() + 1)}-${dois(v.getDate())}`;
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    return d && d.y ? `${d.y}-${dois(d.m)}-${dois(d.d)}` : null;
  }
  const t = String(v).trim();
  if (!t) return "";
  let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${dois(m[2])}-${dois(m[1])}`;
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}
function dataReal(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === v;
}

const DIA = 86400000;
// "Refazer em" (serial/Date/texto) -> último periódico = 365 dias antes. "" se vazio ou "sem histórico"; null se não entendi.
function ultimoDoRefazer(v) {
  if (typeof v === "string" && /^\s*sem\b/i.test(v)) return "";
  const d = lerData(v);
  if (!d) return d;
  if (!dataReal(d)) return null;
  return new Date(Date.parse(d + "T00:00:00Z") - 365 * DIA).toISOString().slice(0, 10);
}
// "Serv Camp Terceirização… (Serv Camp Facilities)" -> "FACILITES"; "… (Serv Camp)" -> "SERV CAMP"; desconhecida -> null
function grupoEmpresa(e) {
  const t = semAcento(e).toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!t) return null;
  if (t.includes("facilit")) return "FACILITES";
  if (t.includes("servcamp")) return "SERV CAMP";
  return null;
}

// Lê o arquivo (Buffer). O relatório repete o cabeçalho a cada cliente: cada bloco é lido com o seu próprio cabeçalho.
function lerRelatorio(buf) {
  let wb;
  try { wb = XLSX.read(buf, { type: "buffer", cellDates: false }); } catch (e) { throw new Error("Não consegui abrir o arquivo. Envie o relatório em Excel (.xlsx)."); }
  const linhas = [];
  let achouCabecalho = false;
  for (const nomeAba of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[nomeAba], { header: 1, raw: true, defval: null });
    let col = null;
    rows.forEach((r, i) => {
      const ks = r.map(chave);
      const iC = ks.findIndex(ehCodigo), iN = ks.findIndex(ehNome), iD = ks.findIndex(ehData);
      const iE = ks.findIndex(ehEmpresa), iR = ks.findIndex(ehRefazer);
      if (iC >= 0 && iN >= 0 && iD >= 0) { col = { tipo: "codigo", c: iC, n: iN, d: iD }; achouCabecalho = true; return; }
      if (iE >= 0 && iN >= 0 && iR >= 0) { col = { tipo: "empresa", e: iE, n: iN, d: iR }; achouCabecalho = true; return; }
      if (!col) return;
      const nome = String(r[col.n] == null ? "" : r[col.n]).trim();
      if (col.tipo === "empresa") {
        const empresa = String(r[col.e] == null ? "" : r[col.e]).trim();
        if (!nome || !empresa) return;
        linhas.push({ linha: i + 1, codigo: null, empresa, nome, bruto: r[col.d], refazer: true });
        return;
      }
      const cod = r[col.c];
      const num = typeof cod === "number" ? cod : (/^\d+$/.test(String(cod == null ? "" : cod).trim()) ? Number(String(cod).trim()) : NaN);
      if (!Number.isInteger(num) || num <= 0) return;     // linhas de total, cliente, em branco…
      linhas.push({ linha: i + 1, codigo: num, nome, bruto: r[col.d] });
    });
  }
  if (!achouCabecalho) throw new Error("Não achei as colunas neste arquivo. Use o relatório com Código, Nome do Funcionario e Últ.Exame, ou o de Convocação de Exames com Empresa, Nome e Refazer em.");
  return linhas;
}

// nome do relatório x nome do cadastro: igual, ou um é o outro cortado (o relatório às vezes corta nomes longos)
function mesmoNome(a, b) {
  const x = nomeNorm(a), y = nomeNorm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [curto, longo] = x.length <= y.length ? [x, y] : [y, x];
  return curto.split(" ").length >= 2 && (longo === curto || longo.startsWith(curto + " "));
}

// linhas: do relatório · cadastro: [{id,codigo,nome}] · asoAtual: Map(funcionario_id -> "aaaa-mm-dd"|null) · hoje: "aaaa-mm-dd"
function planejar(linhas, cadastro, asoAtual, hoje) {
  const porCodigo = new Map(), porNome = new Map();
  cadastro.forEach(f => {
    if (!porCodigo.has(f.codigo)) porCodigo.set(f.codigo, []);
    porCodigo.get(f.codigo).push(f);
    const n = nomeNorm(f.nome);
    if (!porNome.has(n)) porNome.set(n, []);
    porNome.get(n).push(f);
  });

  // o mesmo código duas vezes no arquivo: vale a data mais recente
  const unicos = new Map();
  let repetidos = 0;
  linhas.forEach(l => {
    const d = l.refazer ? ultimoDoRefazer(l.bruto) : lerData(l.bruto);
    const k = l.refazer ? "E|" + (grupoEmpresa(l.empresa) || l.empresa) + "|" + nomeNorm(l.nome) : "C|" + l.codigo;
    const ant = unicos.get(k);
    if (!ant) { unicos.set(k, { ...l, data: d }); return; }
    repetidos++;
    if (d && (!ant.data || d > ant.data)) unicos.set(k, { ...l, data: d });
  });

  const itens = [];
  for (const l of unicos.values()) {
    const base = { codigo: l.codigo, nome: l.nome, nova: l.data || null, linha: l.linha };
    if (l.refazer) base.empresa = l.empresa;
    if (l.data === "") { itens.push({ ...base, status: "sem_data" }); continue; }
    if (l.data === null || !dataReal(l.data) || l.data < "2000-01-01" || l.data > hoje) { itens.push({ ...base, status: "data_invalida", nova: null, bruto: String(l.bruto) }); continue; }
    let f;
    if (l.refazer) {
      // empresa + nome: o nome precisa bater e a empresa também (quando as duas são conhecidas)
      const g = grupoEmpresa(l.empresa);
      const mesmos = [].concat(...[...porNome.entries()].filter(([n]) => n === nomeNorm(l.nome) || mesmoNome(n, l.nome)).map(e => e[1]));
      if (!mesmos.length) { itens.push({ ...base, status: "sem_cadastro" }); continue; }
      f = mesmos.find(c => { const gc = grupoEmpresa(c.empresa); return !g || !gc || g === gc; });
      if (!f) { itens.push({ ...base, status: "empresa_diferente", nome_sistema: mesmos[0].nome, empresa_sistema: mesmos[0].empresa }); continue; }
      base.codigo = f.codigo;
    } else {
      const cands = porCodigo.get(l.codigo) || [];
      if (!cands.length) { itens.push({ ...base, status: "sem_cadastro" }); continue; }
      f = cands.find(c => mesmoNome(c.nome, l.nome));
      if (!f) { itens.push({ ...base, status: "nome_diferente", nome_sistema: cands[0].nome }); continue; }
    }
    const atual = asoAtual.get(f.id) || null;
    const x = { ...base, funcionario_id: f.id, nome_sistema: f.nome, atual };
    if (atual === l.data) x.status = "igual";
    else if (atual && atual > l.data) x.status = "mais_antiga";      // o sistema já tem uma data mais nova: fica a do sistema
    else x.status = "atualizar";
    itens.push(x);
  }
  const resumo = { lidas: linhas.length, repetidos };
  itens.forEach(i => { resumo[i.status] = (resumo[i.status] || 0) + 1; });
  return { itens, resumo };
}

module.exports = { lerRelatorio, planejar, lerData, mesmoNome, nomeNorm, ultimoDoRefazer, grupoEmpresa };
