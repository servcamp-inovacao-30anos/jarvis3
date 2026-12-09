// Teste das regras de mover do PD_MOVER: node docs/pd-previas/interacoes.teste.js
const fs = require("fs"), vm = require("vm"), assert = require("assert"), path = require("path");
const ler = f => fs.readFileSync(path.join(__dirname, f), "utf8");
const ctx = {}; vm.createContext(ctx);
vm.runInContext(ler("dados.js") + "\n" + ler("interacoes.js") + "\n;globalThis.T = { PESSOAS, PEDIDOS, BLACK_LIST, ETAPA };", ctx);
const { PESSOAS, PEDIDOS, BLACK_LIST, ETAPA } = ctx.T, M = ctx.PD_MOVER;
const P = re => PESSOAS.find(p => p.re === re);
const ana = P("51877"), marcos = P("39004");
const ok = { motivo: "conversou na base e prometeu mudar", combinado: "avisar antes de faltar", prazo: "2027-02-05", revisao: "2027-01-06" };

assert.equal(M.validar(ana, "alerta", { ...ok, motivo: "curto" }).campo, "motivo");
assert.equal(M.validar(P("48213"), "convocacao", ok).campo, "para");
assert.equal(M.validar(ana, "alerta", { ...ok, revisao: "2026-12-07" }).campo, "revisao");
assert.equal(M.validar(ana, "acordo", { ...ok, combinado: "oi" }).campo, "combinado");
assert.equal(M.validar(ana, "acordo", { ...ok, prazo: "2026-12-01" }).campo, "prazo");
assert.ok(M.validar(ana, "acordo", ok).ok);
assert.ok(M.validar(marcos, "acordo", ok).ok, "1 acordo: ainda pode renegociar");

const nPedidos = PEDIDOS.length;
M._aplicar(marcos, "acordo", ok, "Raphael");
assert.match(marcos.linha[0][1], /^Acordo renegociado com Raphael, prazo até 05\/02: avisar antes de faltar/);
assert.equal(marcos.desde, "07/12"); assert.equal(marcos.dias, 0); assert.equal(marcos.pedido, null);
assert.equal(PEDIDOS.length, nPedidos - 1);
assert.ok(M.validar(marcos, "acordo", ok).bloqueio, "2 acordos: bloqueia");

const foto = M._aplicar(ana, "blacklist", ok, "Raphael");
assert.equal(BLACK_LIST.total, 4);
assert.equal(ETAPA("blacklist").nome, "Black List");
assert.ok(!PEDIDOS.includes(ana));
M._desfazer(foto);
assert.equal(ana.etapa, "alerta"); assert.equal(BLACK_LIST.total, 3); assert.ok(PEDIDOS.includes(ana));
assert.equal(ana.linha[0][1], "Entrou no Ponto de Decisão: não retornou as mensagens do SAC");
console.log("interacoes: ok");
