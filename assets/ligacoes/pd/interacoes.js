/* PD_MOVER · arrastar e soltar do Ponto de Decisão (prévias). Interface fixa: PROMPT-RODADA3.md, seção 9.
   Uso: <script src="dados.js"></script><script src="interacoes.js"></script>
        PD_MOVER.iniciar({ usuario: "Raphael", aoMudar: function (ev) { render(); } })  // ev = { tipo: "mover"|"desfazer", pessoa, de, para }
   Arrastável: [data-pessoa="RE"]. Alvo: [data-etapa="convocacao|acordo|concluido|alerta|desligado|blacklist"].
   Na ficha, marque com data-pessoa só o cabeçalho (foto e nome), nunca a ficha inteira.
   Sem mouse: PD_MOVER.abrirMover(re) num botão "Mover para…", ou a tecla M com o cartão em foco. Ctrl+Z desfaz enquanto o aviso aparece.
   Estilo: classes mv-* e variáveis --mv-* (defina em :root). O CSS base usa :where(), então qualquer regra da versão vence.
   FLIP: aoMudar roda dentro do módulo; [data-pessoa] e [data-flip] animam do lugar antigo para o novo. Teste: node interacoes.teste.js */
(function () {
  "use strict";

  /* ---------- regras (espelham validarMovimento de api/_pd_regras.js) ---------- */
  var MIN_MOTIVO = 10, MAX_ACORDOS = 2;
  var HOJE_ISO = HOJE.split("/").reverse().join("-"), HOJE_DM = HOJE.slice(0, 5);
  var BL = { k: "blacklist", nome: BLACK_LIST.nome, curto: BLACK_LIST.nome, desc: BLACK_LIST.desc };
  // ETAPA("blacklist") passa a responder (casoHTML de quem foi para a Black List não quebra) sem a Black List entrar nas listas de etapas.
  Object.defineProperty(ETAPAS, "find", { configurable: true, value: function (fn, t) {
    var r = Array.prototype.find.call(this, fn, t);
    return r !== undefined ? r : (fn.call(t, BL, -1, this) ? BL : undefined);
  } });

  var cfg = { usuario: "Raphael", aoMudar: null };

  function pessoa(re) { re = String(re); return PESSOAS.find(function (p) { return p.re === re; }); }
  function nomeEtapa(k) { var e = ETAPA(k); return e ? e.nome : String(k); }
  function limpa(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function semPonto(s) { return s.replace(/[\s.;:,!]+$/, ""); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function somaDias(iso, n) { var a = iso.split("-").map(Number); return new Date(Date.UTC(a[0], a[1] - 1, a[2] + n)).toISOString().slice(0, 10); }
  function ehData(iso) { return /^\d{4}-\d{2}-\d{2}$/.test(iso || "") && !isNaN(Date.parse(iso)); }
  function dm(iso) { var a = iso.split("-"); return a[2] + "/" + a[1]; }
  function acordosDe(p) { return p.linha.filter(function (l) { return /^Acordo (firmado|renegociado)/.test(l[1]); }).length; }
  function mesmaPermitida(k) { return k === "acordo" || k === "alerta"; }
  function etapaValida(k) { return k === "blacklist" || ETAPAS.some(function (e) { return e.k === k; }); }

  function validar(p, para, d) {
    d = d || {};
    if (!p) return { erro: "Caso não encontrado.", campo: "para" };
    if (!etapaValida(para)) return { erro: "Escolha a etapa.", campo: "para" };
    if (para === "experiencia") return { erro: "Em experiência é só monitoramento. Escolha Em alerta, Demitidos ou outra etapa.", campo: "para" };
    if (p.etapa === para && !mesmaPermitida(para)) return { erro: p.nome + " já está em " + nomeEtapa(para) + ".", campo: "para" };
    if (para === "acordo" && acordosDe(p) >= MAX_ACORDOS) return { erro: "Já houve uma renegociação. Agora é decidir: Em alerta, Demitidos ou Black List.", campo: "para", bloqueio: true };
    if (limpa(d.motivo).length < MIN_MOTIVO) return { erro: "Escreva o motivo (pelo menos " + MIN_MOTIVO + " letras).", campo: "motivo" };
    if (para === "acordo") {
      if (limpa(d.combinado).length < 5) return { erro: "Escreva o que foi combinado.", campo: "combinado" };
      if (!ehData(d.prazo) || d.prazo <= HOJE_ISO) return { erro: "O prazo do acordo precisa ser uma data futura.", campo: "prazo" };
    }
    if (para === "alerta" && (!ehData(d.revisao) || d.revisao <= HOJE_ISO)) return { erro: "Escolha a data de revisão do alerta (data futura).", campo: "revisao" };
    return { ok: true };
  }

  function textos(p, para, d, u) {
    var m = semPonto(limpa(d.motivo));
    if (para === "acordo") {
      var c = semPonto(limpa(d.combinado)), pz = dm(d.prazo);
      return { linha: "Acordo " + (acordosDe(p) ? "renegociado" : "firmado") + " com " + u + ", prazo até " + pz + ": " + c + ". Motivo: " + m,
        situacao: "Acordo: " + c + ". Prazo até " + pz + "." };
    }
    if (para === "alerta") { var rv = dm(d.revisao); return { linha: "Em alerta: decisão de " + u + ". " + cap(m) + ". Revisão em " + rv, situacao: "Em alerta: " + m + ". Revisão marcada para " + rv + "." }; }
    if (para === "desligado") return { linha: "Demissão decidida por " + u + ": " + m + (d.nao_recontratar ? ". Não recontratar" : ""),
      situacao: "Demissão decidida em " + HOJE_DM + ". " + (d.nao_recontratar ? "Não recontratar. " : "") + "Falta aparecer na planilha do RH." };
    if (para === "blacklist") return { linha: "Black List: decisão de " + u + ". " + cap(m), situacao: "Na Black List desde " + HOJE_DM + ": não recontratar." };
    if (para === "concluido") return { linha: "Caso encerrado por " + u + ": " + m, situacao: "Caso encerrado em " + HOJE_DM + ": " + m + "." };
    return { linha: "Chamados para conversar: decisão de " + u + ". " + cap(m), situacao: "Conversa com a coordenação a marcar. " + cap(m) + "." };
  }

  function recalcPedidos() { var l = PESSOAS.filter(function (x) { return x.pedido; }); PEDIDOS.length = 0; Array.prototype.push.apply(PEDIDOS, l); }

  /* muda os dados e devolve o retrato de antes (para desfazer) */
  function aplicar(p, para, d, usuario) {
    var foto = { p: p, de: p.etapa, para: para, totalBL: BLACK_LIST.total,
      campos: { etapa: p.etapa, desde: p.desde, dias: p.dias, pedido: p.pedido, situacao: p.situacao, linha: p.linha.slice() } };
    var t = textos(p, para, d || {}, usuario || cfg.usuario);
    p.etapa = para; p.desde = HOJE_DM; p.dias = 0; p.pedido = null; p.situacao = t.situacao;
    p.linha.unshift([HOJE_DM, t.linha]);
    if (para === "blacklist" && foto.de !== "blacklist") BLACK_LIST.total += 1;
    if (foto.de === "blacklist" && para !== "blacklist") BLACK_LIST.total -= 1;
    recalcPedidos();
    return foto;
  }
  function desfazerDados(foto) {
    Object.assign(foto.p, foto.campos, { linha: foto.campos.linha.slice() });
    BLACK_LIST.total = foto.totalBL;
    recalcPedidos();
  }

  /* ---------- tela ---------- */
  var CSS = [
    ":where([data-pessoa]){cursor:grab;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}",
    ":where(html.mv-arrastando),:where(html.mv-arrastando *){cursor:grabbing!important;-webkit-user-select:none!important;user-select:none!important}",
    ".mv-fantasma{position:fixed!important;z-index:2147483000!important;margin:0!important;pointer-events:none!important;box-sizing:border-box!important;transition:none!important;animation:none!important;will-change:transform;transform-origin:50% 50%;box-shadow:var(--mv-sombra-arrasto,0 2px 3px rgba(0,0,0,.16),0 14px 28px -8px rgba(0,0,0,.3),0 30px 60px -18px rgba(0,0,0,.35))!important}",
    ":where(.mv-fantasma.mv-chip){display:flex;align-items:center;gap:10px;padding:6px 16px 6px 6px;border-radius:999px;background:var(--mv-fundo,#fff);color:var(--mv-texto,#16181d);font:600 14px/1.2 var(--mv-fonte,system-ui,sans-serif);white-space:nowrap}",
    ":where(.mv-chip img){width:38px;height:38px;border-radius:50%;object-fit:cover;background:var(--mv-linha,#ddd)}",
    ":where(.mv-chip small){display:block;font-weight:500;font-size:12px;color:var(--mv-texto-2,#5d6370)}",
    ":where(.mv-origem){opacity:.4;outline:2px dashed var(--mv-linha,#8c9099);outline-offset:-2px}",
    ":where(html.mv-arrastando .mv-alvo:not(.mv-aqui)){outline:2px dashed color-mix(in srgb,var(--mv-acento,#2f6fed) 45%,transparent);outline-offset:3px}",
    ":where(html.mv-arrastando .mv-alvo.mv-sobre){outline:2px solid var(--mv-acento,#2f6fed);outline-offset:3px}",
    ":where(.mv-dica){position:fixed;left:0;top:0;z-index:2147483001;pointer-events:none;padding:7px 11px;border-radius:8px;background:var(--mv-texto,#16181d);color:var(--mv-fundo,#fff);font:600 12.5px/1.2 var(--mv-fonte,system-ui,sans-serif);white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.25);opacity:0;transition:opacity 120ms}",
    ":where(.mv-dica.mv-visivel){opacity:1}",
    ":where(.mv-dica.mv-dica-nao){background:var(--mv-texto-2,#5d6370)}",
    ":where(.mv-voz){position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}",
    ":where(dialog.mv-dialogo){padding:0;border:0;border-radius:var(--mv-raio,14px);background:var(--mv-fundo,#fff);color:var(--mv-texto,#16181d);font:15px/1.45 var(--mv-fonte,system-ui,sans-serif);width:min(540px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;overscroll-behavior:contain;box-shadow:var(--mv-sombra,0 2px 4px rgba(0,0,0,.18),0 30px 70px -20px rgba(0,0,0,.5))}",
    ":where(dialog.mv-dialogo)::backdrop{background:rgba(8,10,14,.5)}",
    ":where(dialog.mv-dialogo[open]){animation:mv-entra var(--mv-duracao,240ms) var(--mv-curva,cubic-bezier(.2,.8,.2,1))}",
    ":where(dialog.mv-dialogo[open])::backdrop{animation:mv-surge 200ms ease-out}",
    "@keyframes mv-entra{from{opacity:0;transform:translateY(10px) scale(.985)}}@keyframes mv-surge{from{opacity:0}}",
    ":where(.mv-cab){padding:20px 22px 16px;border-bottom:1px solid var(--mv-linha,#e4e2db)}",
    ":where(.mv-titulo){margin:0;font:600 21px/1.2 var(--mv-fonte-titulo,var(--mv-fonte,system-ui,sans-serif));letter-spacing:.01em;text-wrap:balance}",
    ":where(.mv-pessoa){display:flex;align-items:center;gap:12px;margin-top:14px}",
    ":where(.mv-pessoa img){width:46px;height:46px;flex:none;border-radius:50%;object-fit:cover;background:var(--mv-linha,#ddd)}",
    ":where(.mv-pessoa b){display:block;font-weight:600}:where(.mv-pessoa small){display:block;font-size:13px;color:var(--mv-texto-2,#5d6370)}",
    ":where(.mv-de-para){display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:14px 0 0;font-size:13.5px;color:var(--mv-texto-2,#5d6370)}",
    ":where(.mv-de-para span){white-space:nowrap}:where(.mv-de-para .mv-para){color:var(--mv-texto,#16181d);font-weight:600}",
    ":where(.mv-corpo){display:grid;gap:16px;padding:18px 22px}",
    ":where(.mv-campo){display:grid;gap:6px}:where(.mv-rotulo){font-weight:600;font-size:14px}",
    ":where(.mv-campo textarea,.mv-campo input){width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid var(--mv-linha,#cfccc3);border-radius:calc(var(--mv-raio,14px)*.6);background:transparent;color:inherit;font:inherit;line-height:1.4}",
    ":where(.mv-campo textarea){min-height:84px;resize:vertical}",
    ":where(.mv-campo textarea:focus-visible,.mv-campo input:focus-visible){outline:2px solid var(--mv-acento,#2f6fed);outline-offset:1px}",
    ":where(.mv-ajuda){margin:0;font-size:13px;color:var(--mv-texto-2,#5d6370)}",
    ":where(.mv-erro){margin:0;font-size:13.5px;font-weight:600;color:var(--mv-erro,#b42318)}:where(.mv-erro:empty){display:none}",
    ":where(.mv-corpo [aria-invalid=true]){border-color:var(--mv-erro,#b42318)}",
    ":where(.mv-check){display:flex;align-items:center;gap:10px;font-weight:600;cursor:pointer}:where(.mv-check input){width:18px;height:18px;accent-color:var(--mv-acento,#2f6fed)}",
    ":where(.mv-apoio){margin:0;padding:12px 14px;border-radius:calc(var(--mv-raio,14px)*.6);background:color-mix(in srgb,var(--mv-linha,#cfccc3) 30%,transparent);font-size:14px}",
    ":where(.mv-destinos){display:grid;gap:8px;margin:0;padding:0;list-style:none}",
    ":where(.mv-destino){display:grid;grid-template-columns:1fr auto;align-items:center;gap:2px 14px;width:100%;padding:12px 14px;text-align:left;border:1px solid var(--mv-linha,#cfccc3);border-radius:calc(var(--mv-raio,14px)*.7);background:transparent;color:inherit;font:inherit;cursor:pointer;transition:border-color 140ms,background-color 140ms}",
    ":where(.mv-destino:hover:not(:disabled)){border-color:var(--mv-acento,#2f6fed);background:color-mix(in srgb,var(--mv-acento,#2f6fed) 7%,transparent)}",
    ":where(.mv-destino:active:not(:disabled)){transform:scale(.99)}",
    ":where(.mv-destino b){font-weight:600}:where(.mv-destino small){grid-column:1;font-size:13px;color:var(--mv-texto-2,#5d6370)}",
    ":where(.mv-destino .mv-n){grid-column:2;grid-row:1/span 2;font:600 18px/1 var(--mv-fonte-titulo,inherit);font-variant-numeric:tabular-nums;color:var(--mv-texto-2,#5d6370)}",
    ":where(.mv-destino:disabled){cursor:default;opacity:.55}",
    ":where(.mv-saidas){display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}",
    ":where(.mv-acoes){position:sticky;bottom:0;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;padding:14px 22px 18px;border-top:1px solid var(--mv-linha,#e4e2db);background:var(--mv-fundo,#fff)}",
    ":where(.mv-bt){padding:11px 16px;border:1px solid var(--mv-linha,#cfccc3);border-radius:calc(var(--mv-raio,14px)*.6);background:transparent;color:inherit;font:600 14px/1 var(--mv-fonte,system-ui,sans-serif);cursor:pointer;transition:background-color 140ms,border-color 140ms,transform 80ms}",
    ":where(.mv-bt:hover){border-color:var(--mv-texto-2,#5d6370)}:where(.mv-bt:active){transform:scale(.98)}",
    ":where(.mv-bt-pri){background:var(--mv-acento,#16181d);border-color:var(--mv-acento,#16181d);color:var(--mv-acento-texto,#fff)}:where(.mv-bt-pri:hover){filter:brightness(1.08)}",
    ":where(.mv-voltar){justify-self:start;padding:0;border:0;background:none;color:var(--mv-texto-2,#5d6370);font:600 13.5px var(--mv-fonte,system-ui,sans-serif);text-decoration:underline;text-underline-offset:3px;cursor:pointer}",
    ":where(.mv-aviso){position:fixed;left:50%;bottom:24px;z-index:2147483002;display:flex;align-items:center;gap:14px;max-width:calc(100vw - 24px);padding:12px 12px 12px 18px;border-radius:var(--mv-raio,14px);background:var(--mv-texto,#16181d);color:var(--mv-fundo,#fff);font:500 14.5px/1.35 var(--mv-fonte,system-ui,sans-serif);box-shadow:0 2px 4px rgba(0,0,0,.2),0 18px 40px -12px rgba(0,0,0,.45);overflow:hidden;opacity:0;visibility:hidden;transform:translate(-50%,14px);transition:opacity 200ms ease-out,transform 240ms var(--mv-curva,cubic-bezier(.2,.8,.2,1)),visibility 0s linear 240ms}",
    ":where(.mv-aviso.mv-aviso-on){opacity:1;visibility:visible;transform:translate(-50%,0);transition:opacity 200ms ease-out,transform 240ms var(--mv-curva,cubic-bezier(.2,.8,.2,1)),visibility 0s}",
    ":where(.mv-aviso)::after{content:\"\";position:absolute;left:0;right:0;bottom:0;height:2px;background:currentColor;opacity:.35;transform-origin:0 50%;transform:scaleX(0)}",
    ":where(.mv-aviso.mv-aviso-on)::after{animation:mv-tempo var(--mv-tempo,8s) linear forwards}",
    ":where(.mv-aviso:hover)::after,:where(.mv-aviso:focus-within)::after{animation-play-state:paused}",
    "@keyframes mv-tempo{from{transform:scaleX(1)}to{transform:scaleX(0)}}",
    ":where(.mv-desfazer){flex:none;padding:8px 12px;border:1px solid color-mix(in srgb,currentColor 35%,transparent);border-radius:calc(var(--mv-raio,14px)*.55);background:transparent;color:inherit;font:700 14px/1 var(--mv-fonte,system-ui,sans-serif);cursor:pointer}",
    ":where(.mv-desfazer:hover){background:color-mix(in srgb,currentColor 12%,transparent)}",
    "@media (prefers-reduced-motion:reduce){:where(dialog.mv-dialogo[open]),:where(dialog.mv-dialogo[open])::backdrop{animation:none}:where(.mv-aviso),:where(.mv-aviso.mv-aviso-on){transform:translate(-50%,0)}}"
  ].join("\n");

  var montado = false, dlg, form, aviso, avisoTxt, voz, dica;
  var arr = null, estado = null, ultimo = null, flipando = false;
  var avisoT = 0, avisoFim = 0, avisoResta = 0, vozT = 0;

  function el(tag, cls) { var n = document.createElement(tag); n.className = cls; return n; }
  function reduz() { return !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function tokens() {
    var cs = getComputedStyle(document.documentElement), raw = cs.getPropertyValue("--mv-duracao").trim();
    var d = /ms$/.test(raw) ? parseFloat(raw) : /s$/.test(raw) ? parseFloat(raw) * 1000 : NaN;
    var c = cs.getPropertyValue("--mv-curva").trim();
    if (!c || !(window.CSS && window.CSS.supports("transition-timing-function", c))) c = "cubic-bezier(.2,.8,.2,1)"; // o CSS local é o texto do estilo
    return { d: d > 0 ? Math.min(d, 400) : 240, c: c };
  }
  function visivel(r) { return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; }
  function seletorRE(re) { return '[data-pessoa="' + String(re).replace(/["\\]/g, "") + '"]'; }

  function montar() {
    if (montado) return;
    if (!document.body) { document.addEventListener("DOMContentLoaded", montar, { once: true }); return; }
    montado = true;
    if (!document.getElementById("mv-base")) { var s = el("style", ""); s.id = "mv-base"; s.textContent = CSS; document.head.insertBefore(s, document.head.firstChild); }
    voz = el("div", "mv-voz"); voz.setAttribute("role", "status"); voz.setAttribute("aria-live", "polite");
    dica = el("div", "mv-dica"); dica.setAttribute("aria-hidden", "true");
    aviso = el("div", "mv-aviso");
    aviso.innerHTML = '<span class="mv-aviso-txt"></span><button type="button" class="mv-desfazer">Desfazer</button>';
    avisoTxt = aviso.firstChild;
    dlg = el("dialog", "mv-dialogo"); dlg.setAttribute("aria-labelledby", "mv-titulo");
    form = el("form", "mv-form"); form.noValidate = true; dlg.appendChild(form);
    [voz, dica, aviso, dlg].forEach(function (n) { document.body.appendChild(n); });

    document.addEventListener("pointerdown", aoApertar);
    document.addEventListener("dragstart", function (e) { if (e.target.closest && e.target.closest("[data-pessoa]")) e.preventDefault(); });
    document.addEventListener("touchmove", function (e) { if (arr && arr.ativo) e.preventDefault(); }, { passive: false });
    document.addEventListener("contextmenu", function (e) { if (arr) e.preventDefault(); });
    window.addEventListener("keydown", aoTeclar, true);
    window.addEventListener("blur", function () { if (arr && arr.ativo) cancelarArrasto(); });
    aviso.addEventListener("click", function (e) { if (e.target.closest(".mv-desfazer")) desfazer(); });
    aviso.addEventListener("mouseenter", pausarAviso); aviso.addEventListener("focusin", pausarAviso);
    aviso.addEventListener("mouseleave", retomarAviso); aviso.addEventListener("focusout", retomarAviso);
    form.addEventListener("submit", function (e) { e.preventDefault(); enviar(); });
    form.addEventListener("click", aoClicarDialogo);
    form.addEventListener("input", function (e) { if (e.target.name) mostrarErro(e.target.name, ""); });
    dlg.addEventListener("cancel", function (e) { e.preventDefault(); cancelarDialogo(); });
  }

  function anunciar(t) {
    montar(); if (!voz) return;
    clearTimeout(vozT); voz.textContent = "";
    vozT = setTimeout(function () { voz.textContent = t; }, 40);
  }

  /* ---------- arrastar ---------- */
  function aoApertar(e) {
    if (arr || e.button !== 0 || e.isPrimary === false || (dlg && dlg.open)) return;
    var t = e.target, card = t.closest && t.closest("[data-pessoa]");
    if (!card || card.closest(".mv-fantasma")) return;
    var b = t.closest("input,textarea,select,a,button,label,[contenteditable],[data-sem-arrasto]");
    if (b && b !== card && card.contains(b)) return;
    var p = pessoa(card.getAttribute("data-pessoa"));
    if (!p) return;
    arr = { card: card, p: p, id: e.pointerId, tipo: e.pointerType, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, ativo: false };
    if (e.pointerType === "touch") arr.espera = setTimeout(function () { if (arr && !arr.ativo) comecar(); }, 300);
    window.addEventListener("pointermove", aoMover, { passive: true });
    window.addEventListener("pointerup", aoSoltar);
    window.addEventListener("pointercancel", aoInterromper);
  }
  function tirarOuvintes() {
    window.removeEventListener("pointermove", aoMover);
    window.removeEventListener("pointerup", aoSoltar);
    window.removeEventListener("pointercancel", aoInterromper);
  }
  function aoMover(e) {
    if (!arr || e.pointerId !== arr.id) return;
    arr.x = e.clientX; arr.y = e.clientY;
    if (arr.ativo) return;
    var d = Math.hypot(arr.x - arr.x0, arr.y - arr.y0);
    if (arr.tipo === "touch") { if (d > 10) { clearTimeout(arr.espera); tirarOuvintes(); arr = null; } return; } // é rolagem
    if (d >= 6) comecar();
  }

  var NAO_COPIAR = /^(transition|animation|view-transition|will-change|--)/;
  function copiaEstilo(de, para) {
    var cs = getComputedStyle(de), s = "";
    for (var i = 0; i < cs.length; i++) { var n = cs[i]; if (!NAO_COPIAR.test(n)) s += n + ":" + cs.getPropertyValue(n) + ";"; }
    para.style.cssText = s;
  }
  function fantasma(a) {
    var card = a.card, r = a.r, g;
    var chip = (card instanceof SVGElement && !(card instanceof SVGSVGElement)) || r.width < 64 || r.height < 28;
    if (chip) {
      g = el("div", "mv-fantasma mv-chip");
      g.innerHTML = '<img alt="" src="' + esc(FOTO(a.p.s)) + '"><span>' + esc(a.p.nome) + "<small>" + esc(nomeEtapa(a.p.etapa)) + "</small></span>";
      document.body.appendChild(g);
      g.style.left = (a.x0 - 25) + "px"; g.style.top = (a.y0 - g.offsetHeight / 2) + "px";
      a.base = "";
    } else {
      g = card.cloneNode(true);
      var o = [card].concat([].slice.call(card.querySelectorAll("*"))), c = [g].concat([].slice.call(g.querySelectorAll("*")));
      for (var i = 0; i < o.length; i++) {
        copiaEstilo(o[i], c[i]);
        ["id", "data-pessoa", "data-etapa", "tabindex", "data-flip"].forEach(function (x) { c[i].removeAttribute(x); });
      }
      var w = card.offsetWidth || r.width, h = card.offsetHeight || r.height, b = getComputedStyle(card).transform;
      a.base = b && b !== "none" ? b : "";
      g.classList.add("mv-fantasma");
      g.style.left = (r.left + (r.width - w) / 2) + "px"; g.style.top = (r.top + (r.height - h) / 2) + "px";
      g.style.width = w + "px"; g.style.height = h + "px";
      g.style.maxWidth = g.style.maxHeight = "none"; g.style.minWidth = g.style.minHeight = "0";
      g.style.opacity = "1"; g.style.transform = a.base || "none";
      document.body.appendChild(g);
    }
    g.setAttribute("aria-hidden", "true"); g.inert = true;
    return g;
  }
  function trans(a) {
    return "translate3d(" + a.tx.toFixed(1) + "px," + a.ty.toFixed(1) + "px,0) rotate(" + a.ang.toFixed(2) + "deg) scale(" + a.s.toFixed(3) + ")" + (a.base ? " " + a.base : "");
  }

  function rotuloAlvo(k, p) {
    if (k === "acordo" && acordosDe(p) >= MAX_ACORDOS) return ["Já houve uma renegociação", false];
    if (k === p.etapa) return k === "acordo" ? ["Soltar para renegociar o acordo", false] : k === "alerta" ? ["Soltar para marcar nova revisão", false] : ["Já está aqui", true];
    return ["Soltar para mover para " + nomeEtapa(k), false];
  }
  function marcarAlvos(p) {
    document.querySelectorAll("[data-etapa]").forEach(function (t) {
      if (t.closest(".mv-fantasma,.mv-dialogo")) return;
      var k = t.getAttribute("data-etapa"), r = rotuloAlvo(k, p);
      t.classList.add("mv-alvo"); t.classList.toggle("mv-aqui", k === p.etapa);
      t.setAttribute("data-mv-rotulo", r[0]);
      if (r[1]) t.setAttribute("data-mv-nao", ""); else t.removeAttribute("data-mv-nao");
    });
  }
  function limparAlvos() {
    document.querySelectorAll(".mv-alvo").forEach(function (t) {
      t.classList.remove("mv-alvo", "mv-sobre", "mv-aqui"); t.removeAttribute("data-mv-rotulo"); t.removeAttribute("data-mv-nao");
    });
  }

  function comecar() {
    var a = arr; a.ativo = true; clearTimeout(a.espera);
    if (a.tipo === "touch") { a.x0 = a.x; a.y0 = a.y; if (navigator.vibrate) navigator.vibrate(8); }
    a.r = a.card.getBoundingClientRect(); a.rm = reduz();
    a.tx = 0; a.ty = 0; a.ang = 0; a.s = 1; a.lx = a.x; a.lt = performance.now(); a.alvo = undefined;
    a.g = fantasma(a);
    try { a.card.setPointerCapture(a.id); } catch (err) { /* sem captura, os ouvintes da janela bastam */ }
    a.card.classList.add("mv-origem");
    document.documentElement.classList.add("mv-arrastando");
    marcarAlvos(a.p);
    var sel = window.getSelection && getSelection(); if (sel && sel.removeAllRanges) sel.removeAllRanges();
    dica.classList.add("mv-visivel");
    anunciar("Arrastando " + a.p.nome + ". Solte sobre uma etapa. Esc cancela.");
    a.raf = requestAnimationFrame(quadro);
  }
  function quadro(t) {
    var a = arr; if (!a || !a.ativo) return;
    alvoSob(a);
    rolarPerto(a.x, a.y);
    var dt = Math.max(8, t - a.lt), vx = (a.x - a.lx) / dt; a.lx = a.x; a.lt = t;
    a.ang += ((a.rm ? 0 : Math.max(-3, Math.min(3, vx * 7))) - a.ang) * 0.2;
    a.s += (1.03 - a.s) * 0.3;
    a.tx = a.x - a.x0; a.ty = a.y - a.y0;
    a.g.style.transform = trans(a);
    dica.style.transform = "translate3d(" + Math.round(Math.min(a.x + 18, innerWidth - a.dw - 8)) + "px," + Math.round(Math.min(a.y + 22, innerHeight - 40)) + "px,0)";
    a.raf = requestAnimationFrame(quadro);
  }
  function alvoSob(a) {
    var alvo = null, l = document.elementsFromPoint(a.x, a.y);
    for (var i = 0; i < l.length; i++) {
      var c = l[i].closest("[data-etapa]");
      if (c && !c.closest(".mv-fantasma,.mv-dialogo")) { alvo = c; break; }
    }
    if (alvo === a.alvo) return;
    if (a.alvo) a.alvo.classList.remove("mv-sobre");
    a.alvo = alvo;
    if (alvo) alvo.classList.add("mv-sobre");
    var rot = alvo ? alvo.getAttribute("data-mv-rotulo") || "Soltar aqui" : "Solte sobre uma etapa";
    dica.textContent = rot; a.dw = dica.offsetWidth;
    dica.classList.toggle("mv-dica-nao", !!alvo && alvo.hasAttribute("data-mv-nao"));
    if (alvo) anunciar(rot);
  }
  function rolavel(n) {
    for (; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 1) { var o = getComputedStyle(n).overflowY; if (o === "auto" || o === "scroll") return n; }
    }
    return null;
  }
  // shortcut: rola só na vertical; mapas largos com rolagem lateral precisam de rolagem horizontal aqui.
  function rolarPerto(x, y) {
    var M = 56, V = 16, sob = document.elementFromPoint(x, y), c = sob && rolavel(sob);
    if (c) {
      var r = c.getBoundingClientRect(), d = y < r.top + M ? y - (r.top + M) : y > r.bottom - M ? y - (r.bottom - M) : 0;
      if (d) { var antes = c.scrollTop; c.scrollTop += Math.round(Math.max(-1, Math.min(1, d / M)) * V); if (c.scrollTop !== antes) return; }
    }
    var h = innerHeight, dy = y < M ? y - M : y > h - M ? y - (h - M) : 0;
    if (dy) window.scrollBy(0, Math.round(Math.max(-1, Math.min(1, dy / M)) * V));
  }
  function suprimirClique() {
    function f(e) { e.stopPropagation(); e.preventDefault(); }
    window.addEventListener("click", f, true);
    setTimeout(function () { window.removeEventListener("click", f, true); }, 80);
  }
  function fimVisual() {
    limparAlvos();
    dica.classList.remove("mv-visivel", "mv-dica-nao");
    document.documentElement.classList.remove("mv-arrastando");
  }
  function aoSoltar(e) {
    if (!arr || e.pointerId !== arr.id) return;
    var a = arr; arr = null; tirarOuvintes(); clearTimeout(a.espera);
    if (!a.ativo) return; // clique simples: a versão abre o caso
    suprimirClique(); cancelAnimationFrame(a.raf);
    a.x = e.clientX; a.y = e.clientY; alvoSob(a); // soltura rápida: vale o ponto onde soltou, não o último quadro
    var alvo = a.alvo; fimVisual();
    if (!alvo) { voltar(a); anunciar("Nada mudou. " + a.p.nome + " continua em " + nomeEtapa(a.p.etapa) + "."); return; }
    var para = alvo.getAttribute("data-etapa");
    if (para === a.p.etapa && !mesmaPermitida(para)) { voltar(a); avisar(a.p.nome + " já está em " + nomeEtapa(para) + ".", false); return; }
    abrir(a.p, para, a);
  }
  function aoInterromper(e) { if (arr && e.pointerId === arr.id) cancelarArrasto(); }
  function cancelarArrasto() {
    var a = arr; if (!a) return;
    arr = null; tirarOuvintes(); clearTimeout(a.espera);
    if (!a.ativo) return;
    cancelAnimationFrame(a.raf); fimVisual(); voltar(a);
    anunciar("Movimento cancelado. " + a.p.nome + " continua em " + nomeEtapa(a.p.etapa) + ".");
  }
  /* o fantasma volta voando para o cartão de origem */
  function voltar(a) {
    var g = a.g, card = a.card;
    function fim() { if (g && g.parentNode) g.remove(); card.classList.remove("mv-origem"); }
    if (!g) { fim(); return; }
    if (a.rm) { g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" }).finished.then(fim, fim); return; }
    var r = card.isConnected ? card.getBoundingClientRect() : a.r, gr = g.getBoundingClientRect(), de = g.style.transform, chip = g.classList.contains("mv-chip");
    a.tx += r.left + r.width / 2 - (gr.left + gr.width / 2); a.ty += r.top + r.height / 2 - (gr.top + gr.height / 2);
    a.ang = 0; a.s = chip ? 0.6 : 1;
    g.animate([{ transform: de, opacity: 1 }, { transform: trans(a), opacity: chip ? 0 : 1 }], { duration: 260, easing: tokens().c, fill: "forwards" }).finished.then(fim, fim);
  }

  /* ---------- diálogo ---------- */
  function verbo(k, p) {
    if (k === "acordo") return acordosDe(p) ? "Renegociar o acordo" : "Firmar o acordo";
    if (k === "alerta") return p.etapa === "alerta" ? "Marcar nova revisão" : "Colocar em alerta";
    return { convocacao: "Chamar para conversar", concluido: "Encerrar o caso", desligado: "Decidir a demissão", blacklist: "Enviar para a Black List" }[k];
  }
  function cabecalho(titulo, paraTxt) {
    var p = estado.p;
    return '<header class="mv-cab"><h2 class="mv-titulo" id="mv-titulo">' + esc(titulo) + "</h2>"
      + '<div class="mv-pessoa"><img alt="" width="46" height="46" src="' + esc(FOTO(p.s)) + '"><span><b>' + esc(p.nome) + "</b><small>RE " + esc(p.re) + " · " + esc(p.cargo) + " · " + esc(p.posto) + "</small></span></div>"
      + '<p class="mv-de-para"><span>Está em: ' + esc(nomeEtapa(p.etapa)) + "</span>"
      + (paraTxt ? '<span aria-hidden="true">→</span><span class="mv-para">Vai para: ' + esc(paraTxt) + "</span>" : "") + "</p></header>";
  }
  function campo(n, rot, tipo, ajuda, extra) {
    var at = 'id="mv-' + n + '" name="' + n + '" required aria-describedby="mv-' + n + "-ajuda mv-" + n + '-erro"' + (extra || "");
    var ctl = tipo === "data" ? '<input type="date" ' + at + ">" : '<textarea rows="' + (n === "motivo" ? 3 : 2) + '" ' + at + "></textarea>";
    return '<div class="mv-campo"><label class="mv-rotulo" for="mv-' + n + '">' + esc(rot) + "</label>" + ctl
      + '<p class="mv-ajuda" id="mv-' + n + '-ajuda">' + esc(ajuda) + '</p><p class="mv-erro" id="mv-' + n + '-erro"></p></div>';
  }
  function passoDestinos() {
    var p = estado.p; estado.para = null;
    var l = ETAPAS.map(function (e) { return { k: e.k, nome: e.nome, desc: e.desc, n: porEtapa(e.k).length }; })
      .concat([{ k: "blacklist", nome: BLACK_LIST.nome, desc: BLACK_LIST.desc, n: BLACK_LIST.total }]);
    form.innerHTML = cabecalho("Mover " + p.nome + " para…", null)
      + '<div class="mv-corpo"><p class="mv-ajuda" id="mv-destinos-ajuda">Escolha a etapa.</p><ul class="mv-destinos" aria-describedby="mv-destinos-ajuda">'
      + l.map(function (e) {
        var r = rotuloAlvo(e.k, p), sub = e.desc;
        if (e.k === p.etapa) sub = r[1] ? "Já está aqui" : cap(r[0].replace("Soltar para ", ""));
        else if (e.k === "acordo" && acordosDe(p) >= MAX_ACORDOS) sub = "Já houve uma renegociação";
        return '<li><button type="button" class="mv-destino" data-para="' + e.k + '"' + (r[1] ? " disabled" : "") + "><b>" + esc(e.nome) + "</b><small>" + esc(sub) + '</small><span class="mv-n">' + e.n + "</span></button></li>";
      }).join("") + "</ul></div>"
      + '<footer class="mv-acoes"><button type="button" class="mv-bt mv-cancelar">Cancelar</button></footer>';
  }
  function passoCampos() {
    var p = estado.p, k = estado.para, mesma = k === p.etapa, bloq = k === "acordo" && acordosDe(p) >= MAX_ACORDOS, c = "";
    var titulo = mesma && k === "acordo" ? "Renegociar o acordo de " + p.nome : mesma && k === "alerta" ? "Nova revisão do alerta de " + p.nome : "Mover " + p.nome + " para " + nomeEtapa(k);
    var amanha = ' min="' + somaDias(HOJE_ISO, 1) + '"';
    if (bloq) {
      c = '<div class="mv-bloqueio" role="alert"><p class="mv-erro">Já houve uma renegociação. Agora é decidir: Em alerta, Demitidos ou Black List.</p><div class="mv-saidas">'
        + ["alerta", "desligado", "blacklist"].map(function (x) { return '<button type="button" class="mv-bt" data-para="' + x + '">' + esc(nomeEtapa(x)) + "</button>"; }).join("") + "</div></div>";
    } else {
      c = campo("motivo", "Motivo", "texto", "Fica no histórico do caso. Pelo menos " + MIN_MOTIVO + " letras.");
      if (k === "acordo") c += campo("combinado", "O que foi combinado", "texto", "Exemplo: avisar o supervisor um dia antes de qualquer falta.")
        + campo("prazo", "Prazo do acordo", "data", "Sugestão: 60 dias, até " + dm(somaDias(HOJE_ISO, 60)) + ".", amanha + ' value="' + somaDias(HOJE_ISO, 60) + '"');
      if (k === "alerta") c += campo("revisao", "Data de revisão", "data", "Nesse dia o caso volta para Pedem decisão hoje.", amanha + ' value="' + somaDias(HOJE_ISO, 30) + '"');
      if (k === "desligado") c += '<label class="mv-check"><input type="checkbox" name="nao_recontratar"> Não recontratar</label><p class="mv-apoio">A demissão fica como decidida até aparecer na planilha do RH.</p>';
      if (k === "blacklist") c += '<p class="mv-apoio">Entra no arquivo restrito: não recontratar. Sai do Ponto de Decisão.</p>';
      if (k === "concluido") c += '<p class="mv-apoio">Encerra o caso. O histórico continua guardado.</p>';
    }
    if (estado.livre) c += '<button type="button" class="mv-voltar">Trocar etapa</button>';
    form.innerHTML = cabecalho(titulo, mesma ? null : nomeEtapa(k)) + '<div class="mv-corpo">' + c + "</div>"
      + '<footer class="mv-acoes"><button type="button" class="mv-bt mv-cancelar">Cancelar</button>'
      + (bloq ? "" : '<button type="submit" class="mv-bt mv-bt-pri">' + esc(verbo(k, p)) + "</button>") + "</footer>";
  }
  function focarPrimeiro() {
    var f = form.querySelector("textarea,input,.mv-destino:not(:disabled),.mv-saidas .mv-bt") || form.querySelector(".mv-cancelar");
    if (f) f.focus();
  }
  function abrir(p, para, a) {
    montar();
    if (!p || !dlg || dlg.open || arr) return;
    if (para && para === p.etapa && !mesmaPermitida(para)) { avisar(p.nome + " já está em " + nomeEtapa(para) + ".", false); return; }
    estado = { p: p, para: para || null, a: a || null, foco: document.activeElement, livre: !para };
    if (para) passoCampos(); else passoDestinos();
    dlg.showModal();
    focarPrimeiro();
  }
  function aoClicarDialogo(e) {
    var b = e.target.closest("button"); if (!b || !estado) return;
    if (b.hasAttribute("data-para")) { estado.para = b.getAttribute("data-para"); passoCampos(); focarPrimeiro(); }
    else if (b.classList.contains("mv-cancelar")) cancelarDialogo();
    else if (b.classList.contains("mv-voltar")) { passoDestinos(); focarPrimeiro(); }
  }
  function mostrarErro(n, txt) {
    var e = form.querySelector("#mv-" + n + "-erro"), f = form.elements[n];
    if (e) e.textContent = txt || "";
    if (f && f.setAttribute) { if (txt) f.setAttribute("aria-invalid", "true"); else f.removeAttribute("aria-invalid"); }
  }
  function cancelarDialogo() {
    var s = estado; estado = null;
    if (dlg.open) dlg.close();
    if (!s) return;
    if (s.a) voltar(s.a);
    anunciar("Nada mudou. " + s.p.nome + " continua em " + nomeEtapa(s.p.etapa) + ".");
  }
  function enviar() {
    if (!estado || !estado.para) return;
    var fd = new FormData(form);
    var d = { motivo: fd.get("motivo"), combinado: fd.get("combinado"), prazo: fd.get("prazo"), revisao: fd.get("revisao"), nao_recontratar: fd.get("nao_recontratar") === "on" };
    var r = validar(estado.p, estado.para, d);
    if (!r.ok) {
      if (r.campo === "para") { passoCampos(); focarPrimeiro(); }
      else { mostrarErro(r.campo, r.erro); var f = form.elements[r.campo]; if (f && f.focus) f.focus(); }
      anunciar(r.erro); return;
    }
    var s = estado, p = s.p, para = s.para, de = p.etapa;
    estado = null; dlg.close();
    ultimo = aplicar(p, para, d, cfg.usuario); if (globalThis.PD_SALVAR) globalThis.PD_SALVAR(p, para, d);
    executar(function () { chamar({ tipo: "mover", pessoa: p, de: de, para: para }); }, p.re, para, s.a);
    var msg = de === para ? (para === "acordo" ? "Acordo de " + p.nome + " renegociado." : "Nova revisão do alerta de " + p.nome + " marcada.") : p.nome + " foi para " + paraTxt(para) + ".";
    avisar(msg, true);
    anunciar(msg + " Para desfazer, Ctrl+Z.");
    focarDepois(s.foco, p.re, para);
  }
  function paraTxt(k) { return k === "blacklist" ? "a Black List" : "a etapa " + nomeEtapa(k); }
  /* o foco não pode cair no body: volta para quem estava focado, senão para o cartão da pessoa, senão para a etapa de destino */
  function focarDepois(antes, re, para) {
    var n = (antes && antes.isConnected && antes.offsetParent && antes) || document.querySelector(seletorRE(re)) || document.querySelector('[data-etapa="' + para + '"]');
    if (!n || !n.focus) return;
    if (!n.matches("a[href],button,input,select,textarea,[tabindex]")) n.setAttribute("tabindex", "-1");
    n.focus({ preventScroll: true });
  }

  /* ---------- aviso com desfazer ---------- */
  function avisar(t, comDesfazer) {
    montar();
    avisoTxt.textContent = t;
    aviso.lastChild.hidden = !comDesfazer;
    if (!comDesfazer) ultimo = null;
    var ms = comDesfazer ? 8000 : 4000;
    aviso.style.setProperty("--mv-tempo", ms + "ms");
    aviso.classList.remove("mv-aviso-on"); void aviso.offsetWidth; aviso.classList.add("mv-aviso-on");
    clearTimeout(avisoT); avisoResta = ms; avisoFim = Date.now() + ms; avisoT = setTimeout(esconderAviso, ms);
  }
  function esconderAviso() { clearTimeout(avisoT); aviso.classList.remove("mv-aviso-on"); ultimo = null; }
  function pausarAviso() { if (!aviso.classList.contains("mv-aviso-on")) return; clearTimeout(avisoT); avisoResta = Math.max(1500, avisoFim - Date.now()); }
  function retomarAviso() {
    if (!aviso.classList.contains("mv-aviso-on") || aviso.matches(":hover") || aviso.contains(document.activeElement)) return;
    clearTimeout(avisoT); avisoFim = Date.now() + avisoResta; avisoT = setTimeout(esconderAviso, avisoResta);
  }
  function desfazer() {
    var f = ultimo; if (!f) return;
    ultimo = null;
    executar(function () { desfazerDados(f); chamar({ tipo: "desfazer", pessoa: f.p, de: f.para, para: f.de }); }, f.p.re, f.de, null);
    var msg = "Desfeito: " + f.p.nome + " voltou para " + paraTxt(f.de) + ".";
    var noAviso = aviso.contains(document.activeElement) || document.activeElement === document.body;
    avisar(msg, false); anunciar(msg);
    if (noAviso) focarDepois(null, f.p.re, f.de); // o botão Desfazer some junto com o aviso
  }

  /* ---------- teclado ---------- */
  function aoTeclar(e) {
    if (arr && arr.ativo && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelarArrasto(); return; }
    if (dlg && dlg.open) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelarDialogo(); return; }
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); enviar(); return; }
      e.stopPropagation(); return; // com o diálogo aberto, os atalhos da versão não disparam
    }
    var t = e.target, digitando = t && t.closest && t.closest("input,textarea,select,[contenteditable]");
    if (digitando || e.altKey) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === "z" || e.key === "Z") && ultimo) { e.preventDefault(); e.stopPropagation(); desfazer(); return; }
    if ((e.key === "m" || e.key === "M") && !e.ctrlKey && !e.metaKey) {
      var c = document.activeElement && document.activeElement.closest && document.activeElement.closest("[data-pessoa]");
      if (c && !c.closest(".mv-fantasma")) { e.preventDefault(); e.stopPropagation(); abrir(pessoa(c.getAttribute("data-pessoa")), null, null); }
    }
  }

  /* ---------- FLIP ---------- */
  function chave(n, cont) {
    var f = n.getAttribute("data-flip"); if (f) return "f:" + f;
    var g = n.parentElement && n.parentElement.closest("[data-flip-grupo],[id]");
    var b = n.getAttribute("data-pessoa") + "@" + (g ? g.getAttribute("data-flip-grupo") || g.id : "");
    cont[b] = (cont[b] || 0) + 1;
    return b + "#" + cont[b];
  }
  function medir() {
    var m = new Map(), cont = {};
    document.querySelectorAll("[data-pessoa],[data-flip]").forEach(function (n) {
      if (n.closest(".mv-fantasma,.mv-dialogo")) return;
      var r = n.getBoundingClientRect(); if (!r.width && !r.height) return;
      m.set(chave(n, cont), { n: n, r: r });
    });
    return m;
  }
  function animarDiferencas(antes, pular, tk) {
    var n = 0;
    medir().forEach(function (v, k) {
      if (n >= 80 || v.n === pular) return;
      var a = antes.get(k);
      if (!a) { if (visivel(v.r)) { v.n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" }); n++; } return; }
      if (!(v.n instanceof HTMLElement)) return; // em SVG o transform do CSS apagaria o atributo transform
      if (!visivel(v.r) && !visivel(a.r)) return;
      var dx = a.r.left + a.r.width / 2 - (v.r.left + v.r.width / 2), dy = a.r.top + a.r.height / 2 - (v.r.top + v.r.height / 2);
      var sx = a.r.width / v.r.width, sy = a.r.height / v.r.height, muda = Math.abs(1 - sx) > 0.03 || Math.abs(1 - sy) > 0.03;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && !muda) return;
      var b = getComputedStyle(v.n).transform; b = b && b !== "none" ? " " + b : "";
      v.n.animate([{ transform: "translate(" + dx + "px," + dy + "px)" + (muda && !b ? " scale(" + sx + "," + sy + ")" : "") + b }, { transform: b ? b.trim() : "none" }], { duration: tk.d, easing: tk.c });
      n++;
    });
  }
  function acharDestino(re, para) {
    var l = document.querySelectorAll(seletorRE(re));
    for (var i = 0; i < l.length; i++) {
      var t = l[i].closest("[data-etapa]");
      if (t && t.getAttribute("data-etapa") === para && !l[i].closest(".mv-fantasma,.mv-dialogo") && visivel(l[i].getBoundingClientRect())) return l[i];
    }
    return null;
  }
  function acharAlvo(para, a) {
    var l = document.querySelectorAll('[data-etapa="' + para + '"]'), melhor = null, md = Infinity;
    for (var i = 0; i < l.length; i++) {
      if (l[i].closest(".mv-fantasma,.mv-dialogo")) continue;
      var r = l[i].getBoundingClientRect(); if (!visivel(r)) continue;
      var d = a ? Math.hypot(r.left + r.width / 2 - a.x, r.top + r.height / 2 - a.y) : i;
      if (d < md) { md = d; melhor = l[i]; }
    }
    return melhor;
  }
  function pulsar(t) {
    if (!(t instanceof HTMLElement)) return;
    var b = getComputedStyle(t).transform; b = b && b !== "none" ? " " + b : "";
    t.animate([{ transform: "scale(1)" + b }, { transform: "scale(1.035)" + b, offset: 0.4 }, { transform: "scale(1)" + b }], { duration: 380, easing: "cubic-bezier(.3,.7,.2,1)" });
  }
  /* o fantasma voa do ponto em que foi solto até o cartão novo (ou entra na etapa, se o cartão não está à vista) */
  function voarFantasma(a, destino, alvo, rm, tk) {
    var g = a.g, fim = function () { if (g.parentNode) g.remove(); }, t = destino || alvo;
    if (rm || !t) {
      g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "forwards" }).finished.then(fim, fim);
      if (destino && !rm) destino.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
      return;
    }
    var r = t.getBoundingClientRect(), gr = g.getBoundingClientRect(), de = g.style.transform;
    a.tx += r.left + r.width / 2 - (gr.left + gr.width / 2); a.ty += r.top + r.height / 2 - (gr.top + gr.height / 2);
    var largura = gr.width / (a.s || 1);
    a.ang = 0; a.s = destino ? Math.max(0.3, Math.min(1.1, r.width / largura)) : 0.35;
    var fimT = trans(a);
    g.animate([{ transform: de, opacity: 1, easing: tk.c }, { transform: fimT, opacity: 1, offset: 0.62 }, { transform: fimT, opacity: 0 }], { duration: 400, fill: "forwards" }).finished.then(fim, fim);
    if (destino) destino.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: 400 });
  }
  function seguro(fn) { try { fn(); } catch (err) { console.error(err); } }
  function chamar(ev) { if (typeof cfg.aoMudar === "function") cfg.aoMudar(ev); }
  function executar(fn, re, para, a) {
    if (flipando || !montado) { seguro(fn); if (a && a.g && a.g.parentNode) a.g.remove(); return; }
    flipando = true;
    var rm = reduz(), tk = tokens(), antes = rm ? null : medir();
    document.querySelectorAll(".mv-origem").forEach(function (n) { n.classList.remove("mv-origem"); });
    seguro(fn);
    flipando = false;
    var destino = re ? acharDestino(re, para) : null, alvo = re && !destino ? acharAlvo(para, a) : null;
    if (!rm) animarDiferencas(antes, destino, tk);
    if (a && a.g) voarFantasma(a, destino, alvo, rm, tk);
    else if (destino && !rm) destino.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    if (alvo && !rm) setTimeout(function () { pulsar(alvo); }, a && a.g ? 240 : 0);
  }
  function flip(fn) { executar(fn); }

  function iniciar(o) {
    o = o || {};
    if (o.usuario) cfg.usuario = o.usuario;
    if (typeof o.aoMudar === "function") cfg.aoMudar = o.aoMudar;
    montar();
    return api;
  }

  var api = {
    iniciar: iniciar,
    abrirMover: function (re, para) { abrir(pessoa(re), para || null, null); },
    validar: validar,
    flip: flip,
    anunciar: anunciar,
    _aplicar: aplicar, _desfazer: desfazerDados // para o teste em Node
  };
  globalThis.PD_MOVER = api;
})();
