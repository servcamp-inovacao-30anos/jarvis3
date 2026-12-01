// api/_demissoes_regras.js — leitura do "Relatório de Demissão" do SAR2G (regras puras, sem banco e
// sem a biblioteca xlsx: o navegador lê o .xlsx e manda as linhas como lista de listas, com
// sheet_to_json({header:1, raw:true}), e é aqui que elas viram demissões). test/demissoes.test.js.
//
// O que mais importa:
//   • a data que conta é a DTDEMISSAO;
//   • um contrato por empresa + RE + admissão: o RE é reaproveitado depois de uma demissão, e
//     reimportar o mesmo período atualiza a linha em vez de duplicar;
//   • o CPF e a observação do desligamento existem no arquivo e NÃO saem daqui: o painel não precisa
//     deles, e dado pessoal que não serve para nada não se guarda.
"use strict";

const DIA = 86400000;
const norm = s => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

function dataValida(a, m, d) {
  const s = a + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  const t = new Date(s + "T12:00:00Z");
  return !isNaN(t) && t.toISOString().slice(0, 10) === s ? s : null;
}
// Data do Excel → "AAAA-MM-DD". O relatório traz número serial (46281 = 15/09/2026): o serial não tem
// fuso, então não corre o risco de virar o dia anterior. Texto ISO e dd/mm/aaaa (ordem brasileira)
// também valem; Date (de quem leu com cellDates) usa o dia local, que é o que o Excel mostra.
function isoData(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") {
    if (!isFinite(v) || v < 20000 || v > 80000) return null; // fora de 1954..2119 não é data
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * DIA).toISOString().slice(0, 10);
  }
  if (v instanceof Date) return isNaN(v) ? null : dataValida(v.getFullYear(), v.getMonth() + 1, v.getDate());
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return dataValida(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return dataValida(m[3], m[2], m[1]);
  return null;
}

// Colunas do relatório. A primeira de cada lista é o nome que o SAR2G usa hoje.
const COLUNAS = {
  re: ["RE"], nome: ["NOMEFUNCIONARIO", "NOME", "FUNCIONARIO"], cargo: ["DESC_CARGO", "DESCCARGO"],
  dt_admissao: ["DTADMISSAO"], dt_demissao: ["DTDEMISSAO"], experiencia: ["EXPERIENCIA"],
  motivo: ["DESC_MOTIVODEMISSAO", "DESCMOTIVODEMISSAO"], causa: ["CAUSARESCISAO"], tipo_mov: ["TPDESLIGA"],
  cod_empresa: ["COD_EMPRESA", "CODEMPRESA"], empresa: ["EMPRESA"], vinculo: ["VINCULO"], supervisor: ["AREASUPERVISAO"]
};
const OBRIGATORIAS = ["re", "nome", "dt_admissao", "dt_demissao"];
// Colunas gravadas, sempre todas e nesta ordem: o PostgREST recusa um lote com objetos de chaves diferentes.
const CAMPOS = ["cod_empresa", "re", "dt_admissao", "dt_demissao", "nome", "cargo", "empresa", "vinculo", "supervisor", "motivo", "causa", "tipo_mov", "experiencia"];
const CHAVE = "cod_empresa,re,dt_admissao";
const TAMANHO = { nome: 120, cargo: 80, motivo: 80, causa: 80, tipo_mov: 40, empresa: 80, vinculo: 40, supervisor: 80 };
const texto = (v, n) => { const s = String(v == null ? "" : v).replace(/\s+/g, " ").trim(); return s ? s.slice(0, n) : null; };
const inteiro = v => { const s = String(v == null ? "" : v).trim(); return /^\d{1,9}(\.0+)?$/.test(s) ? parseInt(s, 10) : null; };
const chaveDe = d => (d.cod_empresa || 0) + "|" + d.re + "|" + d.dt_admissao;

/* Linhas da planilha → { demissoes, ignoradas, vazias, de, ate } ou { erro }.
   O cabeçalho é a primeira linha que tem DTDEMISSAO: aguenta título ou linha em branco antes dele.
   Se o arquivo repetir um contrato, vale a última linha. */
