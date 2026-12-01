// Turnover e desligamentos pelo relatório de demissão do SAR2G (assets/turnover/turnover.js): grupos de motivo,
// quadro médio de cada dia e as contas do mês. A leitura do relatório é do servidor (test/demissoes.test.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const T = require("../assets/turnover/turnover.js");

// serial do Excel (o relatório do SAR2G traz as datas assim)
const serial = iso => Math.round((Date.parse(iso + "T00:00:00Z") - Date.UTC(1899, 11, 30)) / 86400000);
test("datas: serial do Excel, ISO e dd/mm/aaaa viram AAAA-MM-DD; o resto vira null", () => {
  assert.equal(T.isoData(serial("2026-09-15")), "2026-09-15");
  assert.equal(T.isoData(serial("2015-11-17")), "2015-11-17"); // dia de horário de verão antigo: o serial não tem fuso
  assert.equal(T.isoData(46281.99), T.isoData(46281));          // hora do dia não muda a data
  assert.equal(T.isoData("2026-06-02T00:00:00"), "2026-06-02");
  assert.equal(T.isoData("02/06/2026"), "2026-06-02");
  assert.equal(T.isoData(new Date(2026, 5, 2, 0, 0, 28)), "2026-06-02");
  for (const v of [null, "", "abc", 12, 31/12, "31/02/2026", "2026-13-01", NaN, Infinity]) assert.equal(T.isoData(v), null, String(v));
});

test("grupos: a causa da rescisão decide quem tomou a iniciativa; sem causa, o motivo", () => {
  const casos = [
    ["INIC.EMPREGADO S/ JUSTA CAUSA", "PEDIDO DE DEMISSÃO", "pediu"],
    ["INIC.EMPREGADO S/ JUSTA CAUSA", "DEMISSÃO SEM JUSTA CAUSA", "pediu"], // os 8 em que o motivo discorda da causa
    ["FIM ANTECIPADO C.T.- EMPREGADO", "TERMINO ANTECIPADO DE CONTRATO", "pediu"],
    ["INIC.EMPRESA S/ JUSTA CAUSA", "DEMISSÃO SEM JUSTA CAUSA", "empresa"],
    ["INIC.EMPRESA C/ JUSTA CAUSA", "DEMISSÃO COM JUSTA CAUSA", "empresa"],
    ["FIM ANTECIPADO C.T.- EMPRESA", "TERMINO ANTECIPADO DE CONTRATO", "empresa"],
    ["ABANDONO DE EMPREGO", "DEMISSÃO COM JUSTA CAUSA", "abandono"],
    ["ACORDO", "ACORDO EMPRESA EMPREGADO", "acordo"],
    ["FIM DO CONTRATO DE TRABALHO", "TERMINO DE CONTRATO", "fim"],
    [null, "PEDIDO DE DEMISSÃO", "pediu"],
    [null, "DEMISSÃO SEM JUSTA CAUSA", "empresa"],
    [null, "TERMINO DE CONTRATO", "fim"],
    [null, "FALECIMENTO", "outro"],
  ];
  for (const [causa, motivo, g] of casos) assert.equal(T.grupoDe({ causa, motivo }), g, causa + " / " + motivo);
  assert.equal(T.ROTULO_GRUPO.pediu, "Pediu para sair");
});

test("experiência: a coluna do SAR2G vale; sem ela, até 90 dias de casa", () => {
  assert.equal(T.naExperiencia({ experiencia: true, dt_admissao: "2020-01-01", dt_demissao: "2026-01-01" }), true);
  assert.equal(T.naExperiencia({ experiencia: false, dt_admissao: "2026-01-01", dt_demissao: "2026-01-20" }), false);
  assert.equal(T.naExperiencia({ experiencia: null, dt_admissao: "2026-01-01", dt_demissao: "2026-03-31" }), true);
  assert.equal(T.naExperiencia({ experiencia: null, dt_admissao: "2026-01-01", dt_demissao: "2026-04-02" }), false);
});

test("supervisor que saiu: a mesma troca do servidor (api/_faltas_regras.js)", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "api", "_faltas_regras.js"), "utf8");
  const m = src.match(/const SUPERVISOR_ASSUMIU = (\{[^}]*\})/);
  assert.ok(m, "SUPERVISOR_ASSUMIU sumiu do servidor");
  assert.deepEqual(T.SUPERVISOR_ASSUMIU, Function("return " + m[1])());
  assert.equal(T.supervisorAtual("EDNEY FERRAZ"), "JEAN KLEBER");
  assert.equal(T.supervisorAtual("Rafael Andrade"), "CARLOS NOGUEIRA");
  assert.equal(T.supervisorAtual("FRANK PIMENTEL"), "FRANK PIMENTEL");
});

