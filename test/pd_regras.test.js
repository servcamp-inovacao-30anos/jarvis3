// Ponto de Decisão: regras puras (api/_pd_regras.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const PD = require("../api/_pd_regras");
const L = require("../api/_lig_regras");

const hoje = "2026-12-07";
const dia = n => L.somaDias(hoje, n);
let id = 0;
const ev = (acao, chave, depois, data, ator) => ({ id: ++id, acao, chave, depois, ator: ator || "raphaelvictor", criado_em: data + "T15:00:00Z" });
const etapa = (chave, depois, data) => ev(PD.ACAO_ETAPA, chave, { re: chave.split("|")[0], nome: chave.split("|")[1] + " SILVA", ...depois }, data);
const entrada = (chave, data, porta) => etapa(chave, { para: "convocacao", motivo: "Entrada automática", entrada: { porta: porta || "feedback", gatilho: data } }, data);

test("entra só quem o painel põe em base ou quem faltou depois do feedback", () => {
  const pessoas = [
    { key: "1|ANA", re: "1", nome: "ANA", situacao: "base", tentativas: 2, ultima_tentativa: dia(-2), faltas: [dia(-9), dia(-4)] },
    { key: "2|BIA", re: "2", nome: "BIA", situacao: "acomp", contato: { data: dia(-10), por: "Joyce" }, acomp: { antes: 3, depois: 1, faltas_depois: [dia(-3)] } },
    { key: "3|CAIO", re: "3", nome: "CAIO", situacao: "acomp", contato: { data: dia(-10) }, acomp: { antes: 2, depois: 0, faltas_depois: [] } },
    { key: "4|DANI", re: "4", nome: "DANI", situacao: "mensagem", faltas: [dia(-1)] },
    { key: "5|EVA", re: "5", nome: "EVA", situacao: "aguardando", faltas: [dia(-1)] }
  ];
  const n = PD.entradasNovas(pessoas, {});
  assert.deepEqual(n.map(x => [x.chave, x.porta, x.gatilho]), [["1|ANA", "sem_retorno", dia(-2)], ["2|BIA", "feedback", dia(-3)]]);
  assert.deepEqual(n[1].detalhe, { feedback: dia(-10), por: "Joyce", antes: 3, depois: 1, faltas: [dia(-3)] });
});

test("quem já está no Ponto de Decisão não entra de novo; quem concluiu volta só por motivo novo", () => {
  const p = { key: "2|BIA", re: "2", nome: "BIA", situacao: "acomp", contato: { data: dia(-10) }, acomp: { antes: 1, depois: 1, faltas_depois: [dia(-3)] } };
  const emCurso = PD.casos([entrada("2|BIA", dia(-3))]);
  assert.equal(PD.entradasNovas([p], emCurso).length, 0);
  const concluiuAntes = PD.casos([entrada("2|BIA", dia(-80)), etapa("2|BIA", { para: "concluido", motivo: "Cumpriu o prazo do acordo" }, dia(-20))]);
  assert.equal(PD.entradasNovas([p], concluiuAntes).length, 1, "falta depois da conclusão: volta");
  const concluiuDepois = PD.casos([entrada("2|BIA", dia(-80)), etapa("2|BIA", { para: "concluido", motivo: "Cumpriu o prazo do acordo" }, dia(-1))]);
  assert.equal(PD.entradasNovas([p], concluiuDepois).length, 0, "falta de antes da conclusão não traz de volta");
});

test("casos: o último movimento vale e cada entrada abre um caso novo, guardando o anterior", () => {
  const c = PD.casos([
    entrada("7|RITA", dia(-90)), etapa("7|RITA", { para: "concluido", motivo: "Cumpriu o prazo" }, dia(-40)),
    entrada("7|RITA", dia(-5), "sem_retorno"), ev(PD.ACAO_REGISTRO, "7|RITA", { tipo: "conversa", texto: "Conversou", re: "7", nome: "RITA SILVA" }, dia(-4))
  ])["7|RITA"];
  assert.equal(c.etapa, "convocacao");
  assert.equal(c.entrada.porta, "sem_retorno");
  assert.equal(c.ciclos, 2);
  assert.equal(c.ciclo.length, 2, "o caso atual começa na última entrada");
  assert.equal(c.eventos.length, 4, "a ficha anterior continua guardada");
});

