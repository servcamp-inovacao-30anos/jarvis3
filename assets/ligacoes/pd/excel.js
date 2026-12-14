/* Ponto de Decisão: Excel conectado (substitui o CSV do botão "Exportar Excel").
   Mesmo mecanismo do Excel conectado do Faltas x Medidas (index.html): o ExcelJS monta as abas com a cara da tela
   "Mesa de campo" e frInjetaConexoes grava as consultas "Da Web" que o Excel refaz ao abrir. A chave (escopo "xlpd",
   90 dias, cancelável) só serve para ler GET /api/ligacoes?acao=pd_planilha. A célula de supervisor do Resumo vai no
   endereço de todas as consultas (parâmetro do Excel): trocar o nome refaz todas as abas.
   Esta tela abre num iframe do Jarvis: as ferramentas do Excel (e o fetch com o login) ficam na janela de cima. */
(function () {
  const J = window.parent;
  const SUP_CEL = "Resumo!$C$4", LIN0 = 6, LINN = 2005; // abas de dados: cabeçalho na linha 5, folga para 2000 linhas
  // cores da tela (variáveis CSS de docs/pd-previas/rodada4/v2b-campo-plus.html)
  const C = { topo: "FF1E251F", inv: "FFF5F0E1", inv2: "FFCBD1C6", creme: "FFF4EFE2", manila: "FFEFE3C4", acento: "FFB4561C", txt: "FF1E251F", txt3: "FF566157", hair: "FFE2D8BF" };
  const ETAPA = { "Novos casos": ["FF9A4313", "FFFBEADC"], "Chamados para conversar": ["FF24577A", "FFDFECF2"], "Em acordo": ["FF2D5C4C", "FFDCEBE5"], "Concluídos": ["FF2C6636", "FFE1EEDC"],
    "Em alerta": ["FF7A5600", "FFF6EBC4"], "Demitidos": ["FFA8231B", "FFFAE3DF"], "Em experiência": ["FF4D584A", "FFE6E8DF"] };
  const TOM = { "Decidir agora": ["FFFFFFFF", "FFB0261D"], "Com prazo correndo": ["FF3A2A00", "FFF0C54A"], "Acompanhar": ["FFFFFFFF", "FF2C6A8E"], "Sem pendência": ["FF3F483E", "FFDFE2D6"] };
  const PASSOS = [
    ["Abra o arquivo no Excel do computador.", "Funciona no Excel para Windows. No Excel pelo navegador ou no celular ele mostra os números da hora em que foi gerado, mas não atualiza."],
    ["Se aparecer \"Modo de Exibição Protegido\", clique em Habilitar Edição. Se aparecer \"As conexões de dados externos foram desabilitadas\", clique em Habilitar Conteúdo.", "É isso que deixa o arquivo buscar os dados no Jarvis. Em poucos segundos as abas se atualizam sozinhas."],
    ["Escolha o supervisor na aba Resumo.", "Resumo, Casos, Experiência, Resultados e Histórico passam a mostrar só a equipe dele. \"Todos\" volta a mostrar tudo."],
    ["Para atualizar com o arquivo aberto: menu Dados > Atualizar Tudo (Ctrl + Alt + F5).", "Ao abrir o arquivo de novo, ele já atualiza sozinho."],
    ["Se não atualizar:", "Confira a internet. Se o aviso falar de acesso negado, a chave venceu (dura 90 dias) ou foi cancelada: gere o arquivo de novo no Ponto de Decisão."],
    ["Cuide do arquivo como um documento de RH.", "Ele guarda uma chave que só serve para ler estes dados. Não encaminhe a ninguém nem coloque em grupo aberto. Se perder o arquivo, cancele as chaves aqui."]
  ];

  const pedir = (metodo, acao, extra) => J.fetch("/api/ligacoes?acao=" + acao + (extra || ""), { method: metodo })
    .then(r => r.json().catch(() => ({})).then(j => { if (!r.ok) throw new Error(j.error || "Erro " + r.status); return j; }));
  const toast = t => { if (typeof J.ptToast === "function") J.ptToast(t); };
  const letra = n => String.fromCharCode(64 + n); // até 26 colunas: basta aqui

  async function montarArquivo(Ex, j) {
    const T = j.tabelas, wb = new Ex.Workbook();
    wb.creator = "Jarvis · Grupo ServCamp"; wb.title = "Ponto de Decisão (conectado)"; wb.created = new Date();
    const fonte = o => Object.assign({ name: "Segoe UI", size: 10, color: { argb: C.txt } }, o || {});
    const titFonte = o => Object.assign({ name: "Bahnschrift", size: 18, bold: true, color: { argb: C.inv } }, o || {});
    const fundo = c => ({ type: "pattern", pattern: "solid", fgColor: { argb: c } });
    const dxf = c => ({ type: "pattern", pattern: "solid", bgColor: { argb: c } });
    const atualizado = { formula: '"Atualizado em "&Resumo!$C$8', result: "Atualizado em " + T.resumo.linhas[0][1] };
    // faixa escura do topo, como a barra da tela: título, "Atualizado em" e a linha laranja
    const topo = (ws, tit, ncol) => {
      ws.getRow(1).height = 32; ws.getRow(2).height = 18; ws.getRow(3).height = 4;
      for (let c = 1; c <= ncol; c++) { ws.getCell(1, c).fill = fundo(C.topo); ws.getCell(2, c).fill = fundo(C.topo); ws.getCell(3, c).fill = fundo(C.acento); }
      const t = ws.getCell(1, 1); t.value = tit; t.font = titFonte(); t.alignment = { vertical: "middle", indent: 1 };
      const a = ws.getCell(2, 1); a.value = atualizado; a.font = fonte({ size: 9, color: { argb: C.inv2 } }); a.alignment = { vertical: "top", indent: 1 };
    };
    const pintaTexto = (ws, ref, mapa) => ws.addConditionalFormatting({ ref, rules: Object.keys(mapa).map(k => ({ type: "cellIs", operator: "equal", formulae: ['"' + k + '"'], style: { fill: dxf(mapa[k][1]), font: { bold: true, color: { argb: mapa[k][0] } } } })) });
    const pagina = ws => { ws.pageSetup = { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "5:5" }; };

    // aba de dados: o Excel preenche a partir da linha 5 (cabeçalho) com a consulta; aqui só a forma e os dados de agora
    const abaDados = (nome, tit, tab, cols, cor) => {
      const ws = wb.addWorksheet(nome, { properties: { tabColor: { argb: cor } }, views: [{ state: "frozen", xSplit: 1, ySplit: 5, showGridLines: false }] });
      ws.columns = cols.map(c => ({ width: c.w }));
      topo(ws, tit, cols.length);
      const s = ws.getCell(4, 1); s.value = { formula: '"Supervisor: "&' + SUP_CEL, result: "Supervisor: " + j.supervisor }; s.font = fonte({ size: 9.5, bold: true, color: { argb: C.txt3 } }); s.alignment = { vertical: "middle", indent: 1 };
      ws.getRow(4).height = 20; ws.getRow(5).height = 30;
      tab.cab.forEach((t, i) => { const x = ws.getCell(5, 1 + i); x.value = t; x.font = fonte({ size: 9.5, bold: true }); x.fill = fundo(C.manila); x.alignment = { vertical: "middle", wrapText: true, indent: 1 }; x.border = { bottom: { style: "medium", color: { argb: C.acento } } }; });
      cols.forEach((c, i) => { if (c.data) ws.getColumn(1 + i).numFmt = "dd/mm/yyyy"; });
      tab.linhas.forEach((l, r) => l.forEach((v, i) => {
        const x = ws.getCell(LIN0 + r, 1 + i); x.value = v === "" ? null : v; x.font = fonte({ bold: i === 0 });
        x.alignment = { vertical: "middle", wrapText: !!cols[i].quebra }; if (cols[i].data) x.numFmt = "dd/mm/yyyy";
        x.border = { bottom: { style: "hair", color: { argb: C.hair } } };
      }));
      ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: LINN, column: cols.length } };
      pagina(ws);
      return ws;
    };

    /* ═══ Resumo: seletor de supervisor (vale para todas as abas) e os números da tela ═══ */
    const wsR = wb.addWorksheet("Resumo", { properties: { tabColor: { argb: C.acento } }, views: [{ showGridLines: false }] });
    wsR.columns = [{ width: 2 }, { width: 38 }, { width: 26 }, { width: 2 }, { width: 50 }];
    topo(wsR, "Ponto de Decisão", 5);
    wsR.getCell(2, 1).value = { formula: '"Mesa de campo · Feedback de Faltas · Atualizado em "&$C$8', result: "Mesa de campo · Feedback de Faltas · Atualizado em " + T.resumo.linhas[0][1] };
    wsR.getRow(4).height = 26;
    const rot = wsR.getCell("B4"); rot.value = "Supervisor"; rot.font = fonte({ size: 11, bold: true }); rot.alignment = { vertical: "middle", indent: 1 }; rot.fill = fundo(C.creme);
    const sel = wsR.getCell("C4"); sel.value = j.supervisor; sel.font = fonte({ size: 11, bold: true }); sel.alignment = { vertical: "middle", indent: 1 }; sel.fill = fundo("FFFFFFFF");
    const borda = { style: "medium", color: { argb: C.acento } }; sel.border = { top: borda, bottom: borda, left: borda, right: borda };
    sel.dataValidation = { type: "list", allowBlank: false, formulae: ["OFFSET(Listas!$A$2,0,0,COUNTA(Listas!$A$2:$A$500),1)"], showErrorMessage: true, errorTitle: "Supervisor", error: "Escolha um nome da lista." };
    wsR.mergeCells("E4:E6");
    const nota = wsR.getCell("E4"); nota.value = "Escolha o supervisor na caixa branca: Resumo, Casos, Experiência, Resultados e Histórico mostram só a equipe dele. Os dados vêm do Jarvis sozinhos; ao abrir, clique em Habilitar Conteúdo se o Excel pedir.";
    nota.font = fonte({ size: 8.5, italic: true, color: { argb: C.txt3 } }); nota.alignment = { vertical: "top", wrapText: true };
    ["B7", "C7"].forEach((a, i) => { const x = wsR.getCell(a); x.value = T.resumo.cab[i]; x.font = fonte({ bold: true }); x.fill = fundo(C.manila); x.border = { bottom: { style: "medium", color: { argb: C.acento } } }; x.alignment = { indent: 1 }; });
    T.resumo.linhas.forEach((l, r) => {
      const a = wsR.getCell(8 + r, 2), b = wsR.getCell(8 + r, 3); wsR.getRow(8 + r).height = 20;
      a.value = l[0]; b.value = l[1] === "" ? null : l[1];
      a.font = fonte(); b.font = fonte({ size: 12, bold: true }); a.alignment = { vertical: "middle", indent: 1 }; b.alignment = { vertical: "middle", horizontal: "right", indent: 1 };
      [a, b].forEach(x => { x.border = { bottom: { style: "hair", color: { argb: C.hair } } }; });
    });
    pintaTexto(wsR, "B8:B40", Object.assign({}, ETAPA, { "Decisões pendentes hoje": TOM["Decidir agora"] }));

    /* ═══ abas de dados ═══ */
    const wsC = abaDados("Casos", "Casos", T.casos, [{ w: 30 }, { w: 9 }, { w: 28 }, { w: 22 }, { w: 22 }, { w: 11, data: 1 }, { w: 30, quebra: 1 }, { w: 18 }, { w: 44, quebra: 1 }, { w: 11, data: 1 }, { w: 18 }, { w: 8 }, { w: 9 }, { w: 14 }, { w: 14 }, { w: 34, quebra: 1 }, { w: 16 }], C.acento);
    pintaTexto(wsC, "E" + LIN0 + ":E" + LINN, ETAPA);
    pintaTexto(wsC, "H" + LIN0 + ":H" + LINN, TOM);
    const wsE = abaDados("Experiência", "Em experiência", T.experiencia, [{ w: 30 }, { w: 9 }, { w: 28 }, { w: 22 }, { w: 11, data: 1 }, { w: 11, data: 1 }, { w: 11, data: 1 }, { w: 10 }, { w: 8 }, { w: 9 }, { w: 34 }], "FF4D584A");
    const regra = (f, cor) => ({ type: "expression", formulae: [f], style: { fill: dxf(cor[1]), font: { bold: true, color: { argb: cor[0] } } } });
    wsE.addConditionalFormatting({ ref: "K" + LIN0 + ":K" + LINN, rules: [
      regra('LEFT($K' + LIN0 + ',10)="Tem medida"', TOM["Decidir agora"]),
      regra('ISNUMBER(SEARCH("avaliar antes",$K' + LIN0 + '))', TOM["Com prazo correndo"]),
      regra('LEFT($K' + LIN0 + ',10)="Sem faltas"', ETAPA["Concluídos"])] });
    const wsS = abaDados("Resultados", "Resultados por supervisor e por posto", T.resultados, [{ w: 12 }, { w: 34 }, { w: 12 }, { w: 14 }, { w: 14 }, { w: 22 }, { w: 18 }], "FF2D5C4C");
    pintaTexto(wsS, "A" + LIN0 + ":A" + LINN, { "Supervisor": ETAPA["Chamados para conversar"], "Posto": ETAPA["Em acordo"] });
    const wsH = abaDados("Histórico", "Histórico dos casos", T.historico, [{ w: 11, data: 1 }, { w: 30 }, { w: 9 }, { w: 22 }, { w: 18 }, { w: 22 }, { w: 22 }, { w: 22 }, { w: 60, quebra: 1 }], "FF24577A");
    pintaTexto(wsH, "G" + LIN0 + ":H" + LINN, ETAPA);

    /* ═══ Listas (escondida): nomes da caixa de supervisor, também preenchida pelo Jarvis ═══ */
    const wsL = wb.addWorksheet("Listas", { state: "hidden" });
    wsL.getCell(1, 1).value = T.listas.cab[0];
    T.listas.linhas.forEach((l, r) => { wsL.getCell(2 + r, 1).value = l[0]; });
    return wb;
  }

  async function gerar(btn) {
    if (btn) { btn.disabled = true; btn.dataset.t = btn.textContent; btn.textContent = "Gerando…"; }
    try {
      if (typeof J.frInjetaConexoes !== "function" || typeof J.brCarregaExcelJS !== "function") throw new Error("abra o Ponto de Decisão pelo Jarvis");
      toast("Gerando o Excel conectado…");
      const k = await pedir("POST", "pd_chave_excel");
      const j = await pedir("GET", "pd_planilha", "&formato=json");
      const Ex = await J.brCarregaExcelJS();
      const base = location.origin + "/api/ligacoes?acao=pd_planilha&k=" + encodeURIComponent(k.chave) + '&sup=["Supervisor"]&tabela=';
      const param = { nome: "Supervisor", celula: SUP_CEL }, T = j.tabelas, ate = (l0, n) => l0 + Math.max(1, n);
      const buf = await (await montarArquivo(Ex, j)).xlsx.writeBuffer();
      const fim = await J.frInjetaConexoes(buf, [
        { aba: "Resumo", nome: "PD_Resumo", ref: "$B$7:$C$" + ate(7, T.resumo.linhas.length), url: base + "resumo", titulo: "resumo", param },
        { aba: "Casos", nome: "PD_Casos", ref: "$A$5:$" + letra(T.casos.cab.length) + "$" + ate(5, T.casos.linhas.length), url: base + "casos", titulo: "casos", param },
        { aba: "Experiência", nome: "PD_Experiencia", ref: "$A$5:$" + letra(T.experiencia.cab.length) + "$" + ate(5, T.experiencia.linhas.length), url: base + "experiencia", titulo: "experiência", param },
        { aba: "Resultados", nome: "PD_Resultados", ref: "$A$5:$" + letra(T.resultados.cab.length) + "$" + ate(5, T.resultados.linhas.length), url: base + "resultados", titulo: "resultados", param },
        { aba: "Histórico", nome: "PD_Historico", ref: "$A$5:$" + letra(T.historico.cab.length) + "$" + ate(5, T.historico.linhas.length), url: base + "historico", titulo: "histórico", param },
        { aba: "Listas", nome: "PD_Listas", ref: "$A$1:$A$" + ate(1, T.listas.linhas.length), url: base + "listas", titulo: "supervisores" }
      ], "Ponto de Decisão");
      const url = URL.createObjectURL(new Blob([fim], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = document.createElement("a"); a.href = url; a.download = "Ponto de Decisão CONECTADO " + j.hoje + ".xlsx"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast("Excel conectado pronto");
      aviso("Arquivo gerado. A chave dele vale até " + String(k.validaAte).slice(0, 10).split("-").reverse().join("/") + ".");
    } catch (e) { alert("Não foi possível gerar o Excel conectado: " + (e && e.message || e)); }
    finally { if (btn) { btn.disabled = false; btn.textContent = btn.dataset.t; } }
  }
  function cancelar(btn) {
    if (!confirm("Cancelar TODAS as chaves do Excel do Ponto de Decisão já geradas?\n\nOs arquivos conectados que existem hoje deixam de atualizar (você gera outro quando precisar). Nada é apagado no Jarvis.")) return;
    btn.disabled = true;
    pedir("POST", "pd_revogar_excel").then(() => { toast("Chaves canceladas"); aviso("Chaves anteriores canceladas."); })
      .catch(e => alert("Não foi possível cancelar: " + e.message)).finally(() => { btn.disabled = false; });
  }
  const aviso = t => { const av = J.document.getElementById("frConAviso"); if (av) av.textContent = t; };

  // a mesma janela do Excel conectado do Faltas x Medidas (estilo #frCon do index.html), aberta na janela do Jarvis
  function abrir() {
    if (typeof J.frConectadoFechar !== "function") return alert("Abra o Ponto de Decisão pelo Jarvis para gerar o Excel conectado.");
    J.frConectadoFechar();
    const D = J.document, esc = J._esc, o = D.createElement("div");
    o.id = "frCon"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-label", "Excel conectado do Ponto de Decisão");
    o.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(13,31,53,.6);display:flex;align-items:center;justify-content:center;padding:16px";
    o.innerHTML = '<div id="frConCx"><div class="fc-h"><div><h3>Excel conectado · Ponto de Decisão</h3><p>Um arquivo que se atualiza sozinho com o que está no Jarvis.</p></div><button type="button" class="fc-x" data-x aria-label="Fechar">×</button></div>'
      + '<div class="fc-c"><div class="fc-fluxo"><span>Jarvis</span><i>→</i><span>internet</span><i>→</i><span>seu Excel</span></div>'
      + '<p class="fc-p">Cinco abas: Resumo, Casos, Experiência, Resultados e Histórico. Cada vez que você abre o arquivo, o Excel busca os casos de hoje no Ponto de Decisão. O supervisor se escolhe no Resumo.</p>'
      + '<h4>Como usar, passo a passo</h4><ol class="fc-ol">' + PASSOS.map(p => "<li><b>" + esc(p[0]) + "</b><span>" + esc(p[1]) + "</span></li>").join("") + "</ol>"
      + '<div class="fc-av"><b>De onde vem cada coisa:</b> etapas, prioridades, prazos, responsável, atrasos, resultados, faltas, medidas e histórico vêm do Ponto de Decisão, com as mesmas contas da tela. O que você digitar no arquivo fica só nele.</div>'
      + '<p class="fc-s" id="frConAviso">A chave gerada vale 90 dias e só serve para ler estas tabelas.</p></div>'
      + '<div class="fc-f"><button type="button" class="br-btn" data-cancelar>Cancelar chaves antigas</button><span style="flex:1"></span><button type="button" class="br-btn" data-x>Fechar</button><button type="button" class="br-btn pri" data-gerar>Gerar arquivo conectado</button></div></div>';
    o.addEventListener("click", e => {
      if (e.target === o || e.target.closest("[data-x]")) return J.frConectadoFechar();
      const b = e.target.closest("button");
      if (b && b.hasAttribute("data-gerar")) gerar(b);
      if (b && b.hasAttribute("data-cancelar")) cancelar(b);
    });
    D.body.appendChild(o);
    D.addEventListener("keydown", J.frConectadoTecla);
    const g = o.querySelector("[data-gerar]"); if (g) g.focus();
  }
  window.pdExcelAbrir = abrir;
})();
