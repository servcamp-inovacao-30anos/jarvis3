'use strict';

/**
 * Ponte com o banco do Jarvis. O programa do SAC só faz conexões de SAÍDA (nada de porta aberta, domínio ou túnel):
 * a cada poucos segundos ele lê o que a API do sistema deixou na fm_auditoria (pedidos de envio e comandos de
 * conectar/desconectar) e devolve o estado (conectado, QR code) e o resultado de cada envio.
 *
 * Linhas usadas (entidade lig_contato; as mesmas constantes estão em api/_lig_regras.js):
 *   LIG_ZAP_ESTADO   uma só linha, atualizada no lugar: { state, numero, qr, desde, vivo }
 *   LIG_ZAP_COMANDO  { pendente, ator }, chave "connect" ou "logout"
 *   LIG_ZAP_PEDIDO   { pendente, numero, texto, imagem?, ator }; depois do envio vira { ok, motivo, final } (sem texto nem foto)
 */

const ENTIDADE = 'lig_contato';
const ESTADO = 'LIG_ZAP_ESTADO';
const COMANDO = 'LIG_ZAP_COMANDO';
const PEDIDO = 'LIG_ZAP_PEDIDO';
const VALIDADE_PEDIDO_MS = 3 * 60 * 1000; // a tela desiste em 3 min: pedido mais velho que isso não é mais enviado

function criarPonte({ url, chave, gerenciador, validarEnvio, log = () => {}, fetchImpl = fetch, agora = Date.now, intervaloMs = 2000, batidaMs = 15000 }) {
  if (!url || !chave) throw new Error('SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórias no modo banco');
  const base = String(url).replace(/\/+$/, '').replace(/\/rest\/v1$/, '') + '/rest/v1/';
  const cab = { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' };
  const filtro = `entidade=eq.${ENTIDADE}`;

  let estadoId = null;
  let ultimoEstado = '';
  let ultimaBatida = 0;
  let ocupado = false;
  let timer = null;

  async function chamar(caminho, init = {}) {
    const r = await fetchImpl(base + caminho, { ...init, headers: { ...cab, ...(init.headers || {}) } });
    if (!r.ok) throw new Error(`Supabase ${r.status}: ${String(await r.text().catch(() => '')).slice(0, 200)}`);
    return r;
  }

  async function publicarEstado(forcar) {
    const s = await gerenciador.statusPublico();
    const sem = JSON.stringify([s.state, s.numero, s.qr, s.desde]);
    const t = agora();
    if (!forcar && sem === ultimoEstado && t - ultimaBatida < batidaMs) return;
    const depois = { state: s.state, numero: s.numero || null, qr: s.qr || null, desde: s.desde || null, vivo: new Date(t).toISOString() };
    if (estadoId === null) {
      const achou = await (await chamar(`fm_auditoria?select=id&${filtro}&acao=eq.${ESTADO}&chave=eq.estado&order=id.desc&limit=1`)).json();
      if (achou[0]) estadoId = achou[0].id;
      else {
        const criado = await (await chamar('fm_auditoria', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify([{ ator: 'wa-sac', acao: ESTADO, entidade: ENTIDADE, chave: 'estado', depois }]) })).json();
        estadoId = criado[0].id;
      }
    }
    await chamar(`fm_auditoria?id=eq.${estadoId}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ depois }) });
    ultimoEstado = sem;
    ultimaBatida = t;
  }

  // "comparar e trocar": só quem tirar pendente de true para false leva o pedido (duas cópias do programa não enviam em dobro)
  async function pegar(linha, extra) {
    const r = await (await chamar(`fm_auditoria?id=eq.${linha.id}&depois->>pendente=eq.true`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ depois: { ...linha.depois, ...extra, pendente: false } }) })).json();
    return r.length > 0;
  }
  const concluir = (linha, depois) => chamar(`fm_auditoria?id=eq.${linha.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ depois }) });

  async function tratarComando(linha) {
    if (!(await pegar(linha, {}))) return;
    try {
      if (linha.chave === 'connect') await gerenciador.conectar();
      else if (linha.chave === 'logout') await gerenciador.logout();
      await concluir(linha, { ok: true });
    } catch (e) {
      log('error', `comando ${linha.chave} falhou: ${e && e.message}`);
      await concluir(linha, { ok: false, motivo: String((e && (e.motivo || e.message)) || 'falhou').slice(0, 160) });
    }
    await publicarEstado(true);
  }

  async function tratarPedido(linha) {
    const d = linha.depois || {};
    const final = String(d.numero || '').replace(/\D/g, '').slice(-4);
    if (!(await pegar(linha, { texto: undefined, imagem: undefined }))) return;
    let resultado;
    if (agora() - new Date(linha.criado_em).getTime() > VALIDADE_PEDIDO_MS) {
      resultado = { ok: false, motivo: 'O pedido ficou parado e expirou. Envie de novo.' };
    } else {
      try {
        const envio = validarEnvio({ numero: d.numero, texto: d.texto, imagem: d.imagem });
        const id = await gerenciador.enviar(envio);
        resultado = { ok: true, id: id || null };
      } catch (e) {
        resultado = { ok: false, motivo: String((e && (e.motivo || e.message)) || 'Não consegui enviar.').slice(0, 160) };
      }
    }
    // texto e foto saem do banco assim que o envio termina
    await concluir(linha, { pendente: false, ator: d.ator || null, final, ...resultado });
  }

  async function ciclo() {
    if (ocupado) return;
    ocupado = true;
    try {
      await publicarEstado(false);
      const pend = await (await chamar(`fm_auditoria?select=id,acao,chave,depois,criado_em&${filtro}&acao=in.(${COMANDO},${PEDIDO})&depois->>pendente=eq.true&order=id.asc&limit=10`)).json();
      for (const linha of pend) {
        if (linha.acao === COMANDO) await tratarComando(linha);
        else await tratarPedido(linha);
      }
    } catch (e) {
      log('error', `ponte: ${e && e.message}`); // sem internet ou banco fora do ar: tenta de novo no próximo ciclo
    } finally {
      ocupado = false;
    }
  }

  return {
    ciclo,
    iniciar() {
      if (timer) return;
      timer = setInterval(ciclo, intervaloMs);
      ciclo();
    },
    parar() {
      clearInterval(timer);
      timer = null;
    },
  };
}

/** Lê .env simples (CHAVE=valor) sem sobrescrever o que já está no ambiente. Procura aqui e na pasta de cima. */
function carregarEnv(fs, caminhos, env = process.env) {
  for (const c of caminhos) {
    let texto;
    try {
      texto = fs.readFileSync(c, 'utf8');
    } catch (_) {
      continue;
    }
    for (const linha of texto.split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(linha);
      if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
}

module.exports = { criarPonte, carregarEnv, ENTIDADE, ESTADO, COMANDO, PEDIDO };