test("experiência 45 + 45: duas datas e janela de decisão 15 dias antes", () => {
  const x = PD.experiencia("2026-11-01", "2026-12-07");
  assert.deepEqual([x.fim1, x.fim2, x.proximo, x.faltam, x.janela], ["2026-12-15", "2027-01-29", "2026-12-15", 8, true]);
  assert.equal(PD.experiencia("2026-11-01", "2026-11-20").janela, false);
  assert.equal(PD.experiencia("2026-11-01", "2026-12-16").proximo, "2027-01-29", "passou o 1º vencimento: vale o 2º");
  assert.equal(PD.experiencia("2026-08-01", hoje), null, "passou dos 90 dias");
  assert.equal(PD.experiencia("", hoje), null);
});

test("acordo: falta sem justificativa quebra; atestado só pede análise; afastamento estende o prazo", () => {
  const a = { combinado: "Avisar antes de faltar", prazo: dia(10) };
  assert.equal(PD.situacaoAcordo(a, dia(-20), { injustificadas: [dia(-25)] }, [], hoje).status, "em_dia", "falta de antes do acordo não conta");
  const q = PD.situacaoAcordo(a, dia(-20), { injustificadas: [dia(-5)] }, [], hoje);
  assert.deepEqual([q.status, q.quebra], ["quebrado", { data: dia(-5), por: "falta" }]);
  const ab = PD.situacaoAcordo(a, dia(-20), { abonadas: [[dia(-5), "A"]] }, [], hoje);
  assert.deepEqual([ab.status, ab.analisar], ["em_dia", [dia(-5)]]);
  assert.equal(PD.situacaoAcordo(a, dia(-20), {}, [dia(-2)], hoje).quebra.por, "ocorrencia");
  const fim = { combinado: "x", prazo: dia(-2) };
  assert.equal(PD.situacaoAcordo(fim, dia(-60), {}, [], hoje).status, "pronto");
  const af = PD.situacaoAcordo(fim, dia(-60), { abonadas: [[dia(-10), "AF"], [dia(-9), "AF"], [dia(-8), "AF"]] }, [], hoje);
  assert.deepEqual([af.prazo_efetivo, af.status], [dia(1), "em_dia"], "3 dias afastado: prazo anda 3 dias");
});

test("avaliar: o que pede decisão hoje", () => {
  const conv = PD.casos([entrada("1|ANA", dia(-6)), ev(PD.ACAO_REGISTRO, "1|ANA", { tipo: "convocacao", forma: "base", data: dia(-2) }, dia(-5)), ev(PD.ACAO_REGISTRO, "1|ANA", { tipo: "nao_compareceu", texto: "" }, dia(-1))])["1|ANA"];
  assert.deepEqual(PD.avaliar(conv, { ativo: true }, hoje, true).pedidos, ["Não compareceu à conversa marcada"]);
  // continuou faltando esperando a decisão: a falta conta como prova a mais (a do próprio motivo da entrada não)
  const mais = PD.avaliar(conv, { ativo: true, injustificadas: [dia(-6), dia(-3), dia(-1)] }, hoje, true);
  assert.deepEqual(mais.faltas_no_caso, [dia(-3), dia(-1)]);
  assert.deepEqual(mais.pedidos, ["Não compareceu à conversa marcada", "Faltou 2 vezes enquanto aguarda decisão"]);
  const acordo = PD.casos([entrada("2|BIA", dia(-30)), etapa("2|BIA", { para: "acordo", de: "convocacao", motivo: "Conversou e firmou", acordo: { combinado: "x", prazo: dia(30) } }, dia(-20))])["2|BIA"];
  const av = PD.avaliar(acordo, { ativo: true, injustificadas: [dia(-3)] }, hoje, true);
  assert.deepEqual([av.acordo.status, av.acordo.numero, av.acordo.pode_renegociar, av.pedidos], ["quebrado", 1, true, ["Descumpriu o acordo"]]);
  const rh = PD.avaliar(acordo, { ativo: true, deslig: [dia(-1)] }, hoje, true);
  assert.deepEqual([rh.etapa, rh.desligado.origem], ["desligado", "rh"], "D na planilha vale mais que a etapa");
  assert.equal(PD.avaliar(acordo, { ativo: false }, hoje, true).etapa, "desligado", "fora da lista de ativos");
  assert.equal(PD.avaliar(acordo, { ativo: false }, hoje, false).etapa, "acordo", "sem lista de ativos não conclui nada");
  const desl = PD.casos([entrada("3|CAIO", dia(-30)), etapa("3|CAIO", { para: "desligado", motivo: "Decidiu desligar", desligado: { nao_recontratar: true } }, dia(-9))])["3|CAIO"];
  const d = PD.avaliar(desl, { ativo: true }, hoje, true);
  assert.deepEqual([d.desligado.confirmado, d.desligado.nao_recontratar, d.pedidos], [false, true, ["Demissão ainda não registrada pelo RH"]]);
  assert.equal(PD.avaliar(desl, { ativo: true, deslig: [dia(-3)] }, hoje, true).desligado.confirmado, true);
  const al = PD.casos([entrada("4|DANI", dia(-30)), etapa("4|DANI", { para: "alerta", motivo: "Ficar de olho", alerta: { revisao: hoje } }, dia(-9))])["4|DANI"];
  assert.deepEqual(PD.avaliar(al, { ativo: true }, hoje, true).pedidos, ["Chegou a data de revisar o alerta"]);
});