function lerRelatorio(linhas) {
  const L = Array.isArray(linhas) ? linhas : [];
  const iCab = L.findIndex(r => Array.isArray(r) && r.some(c => norm(c) === "DTDEMISSAO"));
  if (iCab < 0) return { erro: "Não achei a coluna DTDEMISSAO. Confira se é o Relatório de Demissão do SAR2G.", demissoes: [], ignoradas: [] };
  const cab = L[iCab].map(norm);
  const pos = {};
  Object.keys(COLUNAS).forEach(k => { const i = cab.findIndex(c => COLUNAS[k].includes(c)); if (i >= 0) pos[k] = i; });
  const faltam = OBRIGATORIAS.filter(k => pos[k] == null);
  if (faltam.length) return { erro: "Faltam colunas no relatório: " + faltam.map(k => COLUNAS[k][0]).join(", ") + ".", demissoes: [], ignoradas: [] };
  const porChave = new Map(), ignoradas = [];
  let vazias = 0;
  L.slice(iCab + 1).forEach((r, i) => {
    if (!Array.isArray(r) || r.every(c => c == null || String(c).trim() === "")) { vazias++; return; }
    const g = k => (pos[k] == null ? null : r[pos[k]]);
    const linha = iCab + i + 2; // como o Excel numera
    const exp = norm(g("experiencia"));
    const d = {
      cod_empresa: inteiro(g("cod_empresa")) || 0, re: inteiro(g("re")),
      dt_admissao: isoData(g("dt_admissao")), dt_demissao: isoData(g("dt_demissao")),
      nome: texto(g("nome"), TAMANHO.nome), cargo: texto(g("cargo"), TAMANHO.cargo),
      empresa: texto(g("empresa"), TAMANHO.empresa), vinculo: texto(g("vinculo"), TAMANHO.vinculo),
      supervisor: texto(g("supervisor"), TAMANHO.supervisor), motivo: texto(g("motivo"), TAMANHO.motivo),
      causa: texto(g("causa"), TAMANHO.causa), tipo_mov: texto(g("tipo_mov"), TAMANHO.tipo_mov),
      experiencia: exp === "SIM" ? true : (exp === "NAO" ? false : null)
    };
    let falha = null;
    if (!d.re) falha = "sem RE";
    else if (!d.nome) falha = "sem nome";
    else if (!d.dt_admissao) falha = "data de admissão inválida";
    else if (!d.dt_demissao) falha = "data de demissão inválida";
    else if (d.dt_demissao < d.dt_admissao) falha = "demissão antes da admissão";
    if (falha) { ignoradas.push({ linha, motivo: falha, nome: d.nome || "" }); return; }
    porChave.set(chaveDe(d), d);
  });
  const demissoes = [...porChave.values()].sort((a, b) => a.dt_demissao.localeCompare(b.dt_demissao) || a.re - b.re);
  return {
    demissoes, ignoradas, vazias,
    de: demissoes.length ? demissoes[0].dt_demissao : null,
    ate: demissoes.length ? demissoes[demissoes.length - 1].dt_demissao : null
  };
}

/* Compara o arquivo com o que já está no banco.
   novas: contrato que não existia; atualizadas: existia com algum campo diferente; iguais: nada muda.
   sumiram: estava no banco, é de uma empresa do arquivo e tem a demissão dentro do período do arquivo,
   mas não veio nele (demissão cancelada ou corrigida no SAR2G). Só sai do banco se a pessoa pedir. */
function comparar(arquivo, banco) {
  const atuais = new Map((banco || []).map(d => [chaveDe(d), d]));
  const igual = (a, b) => CAMPOS.every(c => String(a[c] == null ? "" : a[c]) === String(b[c] == null ? "" : b[c]));
  const novas = [], atualizadas = [];
  let iguais = 0;
  const noArquivo = new Set();
  arquivo.demissoes.forEach(d => {
    const k = chaveDe(d);
    noArquivo.add(k);
    const b = atuais.get(k);
    if (!b) novas.push(d);
    else if (!igual(d, b)) atualizadas.push(d);
    else iguais++;
  });
  const empresas = new Set(arquivo.demissoes.map(d => d.cod_empresa || 0));
  const sumiram = arquivo.de ? (banco || []).filter(b => empresas.has(b.cod_empresa || 0) && b.dt_demissao >= arquivo.de && b.dt_demissao <= arquivo.ate && !noArquivo.has(chaveDe(b))) : [];
  return { novas, atualizadas, iguais, sumiram };
}

// Linha pronta para gravar: sempre as mesmas colunas, na mesma ordem.
const paraGravar = (d, extra) => { const o = {}; CAMPOS.forEach(c => { o[c] = d[c] == null ? null : d[c]; }); return Object.assign(o, extra || {}); };

const porMes = demissoes => { const m = {}; demissoes.forEach(d => { const k = d.dt_demissao.slice(0, 7); m[k] = (m[k] || 0) + 1; }); return m; };

module.exports = { isoData, lerRelatorio, comparar, paraGravar, porMes, chaveDe, COLUNAS, CAMPOS, CHAVE };
