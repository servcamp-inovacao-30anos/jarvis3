// api/import.js — a única porta de entrada de dados do Painel ServCamp.
//
// Aceita a planilha por DOIS caminhos, que terminam no mesmo lugar:
//
//   1) JSON  (Content-Type: application/json)
//      É o upload manual: o navegador lê o Excel, interpreta e manda o
//      DASHBOARD_DATA pronto. Comportamento inalterado desde sempre.
//
//   2) ARQUIVO (Content-Type: ...spreadsheet / octet-stream)
//      É a coleta automática: manda-se o .xlsx cru e QUEM INTERPRETA É AQUI,
//      via api/_parse.js. Existe porque a leitura da planilha morava só no
//      navegador, e isso obrigava uma pessoa a estar com a tela aberta para
//      qualquer dado entrar no sistema. Sem este caminho, automatizar é
//      impossível — não há o que chamar.
//
// O _parse.js é cópia caractere a caractere do parser do index.html, e as duas
// pontas usam xlsx 0.18.5, então os dois caminhos produzem o mesmo resultado
// para o mesmo arquivo.
//
// Envio automático exige o cabeçalho x-ingest-token igual à env INGEST_TOKEN
// (o robô não faz login, então não tem token de sessão).
//
// Envio pelo painel em etapas (23/11/2026). Com o banco lento, salvar a planilha e atualizar os módulos num
// pedido só passava dos 60 s da Vercel: voltava HTTP 504 com a planilha já salva, e a tela dizia que não tinha
// sido. Agora o painel manda:
//   POST /api/import?etapas=cliente     salva a planilha (o que as outras telas carregam) e volta logo
//   POST /api/import?etapa=faltas       Faltas x Medidas (sem os dias da Ficha)
//   POST /api/import?etapa=dias[&de=RE] os dias da Ficha, em partes: a resposta diz de que RE continuar
//   POST /api/import?etapa=ponto        Monitoramento de ponto
// Cada pedido tem os próprios 60 s. Sem "etapas=cliente" (coleta automática, tela antiga em cache), tudo
// continua num pedido só, como antes.

const _auth = require("./_auth");
const crypto = require("crypto");

const ETAPAS = ["faltas", "dias", "ponto"];
const PRAZO_DIAS_MS = 30000; // a etapa dos dias para aqui e devolve de onde continuar (a Vercel corta em 60 s)
const ESPERA_RESUMOS_MS = 15000; // série do quadro e Saúde do Cliente: a próxima planilha refaz se não der tempo

const esperar = ms => new Promise(r => setTimeout(r, ms).unref?.());

// Uma etapa do envio pelo painel. A planilha já foi salva no pedido principal: aqui só o módulo.
async function rodarEtapa(etapa, req, res, data) {
  try {
    if (etapa === "ponto") {
      const ponto = require("./_ponto");
      return res.status(200).json({ ok: true, etapa, ponto: await ponto.materializar(data, { ator: ponto.usuarioDoToken(req) }) });
    }
    const faltas = require("./_faltas");
    if (etapa === "faltas") return res.status(200).json({ ok: true, etapa, faltas_medidas: await faltas.materializar(data, { dias: false }) });
    return res.status(200).json({ ok: true, etapa, dias: await faltas.gravarDias(data, { de: req.query.de, prazoMs: PRAZO_DIAS_MS }) });
  } catch (e) {
    const msg = String((e && e.message) || e);
    console.error(`[import] etapa ${etapa} falhou: ${msg}`);
    return res.status(500).json({ error: msg.slice(0, 200), etapa });
  }
}

// Obter o corpo CRU, em bytes, sem depender de como o ambiente se comporta.
//
// A Vercel já consome o stream para preencher req.body, e o que ela entrega
// varia com o Content-Type: objeto (json), texto, ou Buffer (desconhecido).
// Se o stream já foi consumido, esperar por req.on("data") devolveria vazio —
// e o .xlsx chegaria como zero byte. Por isso aproveitamos req.body quando ele
// existe, e só lemos do stream quando não existe (execução local, por ex.).
function lerCorpo(req) {
  const b = req.body;
  if (Buffer.isBuffer(b)) return Promise.resolve(b);
  if (typeof b === "string") return Promise.resolve(Buffer.from(b, "utf8"));
  if (b && typeof b === "object") return Promise.resolve(Buffer.from(JSON.stringify(b), "utf8"));
  return new Promise((resolve, reject) => {
    const partes = [];
    let total = 0;
    req.on("data", c => {
      total += c.length;
      // A Vercel já corta o corpo bem antes disto; o limite aqui é só para
      // falhar com mensagem clara em vez de estourar a memória.
      if (total > 12 * 1024 * 1024) { reject(new Error("Arquivo grande demais (limite 12 MB).")); return; }
      partes.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(partes)));
    req.on("error", reject);
  });
}