// quadro de 10 pessoas + movimento conhecido
function ctxBase(extra = {}) {
  const ativos = [];
  for (let i = 1; i <= 8; i++) ativos.push({ RE: i, NOME: "P" + i, ADMISSAO: "2025-01-10", EMPRESA: "SERV CAMP FACILITES", AREA: i <= 4 ? "FRANK PIMENTEL" : "CARLOS NOGUEIRA" });
  ativos.push({ RE: 20, NOME: "NOVO JUNHO", ADMISSAO: "2026-06-10", EMPRESA: "SERV CAMP TERCEIRIZAÇÃO", AREA: "FRANK PIMENTEL" });
  ativos.push({ RE: 900, NOME: "CONSULTOR", ADMISSAO: "2026-06-05", EMPRESA: "SERV CAMP PJ", AREA: "—" }); // PJ não conta
  const demissoes = [
    { re: 30, nome: "SAIU JUNHO", dt_admissao: "2024-03-01", dt_demissao: "2026-06-15", causa: "INIC.EMPREGADO S/ JUSTA CAUSA", supervisor: "FRANK PIMENTEL", experiencia: false },
    { re: 31, nome: "ENTROU E SAIU", dt_admissao: "2026-06-03", dt_demissao: "2026-06-20", causa: "FIM ANTECIPADO C.T.- EMPRESA", supervisor: "EDNEY FERRAZ", experiencia: true },
    { re: 32, nome: "SAIU JULHO", dt_admissao: "2023-05-01", dt_demissao: "2026-07-31", causa: "ABANDONO DE EMPREGO", supervisor: "CARLOS NOGUEIRA", experiencia: false },
  ];
  return T.contexto(Object.assign({ ativos, demissoes, hist: [], hoje: "2026-08-15" }, extra));
}

test("contexto: PJ fora das admissões, cobertura e começo do relatório", () => {
  const c = ctxBase();
  assert.equal(c.contratos.length, 9 + 3);
  assert.ok(!c.contratos.some(x => x.adm === "2026-06-05"), "PJ não é contratação");
  assert.equal(c.cobertura, "2026-07-31");
  assert.equal(c.inicio, "2026-06-01");
});

test("quadro sem série gravada: contratos valendo no dia (quem sai trabalha no dia da demissão)", () => {
  const c = ctxBase();
  const q = T.quadroDiario(c, "2026-06-01", "2026-06-21").valores;
  assert.equal(q["2026-06-01"], 8 + 1 + 1);          // 8 antigos + quem sai em 15/06 + quem sai em 31/07
  assert.equal(q["2026-06-03"], 11);                 // entrou o de 03/06
  assert.equal(q["2026-06-10"], 12);                 // entrou o de 10/06
  assert.equal(q["2026-06-15"], 12);                 // sai em 15/06, mas trabalhou no dia
  assert.equal(q["2026-06-16"], 11);
  assert.equal(q["2026-06-20"], 11);
  assert.equal(q["2026-06-21"], 10);
});

test("quadro com série gravada: dia gravado vale; dia sem planilha repete o último; antes da série, refaz para trás", () => {
  const c = ctxBase({ hist: [{ dia: "2026-07-01", ativos: 50 }, { dia: "2026-07-03", ativos: 52 }, { dia: "2026-07-05", ativos: 3 }] });
  assert.ok(!c.hist.has("2026-07-05"), "dia com planilha quebrada (menos de 60% da mediana) fica de fora");
  const q = T.quadroDiario(c, "2026-06-14", "2026-07-06");
  assert.equal(q.fonte, "misto");
  assert.equal(q.valores["2026-07-01"], 50);
  assert.equal(q.valores["2026-07-02"], 50);
  assert.equal(q.valores["2026-07-03"], 52);
  assert.equal(q.valores["2026-07-06"], 52);
  // 30/06: 50 de 01/07 (ninguém entrou nem saiu entre 30/06 e 01/07)
  assert.equal(q.valores["2026-06-30"], 50);
  // 15/06: saem até 01/07 o de 15/06 e o de 20/06 → em 15/06 eram 50 + 2
  assert.equal(q.valores["2026-06-15"], 52);
  assert.equal(q.valores["2026-06-16"], 51);
  // 14/06: igual a 15/06
  assert.equal(q.valores["2026-06-14"], 52);
  assert.equal(T.quadroDiario(c, "2026-07-01", "2026-07-03").fonte, "diario");
});