test("movimento: motivo obrigatório, entrada só pelo SAC e no máximo uma renegociação", () => {
  const v = (caso, body) => PD.validarMovimento(caso, caso ? PD.avaliar(caso, { ativo: true }, hoje, true) : null, body, hoje);
  const caso = PD.casos([entrada("1|ANA", dia(-6))])["1|ANA"];
  assert.match(v(caso, { para: "acordo", motivo: "curto" }).erro, /motivo/);
  assert.match(v(caso, { para: "voar", motivo: "x".repeat(20) }).erro, /inválida/);
  assert.match(v(null, { para: "convocacao", motivo: "Quero conversar com ele" }).erro, /entra em Novos casos/);
  assert.ok(v(null, { para: "novos", motivo: "Enviado pelo card Não responderam" }).ok, "entrada manual em Novos casos");
  assert.ok(v(null, { para: "alerta", motivo: "Experiência com problema", revisao: dia(10) }).ok, "alerta pontual de qualquer ativo");
  assert.match(v(caso, { para: "acordo", motivo: "Conversou e firmou acordo", combinado: "Não faltar", prazo: hoje }).erro, /data futura/);
  const ok = v(caso, { para: "acordo", motivo: "Conversou e firmou acordo", combinado: "Não faltar", prazo: dia(60) });
  assert.deepEqual(ok.depois, { para: "acordo", de: "convocacao", motivo: "Conversou e firmou acordo", acordo: { combinado: "Não faltar", prazo: dia(60) } });
  const dois = PD.casos([entrada("1|ANA", dia(-60)), etapa("1|ANA", { para: "acordo", motivo: "m".repeat(10), acordo: { combinado: "a", prazo: dia(10) } }, dia(-50)), etapa("1|ANA", { para: "acordo", motivo: "m".repeat(10), acordo: { combinado: "b", prazo: dia(10) } }, dia(-20))])["1|ANA"];
  assert.match(v(dois, { para: "acordo", motivo: "Mais uma chance", combinado: "c", prazo: dia(30) }).erro, /renegociação/);
  assert.ok(v(dois, { para: "desligado", motivo: "Quebrou o segundo acordo", nao_recontratar: true }).depois.desligado.nao_recontratar);
  assert.match(v(caso, { para: "convocacao", motivo: "x".repeat(12) }).erro, /já está/);
  assert.match(v(caso, { para: "alerta", motivo: "x".repeat(12), revisao: "2026-02-30" }).erro, /revisão/);
});

test("registro: convocação pede forma e data; conversa e ocorrência pedem texto", () => {
  const caso = PD.casos([entrada("1|ANA", dia(-6))])["1|ANA"];
  assert.match(PD.validarRegistro(null, { tipo: "conversa", texto: "oi oi" }, hoje).erro, /não está/);
  assert.match(PD.validarRegistro(caso, { tipo: "convocacao", forma: "zap", data: dia(1) }, hoje).erro, /forma/);
  assert.deepEqual(PD.validarRegistro(caso, { tipo: "convocacao", forma: "base", data: dia(1) }, hoje).depois, { tipo: "convocacao", texto: "", forma: "base", data: dia(1) });
  assert.match(PD.validarRegistro(caso, { tipo: "ocorrencia", texto: " " }, hoje).erro, /Escreva/);
  assert.ok(PD.validarRegistro(caso, { tipo: "nao_compareceu" }, hoje).ok);
});

