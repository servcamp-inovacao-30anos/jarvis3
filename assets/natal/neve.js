/* Neve de Natal no painel (21/12/2026).
   Aparece de 1º/12 a 30/12; de 31/12 a 6/1 entra o tema de Ano Novo (anonovo.js).
   Fica por cima de tudo, mas não pega cliques.
   Um botão ❄ na borda esquerda, acima do trilho da barra lateral (Joyce, 24/12:
   estava bem em cima da seta de recolher o menu), liga e desliga (guardado no navegador).
   Quem pediu menos animação no sistema começa com a neve desligada.
   Prévia fora da data: ?tema=natal no endereço. */
(function () {
  "use strict";
  var hoje = new Date(), mes = hoje.getMonth(), dia = hoje.getDate();
  var forcado = (String(location.search).match(/[?&]tema=(natal|anonovo)\b/) || [])[1];
  if (forcado ? forcado !== "natal" : !(mes === 11 && dia <= 30)) return;

  var CHAVE = "jarvis_neve";
  var poucoMovimento = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var salvo = null;
  try { salvo = localStorage.getItem(CHAVE); } catch (e) {}
  var ligada = salvo ? salvo === "1" : !poucoMovimento;

  var tela, ctx, flocos = [], rodando = false, larg = 0, alt = 0, ultimo = 0, sprites = {};
  var QTD_MAX = 70;

  function escuro() { return document.documentElement.getAttribute("data-theme") === "dark"; }

  /* Um ❄ desenhado uma vez só e reaproveitado (mais leve que escrever texto a cada quadro). */
  function sprite(tam, cor) {
    var k = tam + cor;
    if (sprites[k]) return sprites[k];
    var c = document.createElement("canvas"), p = Math.ceil(tam * 1.4);
    c.width = c.height = p;
    var g = c.getContext("2d");
    g.fillStyle = cor;
    g.font = tam + "px 'Segoe UI Symbol','Apple Color Emoji',sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("\u2744\uFE0E", p / 2, p / 2);
    return (sprites[k] = c);
  }

  function novoFloco(noTopo) {
    var grande = Math.random() < 0.35;
    return {
      x: Math.random() * larg,
      y: noTopo ? -20 - Math.random() * alt * 0.3 : Math.random() * alt,
      r: grande ? 10 + Math.random() * 10 : 1.5 + Math.random() * 2.5,
      cristal: grande,
      vy: 18 + Math.random() * 30,            /* pixels por segundo */
      fase: Math.random() * Math.PI * 2,
      balanco: 10 + Math.random() * 25,
      giro: (Math.random() - 0.5) * 0.8,
      ang: Math.random() * Math.PI * 2,
      alfa: 0.45 + Math.random() * 0.45
    };
  }

  function medir() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    larg = window.innerWidth; alt = window.innerHeight;
    tela.width = larg * dpr; tela.height = alt * dpr;
    tela.style.width = larg + "px"; tela.style.height = alt + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var qtd = Math.min(QTD_MAX, Math.round(larg * alt / 22000));
    while (flocos.length < qtd) flocos.push(novoFloco(false));
    flocos.length = qtd;
  }

  function quadro(t) {
    if (!rodando) return;
    var dt = ultimo ? Math.min((t - ultimo) / 1000, 0.05) : 0.016;
    ultimo = t;
    ctx.clearRect(0, 0, larg, alt);
    var cor = escuro() ? "#ffffff" : "#7fb1df";
    for (var i = 0; i < flocos.length; i++) {
      var f = flocos[i];
      f.y += f.vy * dt;
      f.fase += dt * 0.9;
      f.ang += f.giro * dt;
      var x = f.x + Math.sin(f.fase) * f.balanco;
      if (f.y > alt + 25) { flocos[i] = novoFloco(true); continue; }
      ctx.globalAlpha = f.alfa;
      if (f.cristal) {
        var s = sprite(Math.round(f.r * 2), cor), m = s.width / 2;
        ctx.save(); ctx.translate(x, f.y); ctx.rotate(f.ang);
        ctx.drawImage(s, -m, -m); ctx.restore();
      } else {
        ctx.fillStyle = cor;
        ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(quadro);
  }

  function ligar() {
    if (!tela) {
      tela = document.createElement("canvas");
      tela.id = "neve-natal";
      tela.setAttribute("aria-hidden", "true");
      tela.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483000";
      document.body.appendChild(tela);
      ctx = tela.getContext("2d");
      window.addEventListener("resize", function () { if (rodando) medir(); });
    }
    tela.style.display = "";
    medir();
    rodando = true; ultimo = 0;
    requestAnimationFrame(quadro);
  }

  function desligar() {
    rodando = false;
    if (tela) { ctx.clearRect(0, 0, larg, alt); tela.style.display = "none"; }
  }

  function botao() {
    var b = document.createElement("button");
    b.id = "neve-botao";
    b.type = "button";
    b.textContent = "\u2744\uFE0F";
    b.style.cssText = "position:fixed;left:12px;bottom:130px;z-index:2147483001;width:34px;height:34px;" +
      "border-radius:50%;border:1px solid rgba(127,177,223,.6);background:rgba(255,255,255,.85);" +
      "font-size:17px;line-height:1;cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,.15);padding:0";
    function rotulo() {
      b.title = ligada ? "Desligar a neve de Natal" : "Ligar a neve de Natal";
      b.setAttribute("aria-label", b.title);
      b.style.opacity = ligada ? "1" : "0.5";
    }
    b.addEventListener("click", function () {
      ligada = !ligada;
      try { localStorage.setItem(CHAVE, ligada ? "1" : "0"); } catch (e) {}
      ligada ? ligar() : desligar();
      rotulo();
    });
    rotulo();
    document.body.appendChild(b);
  }

  function iniciar() { botao(); if (ligada) ligar(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
