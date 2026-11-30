/* Medida disciplinar gerada pelo Painel ServCamp (plano em docs/medida-disciplinar.md).
   Fica fora do index.html porque ele está no limite de tamanho (test/auth_exigencia).
   O servidor é o api/_faltas.js (rotas medida, medida_lancada, medida_cancelar, medidas_geradas).
   Aqui, encaixado na tela Faltas da Supervisão:
   • em cada falta em aberto, o botão "Gerar medida": tipo, dias, data, as faltas e situações,
     o motivo, e o documento A4 mudando ao vivo ao lado; depois imprime ou salva em PDF;
   • a aba "Medidas geradas": o que cada supervisor gerou e ainda falta lançar no SAR2G
     (a coordenação vê todas as áreas, separadas por supervisor);
   • o lembrete no perfil de quem gerou: enquanto a medida não aparece no SAR2G, ele fica lá.
   Quem decide a medida é o supervisor: o sistema não sugere tipo nem cria regra.
   Esconder botão é conveniência: quem barra é o servidor. */
(function(){
"use strict";
const MDS={lista:null,em:0,carregando:null,erro:null,coord:false,minhas:0,filtro:"PENDENTE",busca:"",ed:null,avisado:false,zoom:null,sels:{},fil:{},sf:{}};
const TIPOS={
  ADVERTENCIA_VERBAL:{rot:"Advertência verbal",sub:"Conversa registrada por escrito",dica:"Para a primeira ocorrência leve: o registro guarda que a conversa aconteceu."},
  ADVERTENCIA_ESCRITA:{rot:"Advertência escrita",sub:"Aviso formal assinado",dica:"Aviso formal que o colaborador assina. Conta no histórico de reincidência."},
  SUSPENSAO:{rot:"Suspensão",sub:"Afastamento sem remuneração",dica:"Afasta o colaborador sem salário pelos dias escolhidos (de 1 a 30)."}
};
const SITUACOES={FALTA_INJUSTIFICADA:"Falta injustificada",ATRASO:"Atraso",SAIDA_ANTECIPADA:"Saída antecipada sem autorização",ABANDONO_POSTO:"Abandono de posto",DESCUMPRIMENTO:"Descumprimento de norma ou procedimento",CONDUTA:"Conduta inadequada no posto"};
const MES=["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];

const esc=s=>String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const iso=d=>String(d||"").slice(0,10);
const dma=d=>{const s=iso(d);return /^\d{4}-\d{2}-\d{2}$/.test(s)?s.slice(8,10)+"/"+s.slice(5,7)+"/"+s.slice(0,4):"—";};
const dm=d=>{const s=iso(d);return s?s.slice(8,10)+"/"+s.slice(5,7):"—";};
const extenso=d=>{const s=iso(d);return s?(+s.slice(8,10))+" de "+MES[+s.slice(5,7)-1]+" de "+s.slice(0,4):"";};
const hojeSP=()=>new Date(Date.now()-3*3600000).toISOString().slice(0,10);
const quando=t=>{const x=Date.parse(t);if(!x)return"";const s=new Date(x-3*3600000).toISOString();return s.slice(8,10)+"/"+s.slice(5,7)+" às "+s.slice(11,16);};
const lista=l=>l.length<2?l.join(""):l.slice(0,-1).join(", ")+" e "+l[l.length-1];
const uk=()=>sessionStorage.getItem("userKey")||"";
const logado=()=>sessionStorage.getItem("logged")==="1";
const nomeDe=k=>{try{return(USERS[k]&&USERS[k].nome)||k;}catch(e){return k;}};
const titulo=s=>typeof fmNomeCard==="function"?fmNomeCard(s):String(s||"");
const svg=p=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+p+'</svg>';
const IC={
  doc:svg('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>'),
  imp:svg('<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>'),
  ok:svg('<path d="m5 12 5 5 9-10"/>'),
  x:svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  clip:svg('<path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>'),
  olho:svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  ADVERTENCIA_VERBAL:svg('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"/><path d="M9 11h6M9 14h4"/>'),
  ADVERTENCIA_ESCRITA:svg('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="m9 16 1.5-3.5L16 7l2 2-5.5 5.5z"/>'),
  SUSPENSAO:svg('<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4M10 14v4M14 14v4"/>'),
  seta:svg('<path d="m9 6 6 6-6 6"/>'),menos:svg('<path d="M5 12h14"/>'),mais:svg('<path d="M12 5v14M5 12h14"/>'),
  ass:svg('<path d="m3 17 3.5-1L17 5.5a2.1 2.1 0 0 0-3-3L3.5 13z"/><path d="M13 21h8"/>'),
  qr:svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1"/>'),
  ajustar:svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  info:svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  user:svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  cal:svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  pin:svg('<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
  users:svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14a5 5 0 0 1 5 5"/>'),
  build:svg('<rect x="4" y="3" width="11" height="18" rx="1"/><path d="M15 9h5v12h-5M8 7h3M8 11h3M8 15h3"/>'),
  chevd:svg('<path d="m6 9 6 6 6-6"/>'),
  calc:svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M9 15l2 2 4-4"/>'),
  send:svg('<path d="M10 14 21 3M21 3l-6.5 18a.55.55 0 0 1-1 0L10 14l-7-3.5a.55.55 0 0 1 0-1z"/>'),
  trash:svg('<path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'),
  quote:svg('<path d="M10 11H6a1 1 0 0 1-1-1V8a2 2 0 0 1 2-2h1M10 11v3a3 3 0 0 1-3 3M19 11h-4a1 1 0 0 1-1-1V8a2 2 0 0 1 2-2h1M19 11v3a3 3 0 0 1-3 3"/>')
};

async function api(t,metodo,corpo){
  const r=await fetch("/api/rh?modulo=faltas&t="+t,{method:metodo||"GET",headers:corpo?{"Content-Type":"application/json"}:{},body:corpo?JSON.stringify(corpo):undefined});
  const j=await r.json().catch(()=>({}));
  if(!r.ok){const e=new Error(j.error||("Falha ("+r.status+")"));e.codigo=j.codigo;e.dados=j;e.status=r.status;throw e;}
  return j;
}
function podeGerar(){
  const d=typeof FM!=="undefined"&&FM.dados;
  return !!(d&&d.medida&&d.medida.pode_gerar);
}
function carregar(forcar){
  if(!logado())return Promise.resolve();
  if(MDS.carregando)return MDS.carregando;
  if(!forcar&&MDS.lista&&Date.now()-MDS.em<60000)return Promise.resolve();
  MDS.carregando=api("medidas_geradas").then(j=>{
    MDS.lista=j.geradas||[];MDS.coord=!!j.coordenacao;MDS.minhas=j.minhasPendentes||0;MDS.em=Date.now();MDS.erro=null;
  }).catch(e=>{if(e.status===403){MDS.lista=[];MDS.em=Date.now();}else MDS.erro=e.message;})
    .finally(()=>{MDS.carregando=null;lembrete();if(document.querySelector("#pg-faltassup.active"))redesenhar();});
  return MDS.carregando;
}
const geradasDoCaso=k=>(MDS.lista||[]).filter(g=>g.caso===k&&g.status!=="CANCELADA");
window.mdGeradasDoCaso=geradasDoCaso; // o comunicado semanal (assets/comunicado) mostra as medidas já geradas de cada colaborador

/* ═════════ documento ═════════
   O mesmo HTML na prévia e na impressão. Suspensão: modelo oficial transcrito do PDF de 26/10/2026.
   Advertência: provisório, no mesmo formato, até chegar o modelo oficial. */
const DOC_CSS=`.md-doc{box-sizing:border-box;width:794px;min-height:1123px;padding:64px 72px 70px;background:#fff;color:#111;font-family:Arial,Helvetica,sans-serif;font-size:13.5px;line-height:1.55;position:relative}
.md-doc .logo{text-align:center;margin:-16px 0 4px}
.md-doc .logo svg{width:230px;height:auto}
.md-doc .emp{text-align:center;font-weight:700;font-size:15px;letter-spacing:.02em}
.md-doc h1{margin:26px 0 22px;text-align:center;font-size:15.5px;font-weight:700}
.md-doc .re{font-weight:700;margin:0 0 18px}
.md-doc p{margin:0 0 16px;text-align:justify}
.md-doc .mt{font-weight:700;text-decoration:underline;margin:22px 0 10px;text-align:left}
.md-doc .mv{font-weight:700;text-decoration:underline;text-transform:uppercase;text-align:justify;white-space:pre-wrap;margin:0 0 22px}
.md-doc .lc{display:flex;justify-content:space-between;margin:34px 0 54px}
.md-doc .ass{display:grid;grid-template-columns:1fr 1fr;gap:34px 46px}
.md-doc .ln{border-top:1px solid #111;padding-top:5px;font-size:12px;text-align:center}
.md-doc .ci{font-size:12.5px}
.md-doc .tes{font-size:12px;line-height:2.1}
.md-doc .rod{position:absolute;left:72px;right:72px;bottom:28px;border-top:1px solid #ccc;padding-top:6px;font-size:9.5px;color:#555;display:flex;justify-content:space-between;gap:12px}
.md-doc .vz{color:#b42318;font-style:italic;text-decoration:none;text-transform:none;font-weight:400}`;
function injetaCss(){if(document.getElementById("md-doc-css"))return;const s=document.createElement("style");s.id="md-doc-css";s.textContent=DOC_CSS;document.head.appendChild(s);}
// Logo do Grupo ServCamp para papel branco (vetor: sai nítido na prévia, na impressão e no PDF)
const LOGO_SC='<svg class="logo-sc" viewBox="0 0 400 140" role="img" aria-label="Grupo ServCamp terceirizações"><defs><linearGradient id="mdLgC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9ced6"/><stop offset="1" stop-color="#848a94"/></linearGradient><linearGradient id="mdLgA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3f78f0"/><stop offset="1" stop-color="#1b3f9e"/></linearGradient><clipPath id="mdLcC"><rect x="-20" y="-20" width="122" height="260"/></clipPath><clipPath id="mdLcA"><rect x="16" y="-20" width="140" height="260"/></clipPath></defs><g transform="translate(4 2)"><g clip-path="url(#mdLcC)"><path d="M103.54 41.46A47 47 0 1 0 55.36 94.97L56.27 68.99A21 21 0 1 1 77.8 45.08Z" fill="#5d636d" transform="translate(-6 3)"/><path d="M103.54 41.46A47 47 0 1 0 55.36 94.97L56.27 68.99A21 21 0 1 1 77.8 45.08Z" fill="url(#mdLgC)"/></g><g clip-path="url(#mdLcA)"><path d="M52.84 45.71A47 47 0 1 1 14.46 85.46L40.2 89.08A21 21 0 1 0 57.35 71.32Z" fill="#14307f" transform="translate(-6 3)"/><path d="M52.84 45.71A47 47 0 1 1 14.46 85.46L40.2 89.08A21 21 0 1 0 57.35 71.32Z" fill="url(#mdLgA)"/></g></g><text x="132" y="44" font-size="25" fill="#7d838d" style="font-family:Segoe UI,Arial,sans-serif;font-style:italic">Grupo</text><text x="124" y="96" font-size="54" font-style="italic" textLength="268" lengthAdjust="spacingAndGlyphs" style="font-family:Segoe UI Black,Arial Black,Arial,sans-serif;font-weight:900;letter-spacing:-1px"><tspan fill="#7d838d">SERV</tspan><tspan fill="#1b3f9e">CAMP</tspan></text><text x="390" y="126" font-size="21" fill="#7d838d" text-anchor="end" style="font-family:Segoe UI,Arial,sans-serif;font-style:italic">terceirizações</text></svg>';
const FECHO="Não só esperamos que tome as necessárias providências a fim de que não se repita (m) a (s) irregularidade (s) acima discriminada (s), como também aproveitamos para esclarecer-lhes que a repetição ou a prática de outra Prevista em nossos Regulamentos, Ordens de Serviços, etc., irá contribuir desfavoravelmente em seu progresso nesta Empresa, além de poder acarretar-lhe penalidades mais severas, conforme preceitua as disposições do Artigo 482 e suas alíneas da Consolidação das leis do trabalho.";
// d: { empresa, re, nome, tipoId, dias, inicio, motivo, docData, numero, geradoPor, geradoEm }
function docHtml(d){
  const vz=t=>`<span class="vz">${t}</span>`;
  const nome=esc(String(d.nome||"").toUpperCase()),re=esc(d.re);
  const dt=d.inicio?esc(dma(d.inicio)):vz("(data)");
  let tit,abre,mt;
  if(d.tipoId==="SUSPENSAO"){
    const n=Number(d.dias)||0;
    tit="AVISO DO EMPREGADOR PARA SUSPENDER O EMPREGADO DO SERVIÇO";
    abre=`Na conformidade da Consolidação das leis do trabalho pelo presente o notificamos que a partir de <b>${dt}</b> esta suspenso de suas atividades pelo período de <b>${n||vz("(dias)")}</b> dia (s) pelo seguinte motivo:`;
    mt="MOTIVO DA SUSPENSÃO";
  }else if(d.tipoId==="ADVERTENCIA_VERBAL"){
    tit="REGISTRO DE ADVERTÊNCIA VERBAL";
    abre=`Na conformidade da Consolidação das leis do trabalho, registramos que em <b>${dt}</b> o(a) colaborador(a) acima foi advertido(a) verbalmente pelo seguinte motivo:`;
    mt="MOTIVO DA ADVERTÊNCIA VERBAL";
  }else if(d.tipoId==="ADVERTENCIA_ESCRITA"){
    tit="AVISO DO EMPREGADOR DE ADVERTÊNCIA DISCIPLINAR";
    abre=`Na conformidade da Consolidação das leis do trabalho pelo presente o advertimos formalmente, em <b>${dt}</b>, pelo seguinte motivo:`;
    mt="MOTIVO DA ADVERTÊNCIA";
  }else{
    tit=vz("Escolha o tipo da medida ao lado");abre=vz("O texto do documento aparece aqui conforme o tipo escolhido.");mt="MOTIVO";
  }
  const motivo=String(d.motivo||"").trim();
  const rod=d.numero?`<div class="rod"><span>Painel ServCamp · documento <b>${esc(d.numero)}</b></span><span>Gerado em ${esc(dma(d.geradoEm))}${d.geradoPor?" por "+esc(nomeDe(d.geradoPor)):""}</span></div>`
    :`<div class="rod"><span>Painel ServCamp · prévia: o número do documento sai ao gerar</span><span></span></div>`;
  return `<div class="md-doc">
  <div class="logo">${LOGO_SC}</div>
  <div class="emp">${d.empresa?esc(String(d.empresa).toUpperCase()):vz("(empresa)")}</div>
  <h1>${tit}</h1>
  <div class="re">RE: ${re} – ${nome}</div>
  <p>${abre}</p>
  <div class="mt">${mt}</div>
  <div class="mv">${motivo?esc(motivo):vz("O motivo escrito ao lado aparece aqui.")}</div>
  <p>${FECHO}</p>
  <div class="lc"><span>Campinas, ${esc(extenso(d.docData||hojeSP()))}</span><span>atenciosamente</span></div>
  ${d.digital?"":`  <div class="ass">
    <div><div class="ci">CIENTE: ____/____/______</div><div style="height:46px"></div><div class="ln">Assinatura do Colaborador</div></div>
    <div><div style="height:30px"></div><div class="ln">ASSINATURA DO EMPREGADOR</div>
      <div class="tes">TESTEMUNHA:<br>Nome: ______________________________<br>Doc.: _______________________________<br>TESTEMUNHA:<br>Nome: ______________________________<br>Doc.: _______________________________</div></div>
  </div>`}
  ${rod}
</div>`;
}
// Imprime numa moldura escondida: a janela de impressão do navegador já oferece "Salvar como PDF".
function imprimir(d){
  const f=document.createElement("iframe");
  f.setAttribute("aria-hidden","true");f.style.cssText="position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(f);
  const doc=f.contentDocument;
  doc.open();
  doc.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc((d.numero||"Medida disciplinar")+" - "+d.nome)}</title><style>@page{size:A4;margin:0}html,body{margin:0;background:#fff}${DOC_CSS}.md-doc{min-height:297mm;width:210mm}</style></head><body>${docHtml(d)}</body></html>`);
  doc.close();
  setTimeout(()=>{try{f.contentWindow.focus();f.contentWindow.print();}catch(e){alert("Não foi possível abrir a impressão: "+e.message);}setTimeout(()=>f.remove(),60000);},250);
}
const docDaGerada=g=>({empresa:g.empresa,re:g.re,nome:g.nome,tipoId:g.tipoId,dias:g.dias,inicio:g.inicio,motivo:g.motivo,docData:iso(new Date(Date.parse(g.geradaEm)-3*3600000).toISOString()),numero:g.numero,geradoPor:g.geradaPor,geradoEm:new Date(Date.parse(g.geradaEm)-3*3600000).toISOString()});

// a tela de assinatura (assets/medida/assinatura.js) e o teste do PDF (test/assinatura.test.js) usam o mesmo documento
window.mdDocHtml=docHtml;window.mdDocDaGerada=docDaGerada;window.mdInjetaCss=()=>injetaCss();
window.mdApi=(t,metodo,corpo)=>api(t,metodo,corpo);window.mdRecarregar=()=>carregar(true);
window.mdGerada=k=>(MDS.lista||[]).find(g=>g.chave===k)||null;

/* A tela de assinatura vem em arquivos à parte (index.html). Com sinal fraco, um deles pode não chegar: sem o .js
   o botão não fazia nada; sem o .css a janela era criada sem estilo, no fim da página, e não aparecia. Antes de abrir,
   confere os três e busca de novo o que faltar; se ainda assim não vier, avisa em vez de ficar calado. */
const AS_ARQ={css:"/assets/medida/assinatura.css",qr:"/assets/vendor/qrcode-generator.js",js:"/assets/medida/assinatura.js"};
const cssOk=()=>[...document.querySelectorAll('link[rel="stylesheet"]')].some(l=>{if((l.getAttribute("href")||"").split("?")[0]!==AS_ARQ.css)return false;try{return!!(l.sheet&&l.sheet.cssRules.length);}catch(e){return false;}});
function buscaArq(tipo,url){
  return new Promise(ok=>{
    const el=document.createElement(tipo==="css"?"link":"script"),fim=v=>{clearTimeout(t);ok(v);},t=setTimeout(()=>fim(false),20000);
    const u=url+(url[0]==="/"?"?r="+Date.now():""); // o da CDN tem versão no endereço: deixa o navegador guardar
    if(tipo==="css"){el.rel="stylesheet";el.href=u;}else el.src=u;
    el.onload=()=>fim(true);el.onerror=()=>{el.remove();fim(false);};
    document.head.appendChild(el);
  });
}
let asCarregando=null;
function garanteAssinatura(){
  if(asCarregando)return asCarregando;
  asCarregando=(async()=>{
    if(!cssOk())await buscaArq("css",AS_ARQ.css);
    if(typeof window.qrcode!=="function")await buscaArq("js",AS_ARQ.qr);
    if(typeof window.mdAssinar!=="function")await buscaArq("js",AS_ARQ.js);
    return cssOk()&&typeof window.mdAssinar==="function";
  })().finally(()=>{asCarregando=null;});
  return asCarregando;
}
const SEM_TELA="Não consegui abrir a tela de assinatura: a internet do celular falhou ao carregar. Confira o sinal e toque de novo.";
window.mdAssinarSeguro=async x=>{if(await garanteAssinatura())window.mdAssinar(x);else alert(SEM_TELA);};
window.mdViaSegura=async x=>{if(await garanteAssinatura())window.mdVia(x);else alert(SEM_TELA);};

/* ═════════ editor ═════════ */
function casoDe(k){const d=FM.dados;return d&&d.casos.find(c=>c.re+"|"+c.primeiraFalta===k)||null;}
function histDe(c){
  const H=FM.hist;
  const med=H&&!H.erro?((H.porRE[c.re]||[]).filter(m=>!/CANCEL/i.test(m.fase||""))):null;
  const p=H&&!H.erro?(H.faltas||[]).find(f=>String(f.re)===String(c.re)&&String(f.nome||"").split(" ")[0]===String(c.nome||"").split(" ")[0]):null;
  return{med,faltasAno:p?p.datas.length:null,datas:p?p.datas.map(iso):(H&&!H.erro?[]:null)};
}
function motivoAuto(E){
  const c=E.c,fl=[...E.faltas].sort(),p=[];
  if(E.sits.has("FALTA_INJUSTIFICADA")&&fl.length){
    const posto=c.posto&&!/^Reserva técnica/.test(c.posto)?" no posto "+c.posto:"";
    p.push(`Faltou ao trabalho sem apresentar justificativa ${fl.length===1?"no dia":"nos dias"} ${lista(fl.map(dma))}${posto}.`);
  }
  const outras=[...E.sits].filter(s=>s!=="FALTA_INJUSTIFICADA").map(s=>SITUACOES[s].toLowerCase());
  if(outras.length)p.push((p.length?"Também foi registrado: ":"Foi registrado: ")+lista(outras)+".");
  return p.join(" ");
}
function abrir(k){
  const c=casoDe(k);if(!c){alert("Não encontrei esta ocorrência. Atualize a tela.");return;}
  const fl=[...new Set(c.faltas||[])].sort();
  MDS.ed={c,k,foco:"tipo",tipo:"",dias:1,inicio:hojeSP(),docData:hojeSP(),empresa:c.empresa||"",faltas:new Set(fl),sits:new Set(["FALTA_INJUSTIFICADA"]),motivo:"",manual:false,confirma:false,sair:false,enviando:false,erro:null,repetida:null,gerada:null};
  MDS.ed.motivo=motivoAuto(MDS.ed);
  injetaCss();
  const ov=document.createElement("div");ov.id="md-ov";ov.className="md-ov";
  ov.innerHTML=`<div class="md-win" role="dialog" aria-modal="true" aria-labelledby="md-tit">`+
    `<div class="md-hd"><div class="md-hd-ic">${IC.doc}</div><div class="t"><b id="md-tit">Gerar medida disciplinar</b><span><strong>${esc(titulo(c.nome))}</strong> · RE ${esc(c.re)} · ${esc(c.posto||"sem posto")}</span></div>`+
      `<button type="button" class="md-x" data-md="fechar" aria-label="Fechar a janela" title="Fechar (Esc)">${IC.x}</button></div>`+
    `<nav class="md-passos" id="md-passos" aria-label="Passos"></nav>`+
    `<div class="md-corpo"><div class="md-form" id="md-form"></div><div class="md-prev" id="md-prev"></div></div><div class="md-rod" id="md-rod"></div></div>`;
  ov.addEventListener("click",cliqueEd);ov.addEventListener("input",digitouEd);ov.addEventListener("change",mudouEd);
  document.body.appendChild(ov);document.body.style.overflow="hidden";
  document.addEventListener("keydown",teclaEd);window.addEventListener("resize",aoRedimensionar);
  pintaForm();pintaPrev();pintaRod();
  setTimeout(()=>{const b=ov.querySelector(".md-tipo");if(b)b.focus({preventScroll:true});},60);
  setTimeout(()=>ov.classList.add("pintou"),500); // a entrada em cascata só na abertura, não a cada clique
}
const iniciaisDe=n=>String(n||"").split(" ").filter(Boolean).slice(0,2).map(x=>x[0]).join("").toUpperCase();
// Fechar com algo preenchido pede confirmação DENTRO da janela (o confirm() do navegador pode não aparecer e a
// janela ficava presa: o X e o Cancelar não faziam nada).
function fecharEd(forcar){
  const E=MDS.ed;
  if(!forcar&&E&&!E.gerada&&(E.tipo||E.manual)){E.sair=true;E.confirma=false;pintaRod();const b=document.querySelector('#md-rod [data-md="ficar"]');if(b)b.focus();return;}
  const ov=document.getElementById("md-ov");
  document.body.style.overflow="";document.removeEventListener("keydown",teclaEd);window.removeEventListener("resize",aoRedimensionar);
  MDS.ed=null;
  if(ov){ov.classList.add("sai");setTimeout(()=>ov.remove(),180);}
}
function teclaEd(e){
  if(e.key!=="Escape"||!MDS.ed||document.querySelector(".fs-calpop"))return;
  if(MDS.ed.sair){MDS.ed.sair=false;pintaRod();return;} // Esc de novo: continua editando
  fecharEd(false);
}
function docDoEd(E){return{empresa:E.empresa,re:E.c.re,nome:E.c.nome,tipoId:E.tipo,dias:E.dias,inicio:E.inicio,motivo:E.motivo,docData:E.docData,numero:E.gerada&&E.gerada.numero,geradoPor:E.gerada&&E.gerada.geradaPor,geradoEm:E.gerada?new Date(Date.parse(E.gerada.geradaEm)-3*3600000).toISOString():null};}

// Os 4 passos e quando cada um está pronto: o que move a barra de progresso e os ✓ de cada seção.
function passos(E){
  return[
    {k:"tipo",rot:"Tipo da medida",ok:!!E.tipo&&(E.tipo!=="SUSPENSAO"||(E.dias>=1&&E.dias<=30))},
    {k:"datas",rot:"Data e empresa",ok:!!E.inicio&&!!String(E.empresa).trim()},
    {k:"ocor",rot:"O que aconteceu (opcional)",ok:true,opc:true},
    {k:"motivo",rot:"Motivo",ok:String(E.motivo).trim().length>=5}
  ];
}
function pintaPassos(){
  const E=MDS.ed,el=document.getElementById("md-passos");if(!E||!el)return;
  const p=passos(E),feitos=p.filter(x=>x.ok).length;
  el.style.setProperty("--md-prog",(E.gerada?100:feitos/p.length*100)+"%");
  el.innerHTML=`<div class="md-passos-l">${p.map((x,i)=>`<button type="button" class="md-passo${x.ok||E.gerada?" ok":""}" data-md="ir" data-v="${x.k}"><span class="n">${x.ok||E.gerada?IC.ok:i+1}</span><span class="r"><b>${x.rot}</b></span></button>`).join("")}</div>`+
    `<div class="md-passos-b" aria-hidden="true"><i></i></div><span class="md-passos-c">${E.gerada?"Documento gerado":feitos===p.length?"Tudo pronto para gerar":feitos+" de "+p.length+" passos prontos"}</span>`;
}
const ORDEM_P=["tipo","datas","ocor","motivo"];
// O que falta em cada passo, dito com todas as letras (aparece ao lado do "Continuar" desabilitado)
function faltaDoPasso(E,k){
  if(k==="tipo")return!E.tipo?"Escolha o tipo da medida.":(E.tipo==="SUSPENSAO"&&!(E.dias>=1&&E.dias<=30)?"Informe de 1 a 30 dias de suspensão.":"");
  if(k==="datas")return!E.inicio?"Preencha a data da medida.":(!String(E.empresa).trim()?"Preencha a empresa.":"");
  if(k==="motivo")return String(E.motivo).trim().length<5?"Escreva o motivo (pelo menos 5 letras).":"";
  return"";
}
const contDoPasso=(E,k)=>{
  const prox=ORDEM_P[ORDEM_P.indexOf(k)+1];if(!prox)return"";
  const f=faltaDoPasso(E,k);
  return `<button type="button" class="md-b pri" data-md="prox" data-v="${prox}"${f?" disabled":""}>Continuar ${IC.seta}</button>${f?`<span class="md-falta">${f}</span>`:""}`;
};
// Digitar a empresa (ou os dias) não redesenha o formulário, para o teclado não fechar: então o "Continuar" e o
// número do passo são atualizados aqui. Antes disso o botão ficava desabilitado mesmo com tudo preenchido.
function sincronizaPasso(){
  const E=MDS.ed;if(!E||E.gerada)return;
  const k=E.foco||"tipo",sec=document.getElementById("md-p-"+k);if(!sec||!sec.classList.contains("foco"))return;
  const ok=passos(E)[ORDEM_P.indexOf(k)].ok,cont=sec.querySelector(".md-cont"),n=sec.querySelector(".md-sec-h .md-n");
  if(cont)cont.innerHTML=contDoPasso(E,k);
  if(n){n.classList.toggle("ok",ok);n.innerHTML=ok?IC.ok:String(ORDEM_P.indexOf(k)+1);}
}
const cabPasso=(k,n,tit,sub,ok)=>`<div class="md-sec-h" title="${esc(sub)}"><span class="md-n${ok?" ok":""}">${ok?IC.ok:n}</span><h5>${tit}</h5></div>`;
function pintaForm(){
  const E=MDS.ed,el=document.getElementById("md-form");if(!E||!el)return;
  const c=E.c,h=histDe(c),trava=!!E.gerada,P=passos(E);
  let hist;
  if(!h.med)hist=`<div class="md-hist-v">Carregando o histórico…</div>`;
  else{
    // os dois cartões abrem a lista que está por trás do número (clicar de novo fecha)
    const n=h.med.length,ult=h.med[0],nf=h.datas?h.datas.length:h.faltasAno;
    const cartao=(k,num,rot,cls)=>`<button type="button" class="md-hk${E.ver===k?" on":""}${cls?" "+cls:""}" data-md="ver" data-v="${k}" aria-expanded="${E.ver===k}"><b>${num}</b><span>${rot}</span><i aria-hidden="true">›</i></button>`;
    hist=`<div class="md-hist-k">${cartao("faltas",nf==null?"—":nf,(nf===1?"falta injustificada":"faltas injustificadas")+" no ano","")}${cartao("medidas",n,(n===1?"medida":"medidas")+" no ano"+(n>=2?" · reincidente":"")+(ult?" · última em "+esc(dm(ult.data)):""),n>=2?"er":"")}</div>`;
    if(E.ver==="faltas")hist+=h.datas&&h.datas.length?`<div class="md-hist-d"><span class="md-rot">Faltas injustificadas desde ${esc(dma(FM.hist.desde))}</span><div class="md-hist-dt">${[...h.datas].sort().reverse().map(d=>`<span${E.faltas.has(d)?' class="atual" title="Falta desta ocorrência"':""}>${esc(dm(d))}</span>`).join("")}</div></div>`:`<div class="md-hist-d md-hist-v">Nenhuma falta injustificada no ano.</div>`;
    if(E.ver==="medidas")hist+=n?`<div class="md-hist-d"><span class="md-rot">Medidas desde ${esc(dma(FM.hist.desde))}</span><div class="md-hist-l">${h.med.map(m=>`<div><b>${esc(dm(m.data))}</b><span>${esc(typeof fmMedTxtH==="function"?fmMedTxtH(m):m.tipo)}${m.motivo?`<em>${esc(m.motivo)}</em>`:""}</span></div>`).join("")}</div></div>`:`<div class="md-hist-d md-hist-v">Nenhuma medida no ano: esta seria a primeira.</div>`;
  }
  const ant=geradasDoCaso(E.k).filter(g=>!E.gerada||g.chave!==E.gerada.chave);
  const avisoAnt=ant.length?`<div class="md-alerta"><b>Atenção:</b> já ${ant.length===1?"existe a medida":"existem as medidas"} ${lista(ant.map(g=>`<b>${esc(g.numero)}</b> (${esc(TIPOS[g.tipoId]?TIPOS[g.tipoId].rot:g.tipo)}, ${g.status==="LANCADA"?"lançada no SAR2G":"falta lançar no SAR2G"})`))} para esta ocorrência.</div>`:"";
  const tipos=Object.keys(TIPOS).map(t=>`<button type="button" class="md-tipo${E.tipo===t?" on":""}" data-md="tipo" data-v="${t}" title="${esc(TIPOS[t].dica)}" aria-pressed="${E.tipo===t}"${trava?" disabled":""}><span class="ic">${IC[t]}</span><b>${TIPOS[t].rot}</b><span>${TIPOS[t].sub}</span></button>`).join("");
  const explica=E.tipo?`<div class="md-explica">${IC.info}<span>${esc(TIPOS[E.tipo].dica)}</span></div>`:`<div class="md-explica vz">${IC.info}<span>Escolha um dos três tipos. O título e o texto do documento mudam conforme a escolha.</span></div>`;
  const dias=E.tipo==="SUSPENSAO"?`<div class="md-dias"><div><label for="md-dias">Quantos dias de suspensão?</label><small>De 1 a 30 dias, contados a partir da data do passo 2.</small></div><div class="md-step"><button type="button" data-md="dias" data-v="-1" aria-label="Menos um dia"${trava||E.dias<=1?" disabled":""}>${IC.menos}</button><input id="md-dias" type="number" min="1" max="30" value="${E.dias}" data-md="diasIn"${trava?" disabled":""}><button type="button" data-md="dias" data-v="1" aria-label="Mais um dia"${trava||E.dias>=30?" disabled":""}>${IC.mais}</button></div></div>`:"";
  const prov=E.tipo&&E.tipo!=="SUSPENSAO"?`<p class="md-dica">Modelo de advertência provisório, até chegar o oficial.</p>`:"";
  const fl=[...new Set(c.faltas||[])].sort();
  const dts=fl.map(d=>`<button type="button" class="md-chip dt${E.faltas.has(d)?" on":""}" data-md="falta" data-v="${d}" aria-pressed="${E.faltas.has(d)}"${trava?" disabled":""}>${esc(typeof fmDdS==="function"?fmDdS(d):dm(d))}</button>`).join("");
  const sits=Object.keys(SITUACOES).map(s=>`<button type="button" class="md-chip${E.sits.has(s)?" on":""}" data-md="sit" data-v="${s}" aria-pressed="${E.sits.has(s)}"${trava?" disabled":""}>${esc(SITUACOES[s])}</button>`).join("");
  const conta=E.motivo.length,limite=1500;
  // Um foco por vez: o passo aberto aparece completo; os outros viram uma linha com o resumo e "Editar".
  const foco=E.gerada?null:(E.foco||"tipo"),ORDEM=["tipo","datas","ocor","motivo"];
  const resumo={
    tipo:()=>E.tipo?TIPOS[E.tipo].rot+(E.tipo==="SUSPENSAO"?" · "+E.dias+(E.dias===1?" dia":" dias"):""):"Nenhum tipo escolhido",
    datas:()=>(E.inicio?dma(E.inicio):"sem data")+" · "+(String(E.empresa).trim()||"sem empresa"),
    ocor:()=>E.faltas.size||E.sits.size?E.faltas.size+(E.faltas.size===1?" falta":" faltas")+(E.sits.size?" · "+[...E.sits].slice(0,2).map(s=>SITUACOES[s]).join(", ")+(E.sits.size>2?"…":""):""):"Nada marcado · você escreve o motivo",
    motivo:()=>String(E.motivo).trim()?String(E.motivo).trim().slice(0,80)+(String(E.motivo).trim().length>80?"…":""):"Motivo ainda em branco"
  };
  const TIT={tipo:"Qual medida aplicar?",datas:E.tipo==="SUSPENSAO"?"Quando começa e em qual empresa?":"Quando e em qual empresa?",ocor:"O que aconteceu? (opcional)",motivo:"Motivo que vai no documento"};
  const SUB={tipo:"Escolha o tipo. Na suspensão, diga também quantos dias.",datas:"A data da medida, a data impressa no documento e a empresa do cabeçalho.",ocor:"Opcional. Marque as faltas e o que houve para o motivo, no passo 4, já vir escrito; ou pule este passo e escreva o motivo à mão.",motivo:"Já vem escrito a partir do passo 3. Pode reescrever com as suas palavras: o texto sai igual no papel."};
  const passo=(k,corpo)=>{
    const i=ORDEM.indexOf(k),ok=P[i].ok;
    if(foco!==k)return `<button type="button" class="md-res${ok?" ok":" pend"}" id="md-p-${k}" data-md="foco" data-v="${k}"${trava?" disabled":""}><span class="md-n${ok?" ok":""}">${ok?IC.ok:i+1}</span><span class="t"><b>${TIT[k]}</b><small>${esc(resumo[k]())}</small></span><em>${trava?"":ok?"Editar":"Preencher"}</em></button>`;
    const prox=ORDEM[i+1],cont=prox?`<div class="md-cont">${contDoPasso(E,k)}</div>`:"";
    return `<section class="md-sec foco" id="md-p-${k}">${cabPasso(k,i+1,TIT[k],SUB[k],ok)}<p class="md-sub">${SUB[k]}</p>${corpo}${cont}</section>`;
  };
  const corpoTipo=`<div class="md-tipos" role="group" aria-label="Tipo da medida">${tipos}</div>${dias}${prov}`;
  const corpoDatas=`<div class="md-grid2"><label class="md-campo">${E.tipo==="SUSPENSAO"?"Suspenso a partir de":"Data da medida"}<input class="md-in" type="date" value="${E.inicio}" data-md="inicio"${trava?" disabled":""}></label><label class="md-campo">Data do documento<input class="md-in" type="date" value="${E.docData}" data-md="docData"${trava?" disabled":""}></label></div>`+
    `<label class="md-campo" style="margin-top:14px">Empresa (vai no cabeçalho)<input class="md-in" value="${esc(E.empresa)}" placeholder="Ex.: SERV CAMP TERCEIRIZAÇÃO" data-md="empresa" maxlength="80"${trava?" disabled":""}></label>${E.empresa?"":`<p class="md-dica at">A empresa não veio na última planilha para este colaborador: preencha.</p>`}`;
  const corpoOcor=`<span class="md-rot">Faltas desta ocorrência</span><div class="md-chips">${dts||'<span class="md-dica">Sem datas.</span>'}</div><span class="md-rot" style="margin-top:16px">Situações</span><div class="md-chips">${sits}</div>`;
  const corpoMotivo=`<div class="md-ta-h"><span class="md-tag ${E.manual?"man":"auto"}">${E.manual?"Escrito por você":"Texto automático"}</span>${E.manual&&!trava?`<button type="button" data-md="refaz">Voltar ao texto automático</button>`:""}<small class="md-conta${conta>limite*.9?" quase":""}">${conta}/${limite}</small></div>`+
    `<textarea class="md-ta" data-md="motivo" maxlength="${limite}" placeholder="Descreva o motivo da medida"${trava?" disabled":""}>${esc(E.motivo)}</textarea>`;
  el.innerHTML=
    `<section class="md-sec md-ctx"><div class="md-sec-h"><h5>Histórico no ano</h5><small class="md-sec-d">clique num número para ver a lista</small></div><div class="md-hist">${hist}</div>${avisoAnt}</section>`+
    passo("tipo",corpoTipo)+passo("datas",corpoDatas)+passo("ocor",corpoOcor)+passo("motivo",corpoMotivo);
}
// No celular o documento aparece em texto, numa coluna, no tamanho de leitura: a folha A4 encolhida e rolando para o
// lado não se lê sem pinça. É o MESMO documento (o mesmo HTML), só reflui para caber; "Ver como fica impresso" volta à folha A4.
const estreita=()=>!!(window.matchMedia&&window.matchMedia("(max-width:760px)").matches);
const leitura=()=>estreita()&&!MDS.a4;
function aoRedimensionar(){const e=estreita();if(MDS.estreitaAntes!==e)pintaPrev();else escala();}
function pintaPrev(mudou){
  const E=MDS.ed,el=document.getElementById("md-prev");if(!E||!el)return;
  const z=MDS.zoom,lei=leitura();MDS.estreitaAntes=estreita();
  const controles=lei?`<button type="button" class="md-b" data-md="a4">Ver como fica impresso</button>`
    :(estreita()?`<button type="button" class="md-b" data-md="a4">Ver em texto</button>`:"")+`<div class="md-zoom" role="group" aria-label="Zoom da prévia"><button type="button" data-md="zoom" data-v="-1" aria-label="Diminuir">${IC.menos}</button><span id="md-zoom-v">${z?Math.round(z*100)+"%":"Ajustado"}</span><button type="button" data-md="zoom" data-v="1" aria-label="Aumentar">${IC.mais}</button><button type="button" data-md="zoom" data-v="fit" aria-label="Ajustar à largura" title="Ajustar à largura">${IC.ajustar}</button></div>`;
  el.innerHTML=`<div class="md-prev-h"><div><b>${lei?"Leitura do documento":"Prévia do documento"}</b><span>${E.gerada?"Documento "+esc(E.gerada.numero)+" · pronto para imprimir":lei?"Muda na hora conforme você preenche":"Folha A4 · muda na hora conforme você preenche"}</span></div>${controles}</div>`+
    `<div id="md-cx"${lei?' class="md-leitura"':""}><div class="md-papel${mudou?" mudou":""}" id="md-papel">${docHtml(docDoEd(E))}</div></div>`;
  escala();
}
// Ajuste automático: a folha inteira cabe na área da prévia quando a tela deixa (largura E altura); em tela baixa
// não passa de 62% (abaixo disso o texto fica ilegível) e a prévia rola. O zoom manual sempre vale.
function ajusteDe(){
  const p=document.getElementById("md-papel"),pv=document.getElementById("md-prev");if(!p||!pv)return 1;
  const larg=(pv.clientWidth-56)/794,alt=(pv.clientHeight-84)/Math.max(1,p.offsetHeight);
  let a=Math.min(1,larg,alt);if(a<.62)a=Math.min(larg,.62);
  return Math.max(.35,a);
}
function escala(){
  const p=document.getElementById("md-papel"),cx=document.getElementById("md-cx"),pv=document.getElementById("md-prev");if(!p||!cx||!pv)return;
  if(leitura()){p.style.transform="";cx.style.width="";cx.style.height="";return;} // texto em coluna: sem folha A4 para escalar
  const s=MDS.zoom||ajusteDe();
  p.style.transform="scale("+s+")";p.style.transformOrigin="top left";cx.style.width=(794*s)+"px";cx.style.height=(p.offsetHeight*s)+"px";
  const v=document.getElementById("md-zoom-v");if(v)v.textContent=MDS.zoom?Math.round(s*100)+"%":"Ajustado ("+Math.round(s*100)+"%)";
}
function faltando(E){
  const f=[];
  if(!E.tipo)f.push("o tipo da medida");
  if(E.tipo==="SUSPENSAO"&&!(E.dias>=1&&E.dias<=30))f.push("os dias de suspensão");
  if(!E.inicio)f.push("a data");
  if(String(E.motivo).trim().length<5)f.push("o motivo");
  if(!String(E.empresa).trim())f.push("a empresa");
  return f;
}
function pintaRod(){
  const E=MDS.ed,el=document.getElementById("md-rod");if(!E||!el)return;
  pintaPassos();
  el.classList.toggle("alerta",!!(E.sair||E.confirma||E.repetida));
  if(E.sair){
    el.innerHTML=`<div class="md-rod-txt"><b>Fechar sem gerar a medida?</b><span>O que foi preenchido nesta janela se perde.</span></div><button type="button" class="md-b" data-md="ficar">Continuar preenchendo</button><button type="button" class="md-b er" data-md="descartar">${IC.x}Descartar e fechar</button>`;
    return;
  }
  if(E.gerada){
    el.innerHTML=`<div class="md-rod-txt ok"><span class="md-selo">${IC.ok}</span><div><b>Medida ${esc(E.gerada.numero)} gerada.</b><span>Agora: 1) colete a assinatura no celular (ou imprima e colha no papel); 2) lance no SAR2G. Até a planilha trazer a medida, ela fica no seu perfil como pendente. No papel, anexe depois a foto do documento assinado em "Medidas geradas".</span></div></div><button type="button" class="md-b" data-md="fechar">Fechar</button><button type="button" class="md-b" data-md="imprimir">${IC.imp}Imprimir ou salvar PDF</button><button type="button" class="md-b pri" data-md="assinar">${IC.ass}Assinar no celular</button>`;
    return;
  }
  const f=faltando(E),t=TIPOS[E.tipo];
  if(E.repetida){
    el.innerHTML=`<div class="md-rod-txt am"><b>Já existe medida para esta ocorrência</b><span>${esc(E.repetida)}</span></div><button type="button" class="md-b" data-md="voltar">Voltar</button><button type="button" class="md-b pri" data-md="repetir"${E.enviando?" disabled":""}>Gerar outra mesmo assim</button>`;
    return;
  }
  if(E.confirma){
    const dataDif=E.docData&&E.docData!==hojeSP()?` Na assinatura digital a data impressa é a de hoje (${esc(dma(hojeSP()))}).`:"";
    el.innerHTML=`<div class="md-rod-txt"><b>Assinar e gerar ${esc(t.rot.toLowerCase())}${E.tipo==="SUSPENSAO"?" de "+E.dias+(E.dias===1?" dia":" dias"):""} para ${esc(titulo(E.c.nome))}?</b><span>Você assina, o colaborador lê e assina na tela. Só então a medida recebe o número e sai o QR da via.${dataDif} <button type="button" class="md-lnk" data-md="gerar"${E.enviando?" disabled":""}>${E.enviando?"Gerando…":"Prefiro gerar para imprimir, no papel"}</button></span></div><button type="button" class="md-b" data-md="voltar"${E.enviando?" disabled":""}>Voltar e revisar</button><button type="button" class="md-b pri" data-md="assinar-gerar"${E.enviando?" disabled":""}>${IC.ass}Começar a assinatura</button>`;
    return;
  }
  const resumo=t?`${t.rot}${E.tipo==="SUSPENSAO"?" · "+E.dias+(E.dias===1?" dia":" dias"):""}${E.inicio?" · "+dma(E.inicio):""}`:"Nenhum tipo escolhido";
  el.innerHTML=(E.erro?`<div class="md-rod-txt er"><b>Não deu para gerar</b><span>${esc(E.erro)}</span></div>`:
    `<div class="md-rod-txt"><b>${esc(resumo)}</b><span>${f.length?"Falta preencher "+lista(f)+".":"Tudo pronto. Confira o documento e siga para a assinatura. O SAR2G continua sendo o sistema oficial: depois de gerar, lance a medida lá."}</span></div>`)+
    `<button type="button" class="md-b" data-md="fechar">Cancelar</button><button type="button" class="md-b pri" data-md="confirmar"${f.length?" disabled":""} title="${f.length?"Falta preencher "+esc(lista(f)):"Assinar e gerar o documento"}">${IC.ass}Assinar e gerar</button>`;
}
function atualizaMotivo(){const E=MDS.ed;if(E&&!E.manual)E.motivo=motivoAuto(E);}
function cliqueEd(e){
  const E=MDS.ed;if(!E)return;
  if(e.target.id==="md-ov"){fecharEd(false);return;}
  const b=e.target.closest("[data-md]");if(!b||b.disabled)return;
  const a=b.dataset.md,v=b.dataset.v;
  if(a==="fechar"){fecharEd(!!E.gerada);return;}
  if(a==="ficar"){E.sair=false;pintaRod();return;}
  if(a==="ver"){E.ver=E.ver===v?null:v;const fm=document.getElementById("md-form"),y=fm?fm.scrollTop:0;pintaForm();if(fm)fm.scrollTop=y;return;}
  if(a==="descartar"){fecharEd(true);return;}
  if(a==="ir"||a==="foco"||a==="prox"){if(E.gerada)return;E.foco=v;const fm=document.getElementById("md-form");pintaForm();const s=document.getElementById("md-p-"+v);if(s){s.classList.add("abre");if(fm)fm.scrollTo({top:Math.max(0,s.offsetTop-12),behavior:"smooth"});}
    // "Preencher" leva direto ao campo que falta (empresa vazia, motivo em branco), com o teclado já aberto
    const vazio=v==="datas"&&!String(E.empresa).trim()?s&&s.querySelector('[data-md="empresa"]'):v==="motivo"&&String(E.motivo).trim().length<5?s&&s.querySelector('[data-md="motivo"]'):null;
    if(vazio&&a!=="ir")setTimeout(()=>{try{vazio.focus({preventScroll:true});}catch(x){}},120);
    return;}
  if(a==="a4"){MDS.a4=!MDS.a4;pintaPrev();return;}
  if(a==="zoom"){
    const ajuste=ajusteDe();
    MDS.zoom=v==="fit"?null:Math.min(1.5,Math.max(.35,Math.round(((MDS.zoom||ajuste)+Number(v)*.1)*10)/10));
    escala();return;
  }
  if(a==="imprimir"){imprimir(docDoEd(E));return;}
  if(a==="assinar"){const g=E.gerada;fecharEd(true);if(g)window.mdAssinarSeguro(g);return;}
  if(a==="tipo"){E.tipo=v;E.erro=null;}
  else if(a==="dias"){E.dias=Math.min(30,Math.max(1,(Number(E.dias)||1)+Number(v)));}
  else if(a==="falta"){E.faltas.has(v)?E.faltas.delete(v):E.faltas.add(v);atualizaMotivo();}
  else if(a==="sit"){E.sits.has(v)?E.sits.delete(v):E.sits.add(v);atualizaMotivo();}
  else if(a==="refaz"){E.manual=false;atualizaMotivo();}
  else if(a==="confirmar"){E.confirma=true;E.erro=null;pintaRod();const g=document.querySelector('#md-rod [data-md="gerar"]');if(g)g.focus();return;}
  else if(a==="voltar"){E.confirma=false;E.repetida=null;pintaRod();return;}
  else if(a==="gerar"){gerar(false);return;}
  else if(a==="assinar-gerar"){assinarEGerar();return;}
  else if(a==="repetir"){gerar(true);return;}
  else return;
  // redesenhar o formulário não pode jogar a rolagem para o topo
  const fm=document.getElementById("md-form"),y=fm?fm.scrollTop:0;
  pintaForm();if(fm)fm.scrollTop=y;pintaPrev(true);pintaRod();
}
function digitouEd(e){
  const E=MDS.ed,a=e.target.dataset&&e.target.dataset.md;if(!E||!a)return;
  if(a==="motivo"){
    E.motivo=e.target.value;E.manual=true;
    const sec=e.target.closest(".md-sec"),h=sec&&sec.querySelector(".md-ta-h");
    if(h){
      const tag=h.querySelector(".md-tag");if(tag){tag.className="md-tag man";tag.textContent="Escrito por você";}
      if(!h.querySelector("button")&&tag)tag.insertAdjacentHTML("afterend",`<button type="button" data-md="refaz">Voltar ao texto automático</button>`);
      const ct=h.querySelector(".md-conta");if(ct){ct.textContent=E.motivo.length+"/1500";ct.classList.toggle("quase",E.motivo.length>1350);}
    }
    const n=sec&&sec.querySelector(".md-n"),ok=E.motivo.trim().length>=5;
    if(n&&n.classList.contains("ok")!==ok){n.classList.toggle("ok",ok);n.innerHTML=ok?IC.ok:"4";}
  }
  else if(a==="empresa")E.empresa=e.target.value;
  else if(a==="diasIn")E.dias=Math.min(30,Math.max(1,parseInt(e.target.value,10)||1));
  else return;
  sincronizaPasso();pintaPrev();pintaRod();
}
function mudouEd(e){
  const E=MDS.ed,a=e.target.dataset&&e.target.dataset.md;if(!E||!a)return;
  if(a==="inicio")E.inicio=e.target.value;
  else if(a==="docData")E.docData=e.target.value||hojeSP();
  else if(a==="diasIn"){const fm=document.getElementById("md-form"),y=fm?fm.scrollTop:0;pintaForm();if(fm)fm.scrollTop=y;return;}
  else return;
  const fm=document.getElementById("md-form"),y=fm?fm.scrollTop:0;
  pintaForm();if(fm)fm.scrollTop=y;pintaPrev(true);pintaRod();
}
const corpoGerar=(E,repetir)=>({tipo:E.tipo,dias:E.tipo==="SUSPENSAO"?E.dias:0,inicio:E.inicio,motivo:E.motivo,situacoes:[...E.sits],faltas:[...E.faltas],caso:E.k,
  re:E.c.re,nome:E.c.nome,empresa:E.empresa,cargo:E.c.cargo,posto:E.c.posto,supervisor:E.c.supervisor,repetir:!!repetir});
// Assinar ANTES de gerar: a tela de assinatura abre por cima do editor (que fica como está, para voltar se desistir);
// a medida só é gerada depois que o supervisor e o colaborador assinaram, e a coleta segue na mesma hora.
async function assinarEGerar(){
  const E=MDS.ed;if(!E||E.enviando||E.gerada)return;
  if(!(await garanteAssinatura())){E.erro=SEM_TELA;E.confirma=false;pintaRod();return;}
  const dados=Object.assign({},docDoEd(E),{docData:hojeSP(),numero:null,geradoPor:null,geradoEm:null});
  window.mdAssinarNovo({
    nome:E.c.nome,dados,
    gerar:async repetir=>{
      const j=await api("medida","POST",corpoGerar(E,repetir));
      carregar(true);
      if(typeof hqToast==="function")hqToast("📄 Medida "+(j.medida&&j.medida.numero||"")+" gerada · lance no SAR2G");
      if(MDS.ed===E){fecharEd(true);document.body.style.overflow="hidden";} // o editor já cumpriu o papel; a tela de assinatura segue
      return j.medida;
    },
    aoSair:()=>{if(MDS.ed===E){E.confirma=false;pintaRod();document.body.style.overflow="hidden";}}
  });
}
async function gerar(repetir){
  const E=MDS.ed;if(!E||E.enviando)return;
  E.enviando=true;E.erro=null;pintaRod();
  try{
    const j=await api("medida","POST",corpoGerar(E,repetir));
    E.gerada=j.medida;E.confirma=false;E.repetida=null;
    carregar(true);
    if(typeof hqToast==="function")hqToast("📄 Medida "+(j.medida&&j.medida.numero||"")+" gerada · lance no SAR2G");
  }catch(err){
    if(err.codigo==="JA_GERADA"){E.repetida=err.message;E.confirma=false;}
    else{E.erro=err.message;E.confirma=false;}
  }finally{
    if(MDS.ed===E){E.enviando=false;pintaForm();pintaPrev();pintaRod();}
  }
}

/* ═════════ dentro da tela Faltas da Supervisão ═════════ */
function acaoCaso(c){
  if(!podeGerar())return"";
  const k=c.re+"|"+c.primeiraFalta,gs=geradasDoCaso(k);
  const sel=gs.map(g=>`<span class="md-pill ${g.status==="LANCADA"?"ok":"pend"}"><i></i>${esc(g.numero)} · ${g.status==="LANCADA"?"lançada no SAR2G":"falta lançar no SAR2G"}</span>`).join(" ");
  return `<div class="md-acao"><button type="button" class="md-b pri" data-k="${esc(k)}" onclick="event.stopPropagation();mdAbrir(this.dataset.k)">${IC.doc}${gs.length?"Gerar outra medida":"Gerar medida"}</button>${sel}<small>${gs.length?"":"Escolha a medida, escreva o motivo e confira o documento antes de imprimir."}</small></div>`;
}
// Situações em que ainda cabe medida (as mesmas que a TV mostra como em aberto): nas outras o botão não aparece.
const ABERTAS=["PRAZO_VENCIDO","NO_PRAZO","AGUARDANDO_RETORNO","COORDENACAO"];
function selosNasLinhas(){
  document.querySelectorAll("#fs-sec .fs-row[data-k]").forEach(r=>{
    const k=r.dataset.k,gs=geradasDoCaso(k),lim=r.querySelector(".fs-c.lim")||r.lastElementChild;
    if(!lim)return;
    if(gs.length&&!r.querySelector(".md-pill")){
      const g=gs[0];
      lim.insertAdjacentHTML("beforeend",`<span class="md-pill ${g.status==="LANCADA"?"ok":"pend"}" title="${esc(g.numero)}"><i></i>${g.status==="LANCADA"?"Medida no SAR2G":"Gerada · lançar no SAR2G"}</span>`);
    }
    // botão direto na linha da situação: o supervisor não precisa abrir o caso antes
    const c=casoDe(k);
    if(podeGerar()&&c&&ABERTAS.indexOf(c.situacao)>=0&&!r.querySelector(".md-rowbtn")){
      lim.insertAdjacentHTML("beforeend",`<button type="button" class="md-b pri sm md-rowbtn" data-k="${esc(k)}" title="Gerar a medida de ${esc(titulo(c.nome))}" aria-label="Gerar medida de ${esc(titulo(c.nome))}" onclick="event.stopPropagation();mdAbrir(this.dataset.k)">${IC.doc}${gs.length?"Gerar outra":"Gerar medida"}</button>`);
    }
  });
}

/* ── aba "Medidas geradas" ── */
const STATUS={PENDENTE:["Falta lançar no SAR2G","pend"],LANCADA:["Lançada no SAR2G","ok"],CANCELADA:["Cancelada","canc"]};
// ── filtro por supervisor: as fotos entram no lugar do seletor "Supervisor: Todos" e mexem no MESMO FS.sup ──
const soSup=n=>FOTOS.has(String(n||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toUpperCase().trim().split(/\s+/)[0]); // o filtro é só dos 6 supervisores de campo
const iniSup=n=>String(n||"").trim().split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase();
function fotoSup(n,z){
  const k=String(n||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toUpperCase().trim().split(/\s+/)[0];
  return FOTOS.has(k)?`<img src="/assets/medida/supervisores/${k.toLowerCase()}.png" alt="" width="${z}" height="${z}" decoding="async">`:`<span class="md-ini">${esc(iniSup(n))}</span>`;
}
const mesmoSup=(a,b)=>norm(a)===norm(b);
const arHtml=(nome,nL,nG,filtrado)=>(nome?`<span class="md-ar-f">${fotoSup(nome,26)}</span><b>Área do ${esc(titulo(nome))}</b>`:`<b>Todas as áreas</b>`)+`<span>· ${nL} ${nL===1?"medida":"medidas"}${filtrado?" · geral: "+nG:""}</span>`+(nome?`<button type="button" class="md-todos" onclick="mdSupI('')">Ver todas as áreas</button>`:"");
function ajustaVazio(){const t=document.querySelector(".md-tela");if(!t)return;const vz=t.querySelector(".md-vz2");if(vz)vz.hidden=!!t.querySelector(".md-sw:not(.fora)");}
const ICN=['<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>','<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>','<path d="M5 12l5 5 9-10"/>','<path d="M6 6l12 12M18 6L6 18"/>'].map(d=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`);
const capCard=(j,atras)=>j===0?(atras?atras+" há 3 dias ou mais":"aguardando o lançamento"):["","falta assinar no celular","pela planilha ou marcadas","geradas por engano"][j];
// o realce desliza por trás da foto escolhida
function posRail(){
  const r=document.querySelector(".md-rail");if(!r)return;
  const b=r.querySelector(".md-pb.on"),h=r.querySelector(".md-hl");
  r.classList.toggle("has",!!b);
  if(b&&h){h.style.transform="translateY("+(b.offsetTop-8)+"px)";h.style.height=(b.offsetHeight+16)+"px";}
}
// Escolher o supervisor atualiza no lugar, sem redesenhar: a foto escolhida ganha destaque e as outras esmaecem (só classes e
// transições), os números dos cartões trocam, as seções dos outros recolhem e a do escolhido entra com um deslize suave.
function aplicaSup(){
  const t=document.querySelector(".md-tela");
  if(!t||!MDS.lista){fsRender();return;}
  const nome=(typeof FS!=="undefined"&&FS.sup)||"",reduz=window.matchMedia("(prefers-reduced-motion:reduce)").matches;
  const e=typeof fsEscopo==="function"?fsEscopo():{vista:"todas"};
  const Lb=MDS.lista.filter(g=>e.vista==="minha"?(g.supervisor||"")===e.meu:true);
  const L=Lb.filter(g=>!nome||mesmoSup(g.supervisor,nome)),filtrado=L.length!==Lb.length;
  const sws=[...t.querySelectorAll(".md-sw")],rc=el=>el.getBoundingClientRect(),fora=w=>!!nome&&!mesmoSup(titulo(nome),w.dataset.s);
  const antes=new Map(sws.filter(w=>!w.classList.contains("fora")).map(w=>[w,rc(w).top]));
  t.querySelectorAll(".md-pb").forEach(b=>{const on=b.dataset.s===nome;b.classList.toggle("on",on);b.setAttribute("aria-pressed",on);});
  posRail();
  const ar=t.querySelector(".md-ar");if(ar)ar.innerHTML=arHtml(nome,L.length,Lb.length,filtrado);
  const FILT=["PENDENTE","SEMASS","LANCADA","CANCELADA"];
  const cn=(gs,f)=>f==="SEMASS"?gs.filter(g=>g.status!=="CANCELADA"&&!g.assinado).length:gs.filter(g=>g.status===f).length;
  const atras=L.filter(g=>g.status==="PENDENTE"&&g.diasPendente>=3).length,mudou=[];
  t.querySelectorAll(".md-sc").forEach((c,j)=>{
    const a=cn(L,FILT[j]),g=cn(Lb,FILT[j]),v=c.querySelector(".md-v"),de=c.querySelector(".md-de");
    if(v.textContent!==String(a)){v.textContent=a;mudou.push(v);}
    de.textContent=" de "+g;de.hidden=!filtrado;
    c.querySelector(".md-cp").textContent=capCard(j,atras);
    c.title=(filtrado?"Esta área, de "+g+" no geral. ":"")+"Clique de novo para ver todas.";
  });
  const entram=[];
  sws.forEach(w=>{const f=fora(w);if(!f&&w.classList.contains("fora"))entram.push(w);w.classList.toggle("fora",f);w.inert=f;});
  ajustaVazio();
  if(reduz)return;
  const suave="cubic-bezier(.22,1,.36,1)",vh=innerHeight,vai=(el,kf,op)=>el.animate(kf,Object.assign({fill:"backwards"},op));
  mudou.forEach((v,i)=>vai(v,[{opacity:.3,transform:"translateY(10px)"},{opacity:1,transform:"none"}],{duration:420,delay:40+i*30,easing:suave}));
  if(ar)vai(ar,[{opacity:.3},{opacity:1}],{duration:380,easing:"ease-out"});
  let k=0;
  sws.forEach(w=>{
    if(w.classList.contains("fora"))return;
    const r=rc(w);if(r.bottom<0||r.top>vh+160)return;
    if(entram.includes(w))vai(w,[{opacity:.35,transform:"translateY(28px)"},{opacity:1,transform:"none"}],{duration:620,delay:40*Math.min(k++,3),easing:suave});
    else{const dy=(antes.get(w)||r.top)-r.top;if(Math.abs(dy)>1)vai(w,[{transform:"translateY("+dy+"px)"},{transform:"none"}],{duration:620,easing:suave});}
  });
}
window.mdSupI=x=>{FS.sup=(x&&x===FS.sup)?"":x;FS.ab={};aplicaSup();};
function dockSup(opts,grande){
  const sel=(typeof FS!=="undefined"&&FS.sup)||"";
  const pend=x=>(MDS.lista||[]).filter(g=>g.status==="PENDENTE"&&mesmoSup(g.supervisor,x)).length;
  if(grande)return `<aside class="md-rail${sel?" has":""}" role="group" aria-label="Supervisor"><div class="md-ri"><i class="md-hl" aria-hidden="true"></i><small>EQUIPE</small>`+opts.map(x=>{
    const on=x===sel,p=MDS.lista?pend(x):-1,pn=String(titulo(x)).split(" ")[0];
    return `<button type="button" class="md-pb${on?" on":""}" data-s="${esc(x)}" onclick="mdSupI(this.dataset.s)" aria-label="${esc(titulo(x))}" aria-pressed="${on}" title="${esc(titulo(x))}${p>0?" · "+p+" a lançar":""}">`+
      `<span class="md-pi">${fotoSup(x,108)}</span>${p>=0?`<b class="md-pn${p?"":" z"}">${p}</b>`:""}<span class="md-pe">${esc(pn)}</span></button>`;}).join("")+`</div></aside>`;
  return `<div class="md-dock${grande?" g":""}" role="group" aria-label="Supervisor"><button type="button" class="md-dk-t${sel?"":" on"}" onclick="mdSup('')" aria-pressed="${!sel}">Todos</button>`+
    opts.map(x=>{const on=x===sel,p=MDS.lista?pend(x):-1;return `<button type="button" class="md-dk${on?" on":""}" data-s="${esc(x)}" onclick="mdSup(this.dataset.s)" title="${esc(titulo(x))}${p>0?" · "+p+" a lançar":""}" aria-label="${esc(titulo(x))}" aria-pressed="${on}">${fotoSup(x,grande?64:50)}${p>=0?`<b class="md-dk-n${p?"":" z"}">${p}</b>`:""}</button>`;}).join("")+`</div>`;
}
window.mdSup=x=>{FS.sup=(x&&x===FS.sup)?"":x;FS.ab={};fsRender();};
function tela(){
  if(MDS.erro)return `<div class="md-vazio"><b>Não foi possível carregar as medidas geradas</b>${esc(MDS.erro)}</div>`;
  if(!MDS.lista){carregar();return `<div class="md-vazio"><b>Carregando…</b></div>`;}
  const e=typeof fsEscopo==="function"?fsEscopo():{vista:"todas"};
  const naArea=g=>typeof fsNaArea!=="function"||fsNaArea(g.supervisor||""); // o mesmo filtro de área/"ver como" da tela
  const Lb=MDS.lista.filter(g=>e.vista==="minha"?(g.supervisor||"")===e.meu:true); // todas as áreas que a pessoa vê (o supervisor escolhido só esconde seções)
  const L=MDS.lista.filter(naArea),q=MDS.busca.trim().toLowerCase();
  const n=s=>L.filter(g=>g.status===s).length,atras=L.filter(g=>g.status==="PENDENTE"&&g.diasPendente>=3).length;
  const semAss=g=>g.status!=="CANCELADA"&&!g.assinado,nSem=L.filter(semAss).length;
  const G=Lb,filtrado=L.length!==G.length;
  const FILT=["PENDENTE","SEMASS","LANCADA","CANCELADA"],ROT=["A lançar","Sem assinatura","Lançadas","Canceladas"];
  const conta=(gs,f)=>f==="SEMASS"?gs.filter(semAss).length:gs.filter(x=>x.status===f).length;
  const nA=FILT.map(f=>conta(L,f)),nG=FILT.map(f=>conta(G,f));
  const nomeSup=(typeof FS!=="undefined"&&FS.sup)||"";
  const sc=j=>{
    const id=FILT[j],on=MDS.filtro===id;
    return `<button type="button" class="md-sc c${j}${on?" on":""}" onclick="mdFiltro('${on?"TODAS":id}')" aria-pressed="${on}" title="${filtrado?"Esta área, de "+nG[j]+" no geral. ":""}Clique de novo para ver todas.">`+
      `<span class="md-w" aria-hidden="true">${ICN[j]}</span><small>${ROT[j]}</small><b><span class="md-v">${nA[j]}</span><span class="md-de"${filtrado?"":" hidden"}> de ${nG[j]}</span></b><span class="md-cp">${capCard(j,atras)}</span></button>`;
  };
  const sups=((MDS.sups&&MDS.sups.length?MDS.sups:[...new Set(G.map(x=>x.supervisor).filter(Boolean))].sort()).filter(soSup));
  const dockBloco=e.vista!=="minha"&&sups.length>1?dockSup(sups,true):"";
  let h=`<div class="md-tela"><div class="md-scs${MDS.filtro&&MDS.filtro!=="TODAS"?" has":""}">${[0,1,2,3].map(sc).join("")}</div>`+
    `<div class="md-f${dockBloco?" cr":""}">${dockBloco}<div class="md-fc">`;
  const vis=Lb.filter(g=>(MDS.filtro==="TODAS"||(MDS.filtro==="SEMASS"?semAss(g):g.status===MDS.filtro))&&(!q||[g.nome,g.re,g.numero,g.motivo,g.posto].some(v=>String(v||"").toLowerCase().indexOf(q)>=0)));
  if(!vis.length)return h+`<div class="md-vazio"><b>${MDS.filtro==="PENDENTE"?"Nada pendente":MDS.filtro==="SEMASS"?"Todas com o documento assinado":"Nenhuma medida"}</b>${MDS.filtro==="PENDENTE"?"Todas as medidas geradas já estão no SAR2G.":MDS.filtro==="SEMASS"?"Todas as medidas têm a foto ou o PDF do documento assinado.":"Nenhuma medida com esse filtro."}</div></div></div></div>`;
  const por=new Map();vis.forEach(g=>{const x=titulo(g.supervisor||"Sem supervisor");(por.get(x)||por.set(x,[]).get(x)).push(g);});
  const pend=gs=>gs.filter(g=>g.status==="PENDENTE").length,recus=g=>g.status!=="CANCELADA"&&g.assinado&&g.assinado.digital&&g.assinado.resultado==="RECUSADA";
  [...por.keys()].sort((x,y)=>pend(por.get(y))-pend(por.get(x))||x.localeCompare(y)).forEach(sup=>{
    const gs=por.get(sup);
    // os totais da faixa contam todas as medidas do supervisor (sem cancelada), com ou sem filtro na tela
    const todas=Lb.filter(g=>titulo(g.supervisor||"Sem supervisor")===sup&&g.status!=="CANCELADA");
    // as linhas de um colaborador ficam juntas: quem tem mais pendência primeiro; dentro dele, a mais recente primeiro
    const cols=new Map();gs.forEach(g=>{const k=String(g.re);(cols.get(k)||cols.set(k,[]).get(k)).push(g);});
    const ordem=[...cols.values()].sort((x,y)=>pend(y)-pend(x)||String(y[0].geradaEm).localeCompare(String(x[0].geradaEm)))
      .flatMap(ms=>ms.sort((x,y)=>String(y.geradaEm).localeCompare(String(x.geradaEm))));
    // a medida mostrada no painel é a que o usuário escolheu naquele supervisor; sem escolha, a primeira
    const sf=MDS.sf[sup]||"",ok=g=>!sf||sinal(g).includes(sf),fqq=norm(MDS.fil[sup]||"").trim(),ok2=g=>ok(g)&&(!fqq||norm(g.nome+" "+g.re).includes(fqq));
    const escolhida=ordem.find(g=>g.chave===MDS.sels[sup]&&ok2(g))||ordem.find(ok2)||ordem[0];
    let ant=null;
    const fq=norm(MDS.fil[sup]||"").trim();
    const itens=ordem.map(g=>{const nova=ant!==null&&ant!==g.re;ant=g.re;return li(g,g===escolhida,nova,!ok2(g));}).join("");
    const nVis=ordem.filter(ok2).length;
    const st=(ic,cls,n,rot,f)=>`<button type="button" class="ml-st${sf===f?" on":""}" data-f="${f}" aria-pressed="${sf===f}" onclick="mdSt(this)" title="Mostrar na lista ao lado: ${rot.toLowerCase()}"><span class="ml-ic ${cls}" aria-hidden="true">${ic}</span><div><b>${n}</b><small>${rot}</small></div></button>`;
    const fora=nomeSup&&!mesmoSup(titulo(nomeSup),sup);
    h+=`<div class="md-sw${fora?" fora":""}" data-s="${esc(sup)}"${fora?" inert":""}><div class="md-si"><section class="ml-sup" data-sup="${esc(sup)}" aria-label="Supervisor ${esc(sup)}"><header class="ml-band"><div class="ml-band-n">${avatarSup(sup)}<div><small>Supervisor</small><h3>${esc(sup)}</h3></div></div>`+
      `<div class="ml-band-s">${st(IC.doc,"",todas.length,"Medidas","")}${st(IC.x,"er",todas.filter(recus).length,"Recusadas","R")}${st(IC.cal,"",pend(todas),"A lançar no SAR2G","P")}</div></header>`+
      `<div class="ml-mdl"><div class="ml-lst"><div class="ml-fil"><input type="search" class="md-in" placeholder="Filtrar por nome ou RE" value="${esc(MDS.fil[sup]||"")}" oninput="mdFiltraLi(this)" aria-label="Filtrar os colaboradores de ${esc(sup)}"><span class="ml-fil-c">${nVis} de ${ordem.length}</span></div><div class="ml-li-l" role="listbox" aria-label="Medidas de ${esc(sup)}">${itens}</div><p class="ml-vz"${nVis?" hidden":""}>Nenhuma medida com esse filtro.</p></div><div class="ml-pnl" aria-live="polite">${painel(escolhida)}</div></div></section></div></div>`;
  });
  h+=`<p class="md-vz2" hidden>Nenhuma medida deste supervisor com o filtro atual.</p>`;
  return h+`</div></div></div>`;
}
// Foto de cada supervisor na faixa azul, pelo primeiro nome que vem da planilha. As fotos que o Raphael mandou,
// recortadas no círculo que já tinham e ampliadas só por reamostragem (sem filtro nem retoque).
const FOTOS=new Set(["PAULO","ADRIANO","JEAN","RONALDO","CARLOS","FRANK"]);
function avatarSup(nome){
  const k=String(nome||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().trim().split(/\s+/)[0];
  return FOTOS.has(k)?`<span class="ml-av ml-foto"><img src="/assets/medida/supervisores/${k.toLowerCase()}.png" alt="Foto de ${esc(nome)}" width="92" height="92" decoding="async"></span>`
    :`<span class="ml-av" aria-hidden="true">${IC.user}</span>`;
}
// situação da medida em uma palavra e uma cor (a mesma na lista e no painel)
function estado(g){
  const a=g.assinado,rec=!!a&&a.digital&&a.resultado==="RECUSADA";
  if(g.status==="CANCELADA")return{c:"",t:"cancelada"};
  if(rec)return{c:"er",t:"recusou assinar"};
  if(!a)return{c:"pend",t:"sem assinatura"};
  if(g.status==="PENDENTE")return{c:"pend",t:"a lançar no SAR2G"};
  return{c:"ok",t:"lançada no SAR2G"};
}
const tipoDe=g=>(TIPOS[g.tipoId]?TIPOS[g.tipoId].rot:g.tipo)+(g.tipoId==="SUSPENSAO"?" · "+g.dias+(g.dias===1?" dia":" dias"):"");
// uma linha da lista: nome em cima; embaixo a situação, o tipo e a data
const norm=v=>String(v==null?"":v).normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase();
const sinal=g=>(g.status!=="CANCELADA"&&g.assinado&&g.assinado.digital&&g.assinado.resultado==="RECUSADA"?"R":"")+(g.status==="PENDENTE"?"P":"");
function li(g,sel,nova,oculto){
  const e=estado(g);
  return `<button type="button" class="ml-li${sel?" sel":""}${nova?" nova":""}" role="option" aria-selected="${sel}" data-c="${g.chave}" data-q="${esc(norm(g.nome+" "+g.re))}" data-s="${sinal(g)}"${oculto?" hidden":""} onclick="mdSel('${g.chave}')">`+
    `<span class="ml-li-n">${esc(titulo(g.nome))}</span><span class="ml-li-m"><i class="ml-dot ${e.c}"></i>${esc(e.t)} · ${esc(tipoDe(g))} · ${esc(dm(g.inicio))}</span></button>`;
}
// O motivo foi escrito pelo supervisor ou é o texto que o sistema monta das faltas marcadas (motivoAuto)?
// Recalcula o automático com o que ficou salvo na medida: igual = ele não escreveu nada; começa igual = acrescentou.
function textoDe(g){
  const auto=motivoAuto({c:{posto:g.posto},faltas:new Set(g.faltas||[]),sits:new Set(g.situacoes||[])}).trim(),m=String(g.motivo||"").trim();
  if(auto&&m===auto)return{tipo:"AUTO",longo:"texto automático do sistema",auto};
  if(auto&&m.startsWith(auto))return{tipo:"MAIS",longo:"texto automático + complemento do supervisor",auto};
  return{tipo:"SUP",longo:"escrito pelo supervisor",auto};
}
// painel da medida selecionada: três marcos (gerada, assinatura, SAR2G), o motivo e as ações.
// Os marcos são independentes: a assinatura do colaborador NÃO trava o lançamento no SAR2G (pode lançar com ou sem assinatura).
const quandoA=t=>{const x=Date.parse(t);if(!x)return"";const z=new Date(x-3*3600000).toISOString();return z.slice(8,10)+"/"+z.slice(5,7)+"/"+z.slice(0,4)+" às "+z.slice(11,16);};
const pop=(m,tit,linhas,nota)=>`<div class="pn-ph ${m.c}"><span>${m.i}</span><div><b>${esc(tit)}</b><small>${esc(m.t)}</small></div></div><dl class="pn-pb">${linhas.filter(l=>l[1]).map(l=>`<div><dt>${l[0]}</dt><dd>${esc(l[1])}</dd></div>`).join("")}</dl>${nota?`<p class="pn-pn">${esc(nota)}</p>`:""}`;
function painel(g){
  const eu=uk(),pode=MDS.coord||g.geradaPor===eu,viva=g.status!=="CANCELADA",n=g.diasPendente;
  const a=g.assinado,dig=a&&a.digital,recusou=dig&&a.resultado==="RECUSADA",txt=textoDe(g),m=String(g.motivo||"").trim();
  const m1={c:"ok",i:IC.ok,t:"Gerada",s:`${quando(g.geradaEm)} · ${nomeDe(g.geradaPor)}`};
  const m2=a?(recusou?{c:"er",i:IC.x,t:"Recusou assinar",s:quando(a.em)}:{c:"ok",i:IC.ok,t:dig?"Assinada no celular":"Assinada em papel",s:quando(a.em)})
    :(viva?{c:"pend",i:IC.ass,t:"Assinatura pendente",s:"falta o celular"}:{c:"",i:IC.ass,t:"Sem assinatura",s:"medida cancelada"});
  const m3=g.status==="CANCELADA"?{c:"canc",i:IC.x,t:"Cancelada",s:`${nomeDe(g.canceladaPor)}${g.motivoCancelamento?": "+g.motivoCancelamento:""}`}
    :g.status==="LANCADA"?{c:"ok",i:IC.ok,t:"Lançada no SAR2G",s:g.lancadaPor==="planilha"?`planilha de ${dm(g.lancadaEm)}`:`marcada por ${nomeDe(g.lancadaPor)}`}
    :{c:"pend",i:IC.send,t:"A lançar no SAR2G",s:n?`há ${n} ${n===1?"dia":"dias"}`:"gerada hoje"};
  const corpo=txt.tipo==="MAIS"?`<span class="pn-aut">${esc(txt.auto)}</span> <mark>${esc(m.slice(txt.auto.length).trim())}</mark>`:esc(m);
  const fl=(g.faltas||[]).slice().sort().map(dma),sits=(g.situacoes||[]).filter(x=>SITUACOES[x]).map(x=>SITUACOES[x]);
  const extra=[fl.length?(fl.length===1?"Falta de ":"Faltas de ")+fl.join(", "):"",sits.join(", ")].filter(Boolean).join(" · ");
  const chip=(ic,v)=>v?`<span class="pn-cp">${ic}${esc(v)}</span>`:"";
  const bt=(cls,fn,ic,rot)=>`<button type="button" class="md-b ${cls}" data-c="${g.chave}" onclick="${fn}(this.dataset.c)">${ic}${rot}</button>`;
  const ac=[];
  if(!a&&viva)ac.push(bt("","mdAssinarSeguro",IC.ass,"Assinar no celular"));
  if(a)ac.push(bt("","mdVerAssinado",IC.olho,dig?"Via do documento":"Ver assinado"));
  if(pode&&g.status==="PENDENTE")ac.push(bt("pri","mdLancadaSim",IC.ok,"Já lancei no SAR2G"));
  if(pode&&g.status==="LANCADA"&&g.manual)ac.push(bt("","mdLancadaNao","","Desfazer lançamento"));
  const ln=[`<button type="button" class="pn-ib" title="Imprimir" aria-label="Imprimir" data-c="${g.chave}" onclick="mdReimprimir(this.dataset.c)">${IC.imp}</button>`];
  if(viva&&!dig){const tt=a?"Trocar o arquivo assinado":"Anexar o documento assinado";ln.push(`<label class="pn-ib" title="${tt}" aria-label="${tt}">${IC.clip}<input type="file" accept="image/*,application/pdf" data-c="${g.chave}" onchange="mdAnexar(this)" hidden></label>`);}
  if(pode&&viva)ln.push(`<button type="button" class="pn-ib er" title="Cancelar a medida" aria-label="Cancelar a medida" data-c="${g.chave}" onclick="mdCancelar(this.dataset.c)">${IC.trash}</button>`);
  const p1=pop(m1,"Medida gerada",[["Gerada por",nomeDe(g.geradaPor)],["Quando",quandoA(g.geradaEm)],["Documento",g.numero],["Tipo",tipoDe(g)],["A partir de",dma(g.inicio)]],"Criada no painel pelo supervisor.");
  const p2=a?(recusou?pop(m2,"Assinatura do colaborador",[["Registrado por",nomeDe(a.por)],["Quando",quandoA(a.em)],["Resultado","O colaborador recusou assinar"]],"A recusa fica registrada no documento.")
    :dig?pop(m2,"Assinatura do colaborador",[["Coletada por",nomeDe(a.por)],["Quando",quandoA(a.em)],["Como","Desenhada no celular, supervisor e colaborador"],["Selo SHA-256",a.sha256?a.sha256.slice(0,16)+"…":""]],"O documento assinado fica guardado e abre em Via do documento.")
    :pop(m2,"Assinatura do colaborador",[["Anexado por",nomeDe(a.por)],["Quando",quandoA(a.em)],["Como","Foto ou PDF do documento assinado em papel"]],""))
    :pop(m2,"Assinatura do colaborador",[["Situação",viva?"Ainda sem assinatura":"Medida cancelada, sem assinatura"],["Como resolver",viva?"Assinar no celular ou anexar a foto do documento assinado":""]],viva?"Não impede o lançamento no SAR2G.":"");
  const sg=g.sar2g?[g.sar2g.tipo,g.sar2g.grau&&g.sar2g.grau!==g.sar2g.tipo?g.sar2g.grau:"",g.sar2g.dias?g.sar2g.dias+(g.sar2g.dias===1?" dia":" dias"):""].filter(Boolean).join(" · "):"";
  const p3=g.status==="CANCELADA"?pop(m3,"Situação no SAR2G",[["Cancelada por",nomeDe(g.canceladaPor)],["Quando",g.canceladaEm?quandoA(g.canceladaEm):""],["Motivo",g.motivoCancelamento]],"Medida cancelada não vai para o SAR2G.")
    :g.status==="LANCADA"?pop(m3,"Situação no SAR2G",g.lancadaPor==="planilha"?[["Como","A planilha diária trouxe a medida"],["Na planilha em",dma(g.lancadaEm)],["Registro",sg]]:[["Marcada por",nomeDe(g.lancadaPor)],["Quando",quandoA(g.lancadaEm)]],"")
    :pop(m3,"Situação no SAR2G",[["Situação","Ainda não aparece no SAR2G"],["Parada",n?`há ${n} ${n===1?"dia":"dias"}`:"gerada hoje"],["Como resolver","Lance no SAR2G e clique em Já lancei, ou espere a planilha diária trazer a medida"]],"Pode lançar com ou sem a assinatura do colaborador.");
  const mk=(x,pp)=>`<div class="pn-mk ${x.c}" tabindex="0" aria-label="${esc(x.t)}: ${esc(x.s)}"><span class="pn-nd ${x.c}">${x.i}</span><b>${esc(x.t)}</b><span class="pn-ms">${esc(x.s)}</span><div class="pn-pp" role="tooltip">${pp}</div></div>`;
  return `<button type="button" class="pn-back" onclick="mdLista(this)">Voltar à lista</button>`+
    `<header class="pn-h"><h4>${esc(tipoDe(g))}</h4><span class="pn-dt">${IC.cal}${esc(dma(g.inicio))}</span></header>`+
    `<p class="pn-nm"><b>${esc(titulo(g.nome))}</b> · RE ${esc(g.re)}</p>`+
    `<div class="pn-tm"><span class="pn-lh l1 ok"></span><span class="pn-lh l2 ${m2.c==="ok"||m2.c==="er"?m2.c:""}"></span>${mk(m1,p1)}${mk(m2,p2)}${mk(m3,p3)}</div>`+
    `<div class="pn-mot"><span class="pn-k">${IC.quote}Motivo · ${txt.longo}</span><p>${corpo}</p>${extra?`<p class="pn-ex">${esc(extra)}</p>`:""}</div>`+
    `<div class="pn-ch">${chip(IC.build,g.empresa)}${chip(IC.user,g.cargo&&titulo(g.cargo))}${chip(IC.pin,g.posto)}</div>`+
    `<div class="pn-ac"><span class="pn-pr">${ac.join("")}</span><span class="pn-ln">${ln.join("")}</span></div>`;
}
window.mdLancadaSim=ch=>window.mdLancada(ch,true);
window.mdLancadaNao=ch=>window.mdLancada(ch,false);
// escolher uma medida troca só o painel do supervisor (sem redesenhar a tela); em tela estreita o painel fica embaixo da lista, então a página rola até ele
window.mdSel=(ch,quieto)=>{
  const g=(MDS.lista||[]).find(x=>x.chave===ch),bt=document.querySelector('.ml-li[data-c="'+ch+'"]'),sec=bt&&bt.closest(".ml-sup");
  if(!g||!sec)return;
  MDS.sels[sec.dataset.sup]=ch;
  sec.querySelectorAll(".ml-li").forEach(b=>{const on=b===bt;b.classList.toggle("sel",on);b.setAttribute("aria-selected",on);});
  const pn=sec.querySelector(".ml-pnl");pn.innerHTML=painel(g);
  if(!quieto&&getComputedStyle(sec.querySelector(".ml-mdl")).gridTemplateColumns.split(" ").length===1)pn.scrollIntoView({block:"start",behavior:"smooth"});
};
// filtro da lista por nome ou RE: esconde as linhas na hora (sem redesenhar); se a medida do painel sumiu, o painel passa para a primeira que sobrou
function aplicaLista(sec){
  const q=norm(sec.querySelector(".ml-fil input").value).trim(),f=MDS.sf[sec.dataset.sup]||"",itens=[...sec.querySelectorAll(".ml-li")];
  itens.forEach(b=>{b.hidden=(!!q&&!b.dataset.q.includes(q))||(!!f&&!b.dataset.s.includes(f));});
  const vis=itens.filter(b=>!b.hidden);
  sec.querySelector(".ml-fil-c").textContent=vis.length+" de "+itens.length;
  sec.querySelector(".ml-vz").hidden=vis.length>0;
  const sel=sec.querySelector(".ml-li.sel");
  if(vis.length&&(!sel||sel.hidden))window.mdSel(vis[0].dataset.c,true);
}
window.mdFiltraLi=inp=>{const sec=inp.closest(".ml-sup");MDS.fil[sec.dataset.sup]=inp.value;aplicaLista(sec);};
// Os três números da faixa do supervisor são botões que filtram a lista ao lado (todas, recusadas, a lançar no SAR2G)
window.mdSt=b=>{
  const sec=b.closest(".ml-sup"),f=b.dataset.f;
  MDS.sf[sec.dataset.sup]=(MDS.sf[sec.dataset.sup]===f)?"":f;
  const atual=MDS.sf[sec.dataset.sup]||"";
  sec.querySelectorAll(".ml-st").forEach(x=>{const on=x.dataset.f===atual;x.classList.toggle("on",on);x.setAttribute("aria-pressed",on);});
  aplicaLista(sec);
};
window.mdLista=b=>{const l=b.closest(".ml-sup").querySelector(".ml-lst");l.scrollIntoView({block:"start",behavior:"smooth"});};
window.mdFiltro=f=>{MDS.filtro=f;redesenhar();};
window.mdBusca=v=>{MDS.busca=v;clearTimeout(MDS.tb);MDS.tb=setTimeout(()=>{redesenhar();const i=document.getElementById("md-busca");if(i){i.focus();i.setSelectionRange(v.length,v.length);}},180);};
window.mdReimprimir=ch=>{const g=(MDS.lista||[]).find(x=>x.chave===ch);if(g){injetaCss();imprimir(docDaGerada(g));}};
window.mdLancada=async(ch,v)=>{
  try{await api("medida_lancada","POST",{chave:ch,lancado:v});await carregar(true);if(typeof hqToast==="function")hqToast(v?"✅ Marcada como lançada no SAR2G":"Voltou para pendente");}
  catch(e){alert(e.message);}
};
window.mdCancelar=async ch=>{
  const g=(MDS.lista||[]).find(x=>x.chave===ch);if(!g)return;
  const m=prompt(`Cancelar a medida ${g.numero} (${titulo(g.nome)})?\nEla sai da lista de pendentes, mas o registro fica.\n\nEscreva o motivo do cancelamento:`);
  if(m==null)return;
  try{await api("medida_cancelar","POST",{chave:ch,motivo:m});await carregar(true);}
  catch(e){alert(e.message);}
};
window.mdAbrir=abrir;

/* ── documento assinado: foto (reduzida aqui, como a assinatura do e-mail) ou PDF ── */
const ANEXO_MAX=2400*1024; // o servidor aceita até 2,5 MB
const bytesDe=u=>{const b=u.slice(u.indexOf(",")+1);return Math.floor(b.length*3/4)-(b.endsWith("==")?2:b.endsWith("=")?1:0);};
const lerArquivo=f=>new Promise((ok,err)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>err(new Error("Não deu para ler o arquivo."));r.readAsDataURL(f);});
function reduzirFoto(dataUrl){
  return new Promise((ok,err)=>{
    const img=new Image();
    img.onload=()=>{
      // 1800 px no lado maior lê bem a assinatura e o texto; JPEG baixando a qualidade até caber
      for(const lado of [1800,1500,1200]){
        const s=Math.min(1,lado/Math.max(img.naturalWidth,img.naturalHeight)),w=Math.round(img.naturalWidth*s),h=Math.round(img.naturalHeight*s);
        const c=document.createElement("canvas");c.width=w;c.height=h;
        const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,w,h);g.imageSmoothingQuality="high";g.drawImage(img,0,0,w,h);
        for(const q of [.85,.75,.65]){const u=c.toDataURL("image/jpeg",q);if(bytesDe(u)<=ANEXO_MAX)return ok(u);}
      }
      err(new Error("Não consegui reduzir a foto. Tire de novo, mais perto do documento."));
    };
    img.onerror=()=>err(new Error("Não deu para abrir essa imagem. Envie uma foto JPG ou PNG, ou um PDF."));
    img.src=dataUrl;
  });
}
window.mdAnexar=async function(inp){
  const f=inp.files&&inp.files[0],ch=inp.dataset.c;inp.value="";
  if(!f)return;
  const g=(MDS.lista||[]).find(x=>x.chave===ch);
  try{
    let u=await lerArquivo(f);
    if(f.type==="application/pdf"){if(bytesDe(u)>ANEXO_MAX)throw new Error("O PDF passa de 2,4 MB. Salve com qualidade menor ou envie uma foto.");}
    else if(/^image\//.test(f.type))u=await reduzirFoto(u);
    else throw new Error("Envie uma foto ou um PDF do documento assinado.");
    if(typeof hqToast==="function")hqToast("Enviando o documento assinado…");
    await api("medida_assinado","POST",{chave:ch,arquivo:u,nome:f.name});
    await carregar(true);
    if(typeof hqToast==="function")hqToast("📎 Documento assinado anexado"+(g?" à "+g.numero:""));
  }catch(e){alert(e.message);}
};
// PDF assinado no celular desenhado como imagem na própria tela: a CSP (vercel.json) não deixa abrir PDF em quadro.
// O pdf.js vem da CDN já liberada na CSP; o "worker" roda na página (Worker de outro endereço a CSP também barra).
const PDFJS="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/";
async function pdfEmPaginas(bytes){
  if(!window.pdfjsWorker)await buscaArq("js",PDFJS+"pdf.worker.min.js");
  if(!window.pdfjsLib)await buscaArq("js",PDFJS+"pdf.min.js");
  if(!window.pdfjsLib||!window.pdfjsWorker)throw new Error("pdf.js não carregou");
  window.pdfjsLib.GlobalWorkerOptions.workerSrc=PDFJS+"pdf.worker.min.js";
  const pdf=await window.pdfjsLib.getDocument({data:bytes,isEvalSupported:false}).promise,out=[];
  for(let i=1;i<=pdf.numPages;i++){
    const pg=await pdf.getPage(i),v=pg.getViewport({scale:2}),c=document.createElement("canvas");
    c.width=v.width;c.height=v.height;c.setAttribute("role","img");c.setAttribute("aria-label","Documento assinado, página "+i+" de "+pdf.numPages);
    await pg.render({canvasContext:c.getContext("2d"),viewport:v}).promise;
    out.push(c);
  }
  return out;
}
window.mdVerAssinado=async function(ch){
  const g=(MDS.lista||[]).find(x=>x.chave===ch);
  const dig=!!(g&&g.assinado&&g.assinado.digital);
  const ov=document.createElement("div");ov.className="md-ov";ov.id="md-anexo";
  const fechar=()=>{document.body.classList.remove("md-pa");const u=ov.dataset.url;if(u)URL.revokeObjectURL(u);ov.remove();document.removeEventListener("keydown",esc1);};
  const esc1=e=>{if(e.key==="Escape")fechar();};
  ov.innerHTML=`<div class="md-win" style="width:min(980px,100%)" role="dialog" aria-modal="true" aria-label="Documento assinado"><div class="md-hd"><div class="t"><b>${dig?"Via do documento":"Documento assinado"} · ${esc(g?g.numero:"")}</b><span>${g?esc(titulo(g.nome))+" · "+(dig?(g.assinado.resultado==="RECUSADA"?"recusa registrada por ":"assinado no celular com ")+esc(nomeDe(g.assinado.por)):"anexado por "+esc(nomeDe(g.assinado&&g.assinado.por)))+" em "+esc(quando(g.assinado&&g.assinado.em)):""}</span></div><button type="button" class="md-x" aria-label="Fechar">✕</button></div><div class="md-anexo-c"><p class="md-dica">Carregando…</p></div></div>`;
  ov.addEventListener("click",e=>{if(e.target===ov||e.target.closest(".md-x"))fechar();});
  document.addEventListener("keydown",esc1);
  document.body.appendChild(ov);
  const c=ov.querySelector(".md-anexo-c");
  try{
    const j=await api("medida_assinado&chave="+encodeURIComponent(ch));
    const bin=atob(j.base64),arr=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
    const url=URL.createObjectURL(new Blob([arr],{type:j.tipo}));ov.dataset.url=url;
    const nome=(j.numero||"medida")+"-assinada."+(j.tipo==="application/pdf"?"pdf":j.tipo==="image/png"?"png":"jpg");
    const pdf=j.tipo==="application/pdf",viaBtn=dig&&g.status!=="CANCELADA"?`<button type="button" class="md-b pri" data-md-via>${IC.qr}Enviar ao colaborador (QR, SMS ou e-mail)</button>`:"";
    c.innerHTML=(pdf?`<p class="md-dica" style="color:#fff">Abrindo o documento…</p>`:`<img src="${url}" alt="Documento assinado">`)+
      `<div class="md-anexo-r">${viaBtn}${pdf?`<a class="md-b" href="${url}" target="_blank" rel="noopener">Abrir o PDF</a>`:""}<button type="button" class="md-b" data-md-imp>${IC.imp}Imprimir</button><a class="md-b" href="${url}" download="${esc(nome)}">Baixar</a></div>`;
    const ib=c.querySelector("[data-md-imp]");if(ib)ib.onclick=()=>{document.body.classList.add("md-pa");const f=()=>{document.body.classList.remove("md-pa");window.removeEventListener("afterprint",f);};window.addEventListener("afterprint",f);window.print();};
    const vb=c.querySelector("[data-md-via]");if(vb)vb.onclick=()=>{fechar();window.mdViaSegura(ch);};
    if(pdf){
      const aviso=c.firstElementChild;
      try{const pags=await pdfEmPaginas(arr);if(!ov.isConnected)return;aviso.replaceWith(...pags);c.scrollTop=0;}
      catch(e){aviso.outerHTML=`<div class="md-alerta" style="margin:20px">Não consegui mostrar o PDF aqui${j.nome?" ("+esc(j.nome)+")":""}. Abra numa aba nova ou baixe.</div>`;}
    }
  }catch(e){c.innerHTML=`<div class="md-alerta er">${esc(e.message)}</div>`;}
};

/* ── encaixe na tela dos supervisores (sem mexer no index.html, que está no limite) ── */
function redesenhar(){if(typeof fsRender==="function")fsRender();}
function encaixar(){
  if(typeof window.fsRender!=="function"||window.__mdEncaixado)return;
  window.__mdEncaixado=true;
  const r0=window.fsRender,d0=window.fsDetalhe,l0=window.fsLoad;
  window.fsRender=function(){
    r0.apply(this,arguments);
    const box=document.getElementById("fs-sec"),tabs=box&&box.querySelector(".fm-tabs");
    // o seletor "Supervisor: Todos" dá lugar às fotos (valem para todas as abas, pois mexem no mesmo FS.sup)
    const sb=box&&box.querySelector(".fm-selb");
    if(sb){const ops=[...sb.querySelectorAll("option")].map(o=>o.value).filter(Boolean).filter(soSup);MDS.sups=ops;if(typeof FS!=="undefined"&&FS.aba==="MEDIDA"&&podeGerar())sb.remove();else sb.outerHTML=dockSup(ops);}
    if(!tabs||!podeGerar())return;
    const p=(MDS.lista||[]).filter(g=>g.status==="PENDENTE").length;
    const on=typeof FS!=="undefined"&&FS.aba==="MEDIDA";
    tabs.insertAdjacentHTML("beforeend",`<button type="button" role="tab" aria-selected="${on}" class="fm-tab${on?" on":""}" onclick="FS.aba='MEDIDA';fsRender();mdCarregar()">Medidas geradas<span class="n">${MDS.lista?p:"…"}</span></button>`);
    if(on){let x=tabs.nextSibling;while(x){const y=x.nextSibling;x.remove();x=y;}tabs.insertAdjacentHTML("afterend",tela());ajustaVazio();posRail();}
    else selosNasLinhas();
  };
  if(typeof d0==="function")window.fsDetalhe=function(c){return d0.apply(this,arguments)+acaoCaso(c);};
  if(typeof l0==="function")window.fsLoad=function(){const r=l0.apply(this,arguments);carregar();return r;};
  if(typeof window.sbPerfilRender==="function"){const s0=window.sbPerfilRender;window.sbPerfilRender=function(){s0.apply(this,arguments);lembrete();};}
  if(typeof window._abrirSessao==="function"){const a0=window._abrirSessao;window._abrirSessao=function(){const r=a0.apply(this,arguments);MDS.lista=null;MDS.avisado=false;setTimeout(()=>{carregar(true);irDoLink();},300);return r;};}
}
window.mdCarregar=()=>carregar(true);

/* ── lembrete no perfil: enquanto houver medida gerada sem lançar no SAR2G ── */
function lembrete(){
  const box=document.getElementById("sbPerfil");
  const velho=document.getElementById("md-lembra");if(velho)velho.remove();
  if(!box||!logado()||!MDS.lista)return;
  const eu=uk(),pend=MDS.lista.filter(g=>g.status==="PENDENTE");
  const minhas=pend.filter(g=>g.geradaPor===eu).length,n=MDS.coord?pend.length:minhas;
  if(!n)return;
  const txt=MDS.coord&&n!==minhas?`${n===1?"medida gerada":"medidas geradas"} aguardando o SAR2G`:`${n===1?"medida":"medidas"} para lançar no SAR2G`;
  // na barra lateral o aviso fica no topo do painel, logo acima da busca (o cartão do usuário agora está no rodapé)
  const busca=document.querySelector("#sidebar .nav-busca"),aviso=`<button type="button" id="md-lembra" class="md-lembra" onclick="mdIrPendentes()" title="Medidas geradas no painel que ainda não aparecem no SAR2G"><b>${n}</b><span>${txt}</span></button>`;
  if(busca)busca.insertAdjacentHTML("beforebegin",aviso);else box.insertAdjacentHTML("afterend",aviso);
  if(!MDS.avisado&&minhas&&typeof hqToast==="function"){MDS.avisado=true;hqToast(`⚠️ Você tem ${minhas} ${minhas===1?"medida":"medidas"} para lançar no SAR2G`);}
}
window.mdIrPendentes=function(){
  if(typeof FS!=="undefined"){FS.aba="MEDIDA";}MDS.filtro="PENDENTE";
  if(typeof navTo==="function")navTo("faltassup",document.querySelector('.ni[data-pg="faltassup"]'));
};

/* ── link do e-mail: /?pg=faltassup&aba=COMUNICADO abre o comunicado da semana (cada colaborador com "Gerar medida");
   sem aba abre as faltas em aberto; aba=MEDIDA, as medidas geradas. Vale depois do login, que a sessão salva dispensa no celular ── */
(function(){
  try{
    const q=new URLSearchParams(location.search),pg=q.get("pg");
    if(pg==="faltassup"){sessionStorage.setItem("mdIr",JSON.stringify({pg,aba:["MEDIDA","COMUNICADO"].indexOf(q.get("aba"))>=0?q.get("aba"):"ABERTAS"}));history.replaceState(null,"",location.pathname);}
  }catch(e){}
})();
function irDoLink(){
  let ir=null;try{ir=JSON.parse(sessionStorage.getItem("mdIr")||"null");}catch(e){}
  if(!ir||!logado())return;
  sessionStorage.removeItem("mdIr");
  if(typeof fsPermitido==="function"&&!fsPermitido())return;
  if(typeof FS!=="undefined")FS.aba=ir.aba;
  if(typeof navTo==="function")navTo("faltassup",document.querySelector('.ni[data-pg="faltassup"]'));
}

encaixar();
setTimeout(()=>{encaixar();if(logado()){carregar();irDoLink();}},0);
})();