test("números: acordos cumpridos, dias até a decisão, quem voltou e desligados na experiência", () => {
  const eventos = [
    entrada("1|ANA", dia(-100)), etapa("1|ANA", { para: "acordo", de: "convocacao", motivo: "m" }, dia(-96)), etapa("1|ANA", { para: "concluido", de: "acordo", motivo: "m" }, dia(-30)),
    entrada("1|ANA", dia(-10)), etapa("1|ANA", { para: "desligado", de: "convocacao", motivo: "m" }, dia(-8))
  ];
  const c = PD.casos(eventos)["1|ANA"];
  const n = PD.numeros([{ ...c, admissao: dia(-200) }]);
  assert.deepEqual(n, { acordos_cumpridos: 1, acordos_quebrados: 0, pct_cumpridos: 100, dias_ate_decisao: 3, voltaram: 1, desligados_experiencia: 0, desligados_depois: 1 });
  assert.equal(PD.numeros([{ ...c, admissao: dia(-40) }]).desligados_experiencia, 1);
});

test("entra em Novos casos quem está no card Não responderam: mensagem vencida ou com a coordenação", () => {
  const n = PD.entradasNovas([
    { key: "1|A", re: "1", nome: "A", situacao: "aguardando", envio: "sem_retorno", ultima_marca: "2026-12-01" },
    { key: "2|B", re: "2", nome: "B", situacao: "aguardando", envio: "prazo", ultima_marca: "2026-12-10" },
    { key: "3|C", re: "3", nome: "C", situacao: "base", ultima_tentativa: "2026-12-02" },
    { key: "4|D", re: "4", nome: "D", situacao: "mensagem", ultima_falta: "2026-12-03" }
  ], {});
  assert.deepEqual(n.map(x => [x.chave, x.porta]), [["1|A", "sem_retorno"], ["3|C", "sem_retorno"]]);
});

test("dias úteis: sem sábado, domingo e feriado; atraso só passa de 3", () => {
  const fer = new Set(["2026-12-08"]);
  assert.equal(PD.diasUteis("2026-12-04", "2026-12-07", fer), 1, "sexta → segunda");
  assert.equal(PD.diasUteis("2026-12-07", "2026-12-11", fer), 3, "terça feriada não conta");
  assert.equal(PD.diasUteis("2026-12-11", "2026-12-11", fer), 0);
  const c = { desde: "2026-12-07", etapa: "novos" };
  assert.equal(PD.gestao(c, { etapa: "novos" }, "2026-12-10", new Set()).atraso_dias, 0, "3 dias úteis ainda é no prazo");
  assert.equal(PD.gestao(c, { etapa: "novos" }, "2026-12-11", new Set()).atraso_dias, 1);
  assert.equal(PD.gestao({ desde: "2026-12-07" }, { etapa: "concluido" }, "2026-12-30", new Set()).atraso_dias, 0, "só etapas que pedem decisão");
});

test("avisos: um por caso e tipo, sem os já enviados, texto sem jargão", () => {
  const p = { chave: "1|ANA", nome: "ANA PRADO", posto: "FABRICA BOSCH", etapa: "convocacao", desde: "2026-12-07", atraso_dias: 1, atraso_desde: "2026-12-07" };
  const x = { chave: "2|RUI", nome: "RUI DA SILVA", posto: "", experiencia: { fim1: "2026-12-26", proximo: "2026-12-26", faltam: 15 } };
  const a = PD.avisos([p], [x], new Set());
  assert.deepEqual(a.map(v => v.id), ["atraso|1|ANA|2026-12-07", "fim_periodo|2|RUI|2026-12-26"]);
  assert.match(a[0].texto, /Ana Prado \(Fabrica Bosch\).*"Chamados para conversar" desde 07\/12.*1 dia útil/);
  assert.match(a[1].texto, /Rui da Silva completa 45 dias em 26\/12, daqui a 15 dias/);
  assert.ok(!a.some(v => /porta|@|e-mail/i.test(v.texto)));
  assert.deepEqual(PD.avisos([p], [x], new Set([a[0].id])).map(v => v.tipo), ["fim_periodo"]);
  assert.deepEqual(PD.avisos([], [{ ...x, experiencia: { ...x.experiencia, faltam: 16 } }], new Set()), [], "só a partir de 15 dias");
});
