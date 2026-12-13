// api/_aso_documento.js — lê um documento do ASO (foto ou PDF, 1 colaborador por vez), tira a
// matrícula, o nome e a data do exame, e devolve pronto para conferir. Tudo processado aqui mesmo,
// sem mandar o documento para nenhum serviço de fora: OCR local (tesseract.js, com o dicionário de
// português já dentro do repositório, em vendor/tessdata) e nada do arquivo é gravado em lugar
// nenhum — só o texto lido existe, e só durante este pedido; o arquivo em si nunca chega a tocar o
// disco nem o banco.
"use strict";

const path = require("path");
const { createWorker, OEM } = require("tesseract.js");
const { PDFDocument, PDFName } = require("pdf-lib");

const TESSDATA = path.join(__dirname, "..", "vendor", "tessdata");

function ehPdf(buf) {
  return buf.length > 4 && buf.slice(0, 5).toString("latin1") === "%PDF-";
}

// o documento chega como foto (às vezes dentro de um PDF de 1 página): tira a maior imagem JPEG
// embutida na página, sem precisar redesenhar/renderizar o PDF (sem canvas nativo)
async function imagemDoPdf(buf) {
  let doc;
  try { doc = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false }); }
  catch (e) { throw new Error("Não consegui abrir esse PDF."); }
  let melhor = null;
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    const dict = obj && obj.dict;
    if (!dict || typeof dict.get !== "function") continue;
    const subtipo = dict.get(PDFName.of("Subtype"));
    if (!subtipo || subtipo.toString() !== "/Image") continue;
    const filtro = dict.get(PDFName.of("Filter"));
    const nomes = filtro && Array.isArray(filtro.array) ? filtro.array.map(f => f.toString()) : [filtro && filtro.toString()];
    if (!nomes.includes("/DCTDecode")) continue;   // só imagem já em JPEG (foto escaneada): sem reconstrução de pixel
    const bytes = typeof obj.getContents === "function" ? obj.getContents() : obj.contents;
    if (bytes && bytes.length && (!melhor || bytes.length > melhor.length)) melhor = bytes;
  }
  if (!melhor) throw new Error("Não consegui ler esse PDF (precisa ter uma foto/imagem dentro). Tente anexar a foto do ASO direto em JPG.");
  return Buffer.from(melhor);
}

let workerPromise = null;
function pegaWorker() {
  if (!workerPromise) {
    workerPromise = createWorker("por", OEM.LSTM_ONLY, { langPath: TESSDATA, gzip: false, cacheMethod: "none" });
  }
  return workerPromise;
}
// só para os testes: cada teste parte de um worker novo
function _resetWorker() { workerPromise = null; }

// Buffer do arquivo (JPG ou PDF) -> texto lido. Nada do que entra aqui é salvo em disco ou no banco.
async function lerTexto(buf, mime) {
  const imagem = (ehPdf(buf) || /pdf/i.test(String(mime || ""))) ? await imagemDoPdf(buf) : buf;
  const w = await pegaWorker();
  const { data } = await w.recognize(imagem);
  return data.text || "";
}

// ---------- tira matrícula, nome e a data do exame do texto já lido (parte pura, sem OCR) ----------

function achaMatricula(t) {
  const m = String(t || "").match(/matr[ií1l]cula[^0-9]{0,10}(\d{3,8})/i);
  return m ? m[1] : null;
}

// "Nome:" (a etiqueta pode vir em qualquer caixa) seguido, na mesma linha ou na próxima, pelo nome
// em maiúsculas (como o documento imprime) de pelo menos 2 palavras
function achaNome(t) {
  const texto = String(t || "");
  const marca = texto.match(/\bnome\b\s*[:\-]?/i);
  if (!marca) return null;
  const resto = texto.slice(marca.index + marca[0].length);
  const m = resto.match(/^\s*\n?\s*([A-ZÀ-ÚÇ][A-ZÀ-ÚÇ' ]{3,80}[A-ZÀ-ÚÇ])\b/);
  if (!m) return null;
  const nome = m[1].replace(/\s+/g, " ").trim();
  return nome.split(" ").length >= 2 ? nome : null;
}

function dataReal(iso) {
  const d = new Date(iso + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === iso;
}

// todo "dd/mm/aaaa" do texto, tirando a data de nascimento; perto de "Avaliação/Exame/Cod" vem primeiro
function achaDatasExame(t) {
  const texto = String(t || "");
  const re = /(\d{2})\/(\d{2})\/(\d{4})/g;
  const vistas = new Map();
  let m;
  while ((m = re.exec(texto))) {
    const [bruta, d, mo, a] = m;
    const antes = texto.slice(Math.max(0, m.index - 20), m.index);
    const depois = texto.slice(m.index + bruta.length, m.index + bruta.length + 80);
    if (/nasc/i.test(antes)) continue;                        // data de nascimento, não é a do exame
    const iso = `${a}-${mo}-${d}`;
    if (!dataReal(iso)) continue;                             // data impossível (OCR errou um dígito)
    const pertoDoExame = /avali|exame|cod\s*0?\d/i.test(depois) || /avali|exame|cod\s*0?\d/i.test(antes);
    if (!vistas.has(iso) || pertoDoExame) vistas.set(iso, pertoDoExame);
  }
  const datas = [...vistas.keys()].sort();
  const preferida = [...vistas.entries()].find(([, p]) => p);
  return { datas, sugerida: (preferida && preferida[0]) || datas[datas.length - 1] || null };
}

function extrairCampos(texto) {
  const { datas, sugerida } = achaDatasExame(texto);
  return { matricula: achaMatricula(texto), nome: achaNome(texto), datas_candidatas: datas, data_sugerida: sugerida };
}

module.exports = { lerTexto, extrairCampos, achaMatricula, achaNome, achaDatasExame, _resetWorker };
