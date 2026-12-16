'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { criarPonte, carregarEnv, ESTADO, COMANDO, PEDIDO, ENTIDADE } = require('../ponte');

// Banco de mentira: só as formas de chamada que a ponte usa na fm_auditoria.
function bancoFalso() {
  const linhas = [];
  let seq = 0;
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    const metodo = (init.method || 'GET').toUpperCase();
    const q = u.searchParams;
    const casa = (l) => {
      if (q.get('id') && l.id !== Number(q.get('id').replace('eq.', ''))) return false;
      if (q.get('acao') && q.get('acao').startsWith('eq.') && l.acao !== q.get('acao').slice(3)) return false;
      if (q.get('acao') && q.get('acao').startsWith('in.') && !q.get('acao').slice(4, -1).split(',').includes(l.acao)) return false;
      if (q.get('chave') && l.chave !== q.get('chave').slice(3)) return false;
      if (q.get('depois->>pendente') === 'eq.true' && !(l.depois && l.depois.pendente === true)) return false;
      return true;
    };
    const ok = (corpo, status = 200) => ({ ok: true, status, json: async () => corpo, text: async () => JSON.stringify(corpo) });
    if (metodo === 'POST') {
      const novas = JSON.parse(init.body).map((x) => ({ id: ++seq, criado_em: new Date().toISOString(), ...x }));
      linhas.push(...novas);
      return ok(novas);
    }
    if (metodo === 'PATCH') {
      const alvo = linhas.filter(casa);
      const patch = JSON.parse(init.body);
      alvo.forEach((l) => Object.assign(l, patch));
      return ok(alvo);
    }
    return ok(linhas.filter(casa).map((l) => ({ ...l })));
  };
  return { linhas, fetchImpl };
}

function ambiente(extra = {}) {
  const banco = bancoFalso();
  const enviados = [];
  const chamadas = [];
  const gerenciador = {
    estado: { state: 'open', numero: '5519999998888', qr: null, desde: 1 },
    async statusPublico() { return this.estado; },
    async conectar() { chamadas.push('connect'); },
    async logout() { chamadas.push('logout'); this.estado = { state: 'closed', numero: null, qr: null, desde: 2 }; },
    async enviar(e) { if (extra.falhar) throw Object.assign(new Error('x'), { motivo: 'número sem WhatsApp' }); enviados.push(e); return 'MSG1'; },
  };
  const validarEnvio = (c) => ({ numero: c.numero, texto: c.texto || '', imagem: c.imagem || null });
  const ponte = criarPonte({ url: 'http://sb.falso', chave: 'k', gerenciador, validarEnvio, fetchImpl: banco.fetchImpl, agora: extra.agora });
  return { banco, enviados, chamadas, gerenciador, ponte };
}
const pedido = (extra) => ({ ator: 'x', acao: PEDIDO, entidade: ENTIDADE, chave: 'p1', depois: { pendente: true, ator: 'ingridycampana', numero: '5519999998888', texto: 'Olá', ...extra } });

test('publica o estado numa linha só, atualizada no lugar', async () => {
  const { banco, ponte, gerenciador } = ambiente();
  await ponte.ciclo();
  await ponte.ciclo();
  gerenciador.estado = { state: 'qr', numero: null, qr: 'data:image/png;base64,AAAA', desde: 3 };
  await ponte.ciclo();
  const est = banco.linhas.filter((l) => l.acao === ESTADO);
  assert.equal(est.length, 1);
  assert.equal(est[0].depois.state, 'qr');
  assert.ok(est[0].depois.vivo);
});

test('pedido: envia, apaga texto e foto do banco e guarda só o resultado', async () => {
  const { banco, ponte, enviados } = ambiente();
  banco.linhas.push({ id: 100, criado_em: new Date().toISOString(), ...pedido({ imagem: { base64: 'AAAA', mimetype: 'image/jpeg' } }) });
  await ponte.ciclo();
  assert.equal(enviados.length, 1);
  const l = banco.linhas.find((x) => x.id === 100);
  assert.deepEqual([l.depois.pendente, l.depois.ok, l.depois.final], [false, true, '8888']);
  assert.equal(JSON.stringify(l).includes('Olá'), false);
  assert.equal(JSON.stringify(l).includes('AAAA'), false);
  await ponte.ciclo();
  assert.equal(enviados.length, 1, 'não envia duas vezes');
});

test('pedido que falha devolve o motivo; pedido velho expira sem enviar', async () => {
  const f = ambiente({ falhar: true });
  f.banco.linhas.push({ id: 101, criado_em: new Date().toISOString(), ...pedido() });
  await f.ponte.ciclo();
  const r1 = f.banco.linhas.find((l) => l.id === 101);
  assert.deepEqual([r1.depois.ok, r1.depois.motivo], [false, 'número sem WhatsApp']);

  const v = ambiente();
  v.banco.linhas.push({ id: 102, criado_em: new Date(Date.now() - 10 * 60000).toISOString(), ...pedido() });
  await v.ponte.ciclo();
  assert.equal(v.enviados.length, 0);
  const r2 = v.banco.linhas.find((l) => l.id === 102);
  assert.equal(r2.depois.ok, false);
  assert.match(r2.depois.motivo, /expirou/);
});

test('comando de conectar e desconectar é executado uma vez e o estado é republicado', async () => {
  const { banco, ponte, chamadas } = ambiente();
  banco.linhas.push({ id: 5, criado_em: new Date().toISOString(), acao: COMANDO, entidade: ENTIDADE, chave: 'logout', depois: { pendente: true } });
  await ponte.ciclo();
  await ponte.ciclo();
  assert.deepEqual(chamadas, ['logout']);
  assert.equal(banco.linhas.find((l) => l.id === 5).depois.ok, true);
  assert.equal(banco.linhas.find((l) => l.acao === ESTADO).depois.state, 'closed');
});

test('banco fora do ar não derruba o programa', async () => {
  const gerenciador = { async statusPublico() { return { state: 'open' }; } };
  const ponte = criarPonte({ url: 'http://x', chave: 'k', gerenciador, validarEnvio: () => ({}), fetchImpl: async () => { throw new Error('sem rede'); }, log: () => {} });
  await ponte.ciclo();
});

test('carregarEnv lê CHAVE=valor sem sobrescrever o que já existe', () => {
  const env = { A: 'antes' };
  const fs = { readFileSync: (c) => { if (c === 'x') return 'A=1\nB="dois"\n# c\nC = 3\r\n'; throw new Error('nada'); } };
  carregarEnv(fs, ['nao-existe', 'x'], env);
  assert.deepEqual(env, { A: 'antes', B: 'dois', C: '3' });
});
