/* Tema de Ano Novo no painel (28/12/2026).
   Aparece de 28/12 a 6/1 (antecipado a pedido em 28/12/2026; antes era a partir de 31/12).
   A neve de Natal (neve.js) foi retirada no mesmo dia, também a pedido.
   - Confete dourado e prateado caindo devagar.
   - Fogos de artifício leves, de vez em quando, na parte de cima da tela.
   - Uma faixa "Feliz <ano>" embaixo, no meio, que a pessoa pode fechar.
   A animação fica por cima de tudo, mas não pega cliques.
   Um botão 🎆 na borda esquerda, acima da seta de recolher o menu (onde a Joyce pôs o
   botão da neve em 24/12), liga e desliga (guardado no navegador).
   Quem pediu menos animação no sistema começa com o tema desligado.
   Prévia fora da data: ?tema=anonovo no endereço. */
(function () {
  "use strict";
  var hoje = new Date(), mes = hoje.getMonth(), dia = hoje.getDate();
  var previa = /[?&]tema=anonovo\b/.test(String(location.search));
  if (!previa && !((mes === 11 && dia >= 28) || (mes === 0 && dia <= 6))) return;

  /* Em dezembro o ano que chega é o seguinte. */
  var ANO = hoje.getFullYear() + (mes === 11 ? 1 : 0);
  var CHAVE = "jarvis_anonovo", CHAVE_FAIXA = "jarvis_anonovo_faixa_" + ANO;
  var poucoMovimento = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var salvo = null;
  try { salvo = localStorage.getItem(CHAVE); } catch (e) {}
  var ligado = salvo ? salvo === "1" : !poucoMovimento;

  var tela, ctx, rodando = false, larg = 0, alt = 0, ultimo = 0, relogio = 0, proximoFogo = 1.2;
  var confetes = [], foguetes = [], faiscas = [], clarao = [];
  var QTD_MAX = 60;

  function escuro() { return document.documentElement.getAttribute("data-theme") === "dark"; }
  /* No tema claro as cores são um pouco mais fortes, para não sumir no fundo branco. */
  function cores() {
    return escuro()
      ? ["#ffd45e", "#f5e6a8", "#e6ebf2", "#5aa9ff", "#ff7a90"]
      : ["#d4a017", "#e0b84a", "#8c99a8", "#2f80ed", "#e85d75"];
  }
  function sorteia(a) { return a[Math.floor(Math.random() * a.length)]; }
  function entre(a, b) { return a + Math.random() * (b - a); }

  function novoConfete(noTopo) {
    var pal = cores();
    /* Dourado e prateado são a maioria; azul e rosa aparecem pouco. */
    var cor = Math.random() < 0.8 ? pal[Math.floor(Math.random() * 3)] : sorteia(pal.slice(3));
    return {
      x: Math.random() * larg,
      y: noTopo ? -15 - Math.random() * alt * 0.3 : Math.random() * alt,
      w: entre(7, 12), h: entre(4, 6), redondo: Math.random() < 0.25,
      vy: entre(28, 55), vx: entre(-12, 12),
      giro: entre(-2.5, 2.5), ang: Math.random() * Math.PI * 2,
      vira: entre(2, 5), fase: Math.random() * Math.PI * 2,
      cor: cor, alfa: entre(0.55, 0.9)
    };
  }

  function lancaFoguete() {
    var pal = cores();
    var alvoY = alt * entre(0.08, 0.32);
    foguetes.push({
      x: larg * entre(0.12, 0.88), y: alt + 10, alvoY: alvoY,
      vy: -(alt - alvoY) / entre(0.9, 1.2),
      cor: sorteia(pal), cor2: sorteia(pal), rastro: []
    });
  }

  function estoura(f) {
    var n = Math.round(entre(44, 64)), forca = entre(140, 210);
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2 + entre(-0.08, 0.08), v = forca * entre(0.6, 1);
      var vida = entre(1.3, 1.9);
      faiscas.push({ x: f.x, y: f.y, rastro: [], vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        vida: vida, total: vida, cor: i % 3 === 0 ? f.cor2 : f.cor });
    }
    clarao.push({ x: f.x, y: f.y, vida: 0.35, cor: f.cor });
  }

  function medir() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    larg = window.innerWidth; alt = window.innerHeight;
    tela.width = larg * dpr; tela.height = alt * dpr;
    tela.style.width = larg + "px"; tela.style.height = alt + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var qtd = Math.min(QTD_MAX, Math.round(larg * alt / 26000));
    while (confetes.length < qtd) confetes.push(novoConfete(false));
    confetes.length = qtd;
  }

  function quadro(t) {
    if (!rodando) return;
    var dt = ultimo ? Math.min((t - ultimo) / 1000, 0.05) : 0.016;
    ultimo = t; relogio += dt;
    ctx.clearRect(0, 0, larg, alt);

    /* Confete */
    for (var i = 0; i < confetes.length; i++) {
      var c = confetes[i];
      c.y += c.vy * dt; c.x += c.vx * dt + Math.sin(c.fase) * 0.3;
      c.ang += c.giro * dt; c.fase += c.vira * dt;
      if (c.y > alt + 20 || c.x < -30 || c.x > larg + 30) { confetes[i] = novoConfete(true); continue; }
      ctx.globalAlpha = c.alfa;
      ctx.fillStyle = c.cor;
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.ang);
      ctx.scale(1, Math.max(0.15, Math.abs(Math.cos(c.fase))));   /* papel virando no ar */
      if (c.redondo) { ctx.beginPath(); ctx.arc(0, 0, c.h * 0.8, 0, Math.PI * 2); ctx.fill(); }
      else ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }

    /* Fogos: um a cada 5 a 10 segundos, às vezes dois juntos (é painel de trabalho, não pode cansar) */
    if (relogio >= proximoFogo) {
      lancaFoguete();
      if (Math.random() < 0.3) lancaFoguete();
      proximoFogo = relogio + entre(5, 10);
    }
    ctx.lineCap = "round";
    for (var k = foguetes.length - 1; k >= 0; k--) {
      var f = foguetes[k];
      f.rastro.push([f.x, f.y]); if (f.rastro.length > 8) f.rastro.shift();
      f.y += f.vy * dt; f.x += Math.sin(f.y / 40) * 0.4;
      ctx.strokeStyle = f.cor; ctx.lineWidth = 2;
      for (var r = 1; r < f.rastro.length; r++) {
        ctx.globalAlpha = r / f.rastro.length * 0.7;
        ctx.beginPath(); ctx.moveTo(f.rastro[r - 1][0], f.rastro[r - 1][1]); ctx.lineTo(f.rastro[r][0], f.rastro[r][1]); ctx.stroke();
      }
      if (f.y <= f.alvoY) { estoura(f); foguetes.splice(k, 1); }
    }
    /* Clarão rápido no ponto do estouro */
    for (var q = clarao.length - 1; q >= 0; q--) {
      var g = clarao[q];
      g.vida -= dt;
      if (g.vida <= 0) { clarao.splice(q, 1); continue; }
      var raio = 40 * (1 - g.vida / 0.35) + 8;
      var grad = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, raio);
      grad.addColorStop(0, g.cor); grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.globalAlpha = g.vida / 0.35 * 0.5;
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(g.x, g.y, raio, 0, Math.PI * 2); ctx.fill();
    }
    /* Faíscas com um rastro curto, caindo com a gravidade */
    var atrito = Math.exp(-1.5 * dt);
    ctx.lineWidth = 2.2;
    for (var j = faiscas.length - 1; j >= 0; j--) {
      var p = faiscas[j];
      p.vida -= dt;
      if (p.vida <= 0) { faiscas.splice(j, 1); continue; }
      p.rastro.push(p.x, p.y); if (p.rastro.length > 10) p.rastro.splice(0, 2);
      p.vx *= atrito; p.vy = p.vy * atrito + 60 * dt;   /* gravidade */
      p.x += p.vx * dt; p.y += p.vy * dt;
      var a2 = Math.min(1, p.vida / p.total * 1.4);
      ctx.strokeStyle = p.cor; ctx.fillStyle = p.cor;
      ctx.globalAlpha = a2 * 0.55;
      ctx.beginPath(); ctx.moveTo(p.rastro[0], p.rastro[1]);
      for (var s = 2; s < p.rastro.length; s += 2) ctx.lineTo(p.rastro[s], p.rastro[s + 1]);
      ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.globalAlpha = a2;
      ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(quadro);
  }

  function ligar() {
    if (!tela) {
      tela = document.createElement("canvas");
      tela.id = "anonovo-tela";
      tela.setAttribute("aria-hidden", "true");
      tela.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483000";
      document.body.appendChild(tela);
      ctx = tela.getContext("2d");
      window.addEventListener("resize", function () { if (rodando) medir(); });
    }
    tela.style.display = "";
    medir();
    rodando = true; ultimo = 0; relogio = 0; proximoFogo = 1.2;
    requestAnimationFrame(quadro);
  }

  function desligar() {
    rodando = false; foguetes = []; faiscas = []; clarao = [];
    if (tela) { ctx.clearRect(0, 0, larg, alt); tela.style.display = "none"; }
  }

  function botao() {
    var b = document.createElement("button");
    b.id = "anonovo-botao";
    b.type = "button";
    b.textContent = "\uD83C\uDF86";
    b.style.cssText = "position:fixed;left:12px;bottom:130px;z-index:2147483001;width:34px;height:34px;" +
      "border-radius:50%;border:1px solid rgba(212,160,23,.6);background:rgba(255,255,255,.85);" +
      "font-size:17px;line-height:1;cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,.15);padding:0";
    function rotulo() {
      b.title = ligado ? "Desligar o tema de Ano Novo" : "Ligar o tema de Ano Novo";
      b.setAttribute("aria-label", b.title);
      b.style.opacity = ligado ? "1" : "0.5";
    }
    b.addEventListener("click", function () {
      ligado = !ligado;
      try { localStorage.setItem(CHAVE, ligado ? "1" : "0"); } catch (e) {}
      ligado ? ligar() : desligar();
      rotulo();
    });
    rotulo();
    document.body.appendChild(b);
  }

  /* Faixa "Feliz <ano>": aparece até a pessoa fechar (uma vez por ano). */
  function faixa() {
    try { if (localStorage.getItem(CHAVE_FAIXA) === "fechada") return; } catch (e) {}
    var d = document.createElement("div");
    d.id = "anonovo-faixa";
    d.setAttribute("role", "status");
    d.style.cssText = "position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:2147483001;" +
      "display:flex;align-items:center;gap:10px;padding:8px 10px 8px 16px;border-radius:999px;" +
      "background:linear-gradient(90deg,#0b1f3f,#16407a);color:#fff;border:1px solid #d4a017;" +
      "box-shadow:0 4px 14px rgba(0,0,0,.25);font:600 13px/1.2 system-ui,'Segoe UI',sans-serif;" +
      "white-space:nowrap;max-width:calc(100vw - 120px)";
    var txt = document.createElement("span");
    txt.innerHTML = "\uD83E\uDD42 <b style=\"color:#ffd45e\">Feliz " + ANO + "!</b> Um ótimo ano para toda a equipe";
    txt.style.cssText = "overflow:hidden;text-overflow:ellipsis";
    var x = document.createElement("button");
    x.type = "button";
    x.textContent = "\u00D7";
    x.title = "Fechar"; x.setAttribute("aria-label", "Fechar a mensagem de Ano Novo");
    x.style.cssText = "border:0;background:rgba(255,255,255,.15);color:#fff;width:22px;height:22px;border-radius:50%;" +
      "cursor:pointer;font-size:15px;line-height:22px;padding:0;flex:none";
    x.addEventListener("click", function () {
      try { localStorage.setItem(CHAVE_FAIXA, "fechada"); } catch (e) {}
      d.remove();
    });
    d.appendChild(txt); d.appendChild(x);
    document.body.appendChild(d);
  }

  /* Só na prévia (?tema=anonovo): permite soltar um fogo na hora para ver como fica. */
  if (previa) window._anoNovoFogo = function () { if (rodando) lancaFoguete(); return faiscas.length + foguetes.length; };

  function iniciar() { botao(); faixa(); if (ligado) ligar(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