const SB = () => ({
  url: process.env.SUPABASE_URL,
  key: process.env.SUPABASE_SERVICE_ROLE_KEY
});

// Dados que só o módulo Faltas x Medidas usa e que ele guarda em tabela própria
// (fm_dias e as ocorrências no registro). Ficam fora do snapshot, que é grande e
// baixado por toda tela: com as ocorrências (milhares de linhas) o insert estourava.
function semFichaDias(data) {
  const copia = { ...data };
  delete copia.fichaDias;
  delete copia.ocorrencias;
  delete copia.demissoes; // guia DEMISSÕES: vai para rh_demissoes (api/_demissoes.js), não para o snapshot
  return copia;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido. Use POST." });
  }

  const { url: SUPABASE_URL, key: SUPABASE_SERVICE_ROLE_KEY } = SB();
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(500).json({
      error: "SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configuradas nas variáveis de ambiente da Vercel."
    });
  }
  const headers = {
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json"
  };

  const ctype = String((req.headers && req.headers["content-type"]) || "").toLowerCase();
  // Upload manual comprimido: o navegador manda o JSON em gzip para caber no
  // limite de 4,5 MB do corpo da Vercel. Continua sendo o caminho manual.
  const ehGzip = String((req.headers && req.headers["x-conteudo"]) || "").toLowerCase() === "json-gzip";
  const ehArquivo = !ehGzip && ctype.indexOf("json") < 0;
  const q = req.query || {};
  const etapa = String(q.etapa || "");
  if (etapa && (ETAPAS.indexOf(etapa) < 0 || ehArquivo)) return res.status(400).json({ error: "Etapa desconhecida: " + etapa });
  const clienteConduz = String(q.etapas || "") === "cliente" && !ehArquivo; // a tela manda os módulos depois

  // ── quem pode entrar ──────────────────────────────────────────────────────
  const tokenRobo = String((req.headers && req.headers["x-ingest-token"]) || "");
  const esperado = process.env.INGEST_TOKEN || "";
  let origem = "manual";
  if (ehArquivo) {
    // Envio de arquivo é sempre automático e nunca tem sessão: exige o token
    // dedicado. Comparação em tempo constante para não vazar o segredo pelo
    // tempo de resposta.
    const a = Buffer.from(tokenRobo), b = Buffer.from(esperado);
    const ok = esperado && a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!ok) return res.status(401).json({ error: "Token de coleta inválido ou ausente." });
    origem = "robo";
  } else {
    const _ga = _auth.requireAuth(req);
    if (!_ga.ok) return res.status(401).json({ error: "Não autenticado." });
    if (await _auth.recusarSeBloqueado(req, res, _ga)) return; // bloqueado na Configuração
  }

  // ── obter os dados já interpretados ───────────────────────────────────────
  let bruto;
  try { bruto = await lerCorpo(req); }
  catch (e) { return res.status(413).json({ error: String(e.message || e) }); }

  let data, sourceFilename;
  if (ehArquivo) {
    sourceFilename = String((req.headers && req.headers["x-arquivo"]) || "coleta-automatica.xlsx").slice(0, 200);
    if (!bruto.length) return res.status(400).json({ error: "Arquivo vazio." });
    try {
      const XLSX = require("xlsx");
      const P = require("./_parse");
      data = P.buildDataFromWorkbook(XLSX.read(bruto, { type: "buffer", cellDates: true }));
    } catch (e) {
      return res.status(400).json({ error: "Não consegui ler a planilha.", details: String(e.message || e).slice(0, 300) });
    }
  } else {
    if (ehGzip) {
      try { bruto = require("zlib").gunzipSync(bruto, { maxOutputLength: 200 * 1024 * 1024 }); }
      catch (e) { return res.status(400).json({ error: "Corpo comprimido inválido." }); }
    }
    let body;
    try { body = JSON.parse(bruto.toString("utf8")); }
    catch (e) { return res.status(400).json({ error: "Corpo da requisição não é um JSON válido." }); }
    data = body && body.data;
    sourceFilename = (body && body.source_filename) || null;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return res.status(400).json({ error: 'Campo "data" ausente ou inválido. Esperado um objeto (o DASHBOARD_DATA inteiro).' });
    }
  }
  if (etapa) return rodarEtapa(etapa, req, res, data);

  let rowCount = 0;
  for (const key of Object.keys(data)) {
    if (Array.isArray(data[key])) rowCount += data[key].length;
  }

  // ── travas de sanidade ────────────────────────────────────────────────────
  // Automação sem estas travas não entrega dado consistente: entrega dado ruim
  // mais rápido e sem ninguém olhando. Só valem para a coleta automática — o
  // upload manual tem uma pessoa vendo a tela e decidindo.
  const fingerprint = crypto.createHash("sha256").update(JSON.stringify(data)).digest("hex");
  if (ehArquivo) {
    if (!Array.isArray(data.ativos) || !data.ativos.length) {
      return res.status(422).json({
        error: "Planilha sem a aba FUNCIONARIOS ATIVOS (ou vazia). Nada foi gravado — a base anterior continua no ar."
      });
    }
    // compara com o último envio: quedas bruscas quase sempre são exportação
    // pela metade, não a empresa encolhendo
    let ant = null;
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/dashboard_snapshots?select=row_count,fingerprint&order=created_at.desc&limit=1`, { headers });
      if (r.ok) { const j = await r.json(); ant = (j && j[0]) || null; }
    } catch (e) { /* sem referência anterior: segue e grava */ }

    if (ant && ant.fingerprint === fingerprint) {
      // Nada mudou desde a última coleta. Com coleta de hora em hora isso será
      // o caso mais comum: gravar cópias idênticas só engorda a base.
      return res.status(200).json({ ok: true, ignorado: "sem alteração desde a última coleta", row_count: rowCount });
    }
    if (ant && ant.row_count && rowCount < ant.row_count * 0.5 && String(req.headers["x-forcar"] || "") !== "1") {
      return res.status(409).json({
        error: "Planilha suspeita: " + rowCount + " linhas contra " + ant.row_count + " da anterior (queda acima de 50%). " +
               "Nada foi gravado. Se a queda for real, reenvie com o cabeçalho x-forcar: 1."
      });
    }
  }

  let supabaseResp;
  try {
    // select=...: o banco devolve só as colunas leves. Sem isso ele monta de volta o snapshot inteiro (~600 kB)
    // dentro da mesma consulta, o que dobra o trabalho e estourava o limite de 8 s do Supabase.
    supabaseResp = await fetch(`${SUPABASE_URL}/rest/v1/dashboard_snapshots?select=id,created_at,source_filename,row_count,fingerprint,origem`, {
      method: "POST",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({
        source_filename: sourceFilename,
        row_count: rowCount,
        fingerprint: fingerprint,
        origem: origem,
        // fichaDias (dias da Ficha de Presença, por RE) serve só para o módulo
        // Faltas x Medidas, que o guarda em tabela própria logo abaixo. Fica fora
        // do snapshot: toda tela baixa o snapshot, e ninguém lá usa esse dado.
        data: semFichaDias(data)
      })
    });
  } catch (networkErr) {
    return res.status(502).json({ error: "Falha de rede ao falar com o Supabase.", details: String(networkErr) });
  }

  if (!supabaseResp.ok) {
    const errText = await supabaseResp.text();
    return res.status(supabaseResp.status).json({ error: "Supabase rejeitou o insert.", details: errText });
  }

  const inserted = await supabaseResp.json();

  // ── Depois do snapshot: quatro etapas independentes, AO MESMO TEMPO ──────
  // Cada uma grava na própria tabela e só lê a planilha. Antes rodavam uma depois da outra e, com o banco
  // lento (17/11/2026), a soma passava dos 60 s da Vercel: o envio voltava HTTP 504 com o snapshot já salvo
  // e as Faltas x Medidas sem atualizar. Juntas, o tempo é o da mais lenta. Nenhuma derruba o envio.

  // Série histórica do quadro de pessoal: só a CONTAGEM do dia numa tabela pequena (reconstruir a série a
  // partir dos snapshots a cada consulta ficaria caro e mais lento a cada planilha nova).
  const historico = (async () => {
    const dist = (arr, campo, filtro) => {
      const s = new Set();
      (arr || []).forEach(r => {
        if (filtro && !filtro(r)) return;
        const v = String((r && r[campo]) || "").trim().toUpperCase();
        if (v) s.add(v);
      });
      return s.size;
    };
    const turno = t => r => String((r && r.TURNO) || "").trim().toUpperCase() === t;
    const hoje = new Date().toISOString().slice(0, 10);
    await fetch(`${SUPABASE_URL}/rest/v1/hist_efetivo?on_conflict=dia`, {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        dia: hoje,
        ativos: dist(data.ativos, "NOME"),
        clientes: dist(data.clientes, "NOME"),
        diurno: dist(data.ativos, "NOME", turno("DIURNO")),
        noturno: dist(data.ativos, "NOME", turno("NOTURNO")),
        atualizado_em: new Date().toISOString()
      })
    });
  })();

  // Insumos diários da Saúde do Cliente: a agregação vive em funções do banco (a mesma regra em JS e em SQL
  // um dia divergiria). A próxima importação refaz os mesmos dias se falhar.
  const saude = Promise.all([
    fetch(`${SUPABASE_URL}/rest/v1/rpc/atualizar_hist_cliente`, { method: "POST", headers, body: "{}" }),
    fetch(`${SUPABASE_URL}/rest/v1/rpc/atualizar_hist_supervisor`, { method: "POST", headers, body: "{}" })
  ]);

  // Guia DEMISSÕES (Relatório de Demissão do SAR2G dentro da planilha, desde 01/12/2026): grava em rh_demissoes,
  // a fonte do Turnover e de todos os números de desligamento. Só acrescenta e atualiza: nada sai do banco por
  // aqui (o "substituir" é só pela importação manual em RH › Desligamentos, com a prévia na tela).
  const demissoesP = (async () => {
    if (!Array.isArray(data.demissoes) || data.demissoes.length < 2) return null;
    const _ga = ehArquivo ? null : _auth.requireAuth(req);
    const ator = ehArquivo ? "robo" : ((_ga && _ga.user && _ga.user.u) || null);
    return require("./_demissoes").gravarDaPlanilha(data.demissoes, ator, sourceFilename);
  })();

  const row = inserted[0] || null;
  if (row) delete row.data; // não devolve o snapshot inteiro de volta

  // Envio pelo painel: a planilha está salva e as outras telas já a recebem. Os módulos vêm em pedidos
  // separados (rodarEtapa); a resposta diz quais a tela deve mandar.
  if (clienteConduz) {
    await Promise.race([Promise.allSettled([historico, saude, demissoesP]), esperar(ESPERA_RESUMOS_MS)]);
    return res.status(200).json({ ok: true, origem, row_count: rowCount, row, etapas: ETAPAS });
  }

  // Monitoramento de ponto: as ocorrências de marcação vão para tabela própria (api/_ponto.js).
  const pontoP = (async () => {
    const ponto = require("./_ponto");
    await ponto.materializar(data, { ator: origem === "robo" ? "robo" : ponto.usuarioDoToken(req) });
  })();

  // Faltas x Medidas: faltas, dias trabalhados e medidas em tabela própria (api/_faltas.js). A falha vai
  // para o log da Vercel e para a resposta: calada, ninguém descobriria que o módulo parou de receber dados.
  const faltasP = (async () => require("./_faltas").materializar(data))();

  const [, , , fm] = await Promise.allSettled([historico, saude, pontoP, faltasP, demissoesP]);
  let faltasMedidas; // vai na resposta: a tela mostra o que o módulo recebeu, ou o erro
  if (fm.status === "fulfilled") faltasMedidas = fm.value;
  else {
    const e = fm.reason;
    console.error("[faltas] materializar falhou: " + (e && e.message ? e.message : e));
    faltasMedidas = { ok: false, erro: String(e && e.message ? e.message : e).slice(0, 200) };
  }

  // Os avisos de faltas no celular (push) saíram em 23/10/2026: o aviso agora é o
  // e-mail semanal (api/_faltas_email.js), agendado, e não depende da importação.

  return res.status(200).json({ ok: true, origem, row_count: rowCount, row, faltas_medidas: faltasMedidas });
};