test("mês: conta padrão e só de saídas, grupos, experiência e situação diante do relatório", () => {
  const c = ctxBase();
  const jun = T.mes(c, "2026-06");
  assert.equal(jun.admissoes, 2);       // 03/06 e 10/06 (o PJ de 05/06 não)
  assert.equal(jun.desligamentos, 2);
  const media = Object.values(T.quadroDiario(c, "2026-06-01", "2026-06-30").valores).reduce((s, v) => s + v, 0) / 30;
  assert.equal(jun.quadroMedio, media);
  assert.equal(jun.turnover, ((2 + 2) / 2) / media * 100);
  assert.equal(jun.saidas, 2 / media * 100);
  assert.equal(jun.grupos.pediu, 1);
  assert.equal(jun.grupos.empresa, 1);
  assert.equal(jun.experiencia, 1);
  assert.equal(jun.situacao, "completo");
  assert.equal(T.mes(c, "2026-07").situacao, "completo");
  assert.equal(T.mes(c, "2026-08").situacao, "sem-dados");
  assert.equal(T.mes(c, "2026-05").situacao, "antes");
  const c2 = T.contexto({ demissoes: [{ re: 1, dt_admissao: "2026-01-01", dt_demissao: "2026-07-20" }], hoje: "2026-08-15" });
  assert.equal(T.situacaoMes(c2, "2026-07"), "parcial");
  // fim de semana sem demissão no fim do mês não é mês pela metade (outubro/2026 acaba num sábado)
  const sexta = T.contexto({ demissoes: [{ re: 1, dt_admissao: "2026-01-01", dt_demissao: "2026-10-30" }], hoje: "2026-12-01" });
  assert.equal(T.situacaoMes(sexta, "2026-10"), "completo");
  const c3 = T.contexto({ demissoes: [{ re: 1, dt_admissao: "2026-01-01", dt_demissao: "2026-10-27" }], hoje: "2026-12-01" });
  assert.equal(T.situacaoMes(c3, "2026-10"), "parcial");
  assert.equal(T.situacaoMes(T.contexto({ hoje: "2026-08-15" }), "2026-07"), "sem-relatorio");
});

test("mês do card: se o SAR2G ainda não tem nada do mês escolhido, mostra o último que ele cobre", () => {
  const c = ctxBase();
  assert.equal(T.mesReferencia(c, "2026-08"), "2026-07");
  assert.equal(T.mesReferencia(c, "2026-12"), "2026-07");
  assert.equal(T.mesReferencia(c, "2026-06"), "2026-06");
  assert.equal(T.mesReferencia(T.contexto({}), "2026-06"), "2026-06");
});

test("buraco entre importações e mês antes do relatório: sem turnover, e o card vai para um mês com dados", () => {
  const c = T.contexto({ demissoes: [
    { re: 1, dt_admissao: "2025-01-01", dt_demissao: "2026-06-10" },
    { re: 2, dt_admissao: "2025-01-01", dt_demissao: "2026-09-10" }], hoje: "2026-12-01" });
  assert.equal(T.situacaoMes(c, "2026-07"), "sem-dados");
  assert.equal(T.mes(c, "2026-07").turnover, null);
  assert.equal(T.mes(c, "2026-05").turnover, null);
  assert.equal(T.mesReferencia(c, "2026-08"), "2026-06");
  assert.equal(T.mesReferencia(c, "2026-03"), "2026-06");
  assert.equal(T.mesReferencia(c, "2026-12"), "2026-09");
});

test("série: do começo do relatório até o mês pedido, no máximo n meses", () => {
  const c = ctxBase();
  assert.deepEqual(T.serie(c, "2026-07", 12).map(x => x.mes), ["2026-06", "2026-07"]);
  assert.deepEqual(T.serie(c, "2026-07", 1).map(x => x.mes), ["2026-07"]);
  assert.deepEqual(T.serie(T.contexto({}), "2026-07", 12), []);
});

test("quadro médio só vai até hoje e o mês sem dia passado não tem turnover", () => {
  const c = ctxBase({ hoje: "2026-06-10" });
  const jun = T.mes(c, "2026-06");
  assert.equal(Object.keys(T.quadroDiario(c, "2026-06-01", "2026-06-10").valores).length, 10);
  assert.ok(jun.quadroMedio > 0);
  const jul = T.mes(c, "2026-07");
  assert.equal(jul.quadroMedio, null);
  assert.equal(jul.turnover, null);
});

test("período com filtro de área: demissões e quadro só da área (quadro refeito pelos contratos)", () => {
  const c = ctxBase({ hist: [{ dia: "2026-06-01", ativos: 500 }] });
  const area = "FRANK PIMENTEL";
  const f = { demissao: d => T.supervisorAtual(d.supervisor) === area, contrato: x => T.supervisorAtual(x.area) === area };
  const p = T.periodo(c, "2026-06-01", "2026-06-30", f);
  assert.equal(p.desligamentos, 1);           // o de 20/06 era do Edney (área foi para o Jean)
  assert.equal(p.admissoes, 1);               // o de 10/06 é do Frank; o de 03/06 era do Edney
  assert.equal(p.fonteQuadro, "estimado");    // a série gravada não separa por área
  assert.ok(p.quadroMedio > 4 && p.quadroMedio < 7);
});

test("motivo legível e formato de lançamento: cada causa cai num grupo só", () => {
  const casos = [
    ["INIC.EMPREGADO S/ JUSTA CAUSA", "Pediu demissão", "pediu", "PEDIDO DE DEMISSÃO"],
    ["FIM ANTECIPADO C.T.- EMPREGADO", "Pediu para sair na experiência", "pediu", "PEDIDO DE DEMISSÃO"],
    ["INIC.EMPRESA S/ JUSTA CAUSA", "Dispensa sem justa causa", "empresa", "DEMITIDO"],
    ["FIM ANTECIPADO C.T.- EMPRESA", "Dispensa na experiência", "empresa", "DEMITIDO"],
    ["INIC.EMPRESA C/ JUSTA CAUSA", "Justa causa", "empresa", "DEMITIDO"],
    ["ABANDONO DE EMPREGO", "Abandono de emprego", "abandono", "ABANDONO"],
    ["ACORDO", "Acordo", "acordo", "ACORDO"],
    ["FIM DO CONTRATO DE TRABALHO", "Fim do contrato de experiência", "fim", "TÉRMINO DE CONTRATO"],
  ];
  for (const [causa, rot, g, tipo] of casos) {
    const d = { re: 1, cod_empresa: 778, dt_admissao: "2026-01-01", dt_demissao: "2026-02-01", causa, supervisor: "EDNEY FERRAZ", nome: "X <b>", cargo: "ZELADOR" };
    assert.equal(T.motivoLegivel(d), rot, causa);
    assert.equal(T.grupoDe(d), g, causa);
    const l = T.comoLancamento(d);
    assert.equal(l.tipo, tipo);
    assert.equal(l.motivo, rot);
    assert.equal(l.area, "JEAN KLEBER");
    assert.equal(l.funcionario, "X b", "texto do Excel não vira HTML");
    assert.equal(l.data_desligamento, "2026-02-01");
  }
  assert.equal(T.motivoLegivel({ motivo: "FALECIMENTO" }), "Falecimento");
});

test("tempo de casa: dias até 90, depois anos e meses", () => {
  assert.equal(T.tempoDeCasa("2026-09-01", "2026-09-20"), "19 dias");
  assert.equal(T.tempoDeCasa("2026-09-01", "2026-09-02"), "1 dia");
  assert.equal(T.tempoDeCasa("2026-01-01", "2026-05-15"), "4m");
  assert.equal(T.tempoDeCasa("2024-03-10", "2026-05-09"), "2a 1m");
  assert.equal(T.tempoDeCasa("2024-03-10", "2026-03-10"), "2a");
  assert.equal(T.tempoDeCasa(null, "2026-03-10"), "—");
});

test("minissérie: linha com a meta tracejada; com menos de 2 pontos, nada", () => {
  const s = T.sparkSvg([3.5, 4.4, null, 3.0], 3);
  assert.match(s, /<svg class="to-sp"/);
  assert.match(s, /class="to-sp-meta"/);
  assert.equal((s.match(/polyline points="([^"]*)"/)[1].trim().split(" ")).length, 3, "o mês sem valor fica de fora");
  assert.equal(T.sparkSvg([3.5], 3), "");
  assert.equal(T.sparkSvg([3.5, null], 3), "");
});

test("meta: a da tela de Metas (empresa toda) ou 3% por padrão; cores", () => {
  const metas = [{ tipo: "TURNOVER", mes: "2026-10-01", valor: "2,5", area: null }, { tipo: "TURNOVER", mes: "2026-10-01", valor: 9, area: "FRANK PIMENTEL" }, { tipo: "HREXTRA", mes: "2026-11-01", valor: 100 }];
  assert.deepEqual(T.metaDoMes(metas, "2026-10"), { valor: 2.5, padrao: false });
  assert.deepEqual(T.metaDoMes(metas, "2026-11"), { valor: 3, padrao: true });
  assert.equal(T.corMeta(2.9, 3), "ok");
  assert.equal(T.corMeta(3, 3), "ok");
  assert.equal(T.corMeta(3.5, 3), "perto");
  assert.equal(T.corMeta(3.7, 3), "acima");
  assert.equal(T.corMeta(null, 3), "neutro");
  assert.equal(T.pct(3.456), "3,5%");
  assert.equal(T.pp(-0.44), "−0,4 p.p.");
  assert.equal(T.pp(0.36), "+0,4 p.p.");
});
