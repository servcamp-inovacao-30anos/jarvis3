/* Turnover e desligamentos a partir do relatório de demissão do SAR2G (27/11/2026).
   Fica fora do index.html, que está no limite de tamanho (test/auth_exigencia).

   O relatório é a fonte de TODOS os números de desligamento do painel: card Turnover e card Desligamentos
   da Visão Geral, guia RH › Desligamentos e Painel RH — Diretoria. Os lançamentos à mão de
   RH › Desligamentos (tabela rh_desligamentos) continuam guardados e a tela continua lançando, mas não
   entram mais nas contas: em 27/11/2026 eles deixaram de bater com o SAR2G.

   De onde vem cada número:
   • desligamentos: o relatório de demissão do SAR2G, importado em RH › Desligamentos (tabela
     rh_demissoes, /api/rh?modulo=demissoes). Vale a data da coluna DTDEMISSAO;
   • admissões: quem está na planilha diária (Funcionários Ativos, DTADMISSAO) mais quem já saiu (o
     relatório traz a admissão de cada demitido). Funcionário PJ fica de fora: não é contratação;
   • quadro médio: a média do quadro de cada dia do período. O quadro do dia vem da série gravada a cada
     planilha (hist_efetivo, desde 04/08/2026). Antes dela, é refeito para trás a partir do primeiro dia
     gravado, com as admissões e as demissões do meio, e a tela avisa que é estimado.
   Conta padrão (a do número grande): ((admissões + desligamentos) ÷ 2) ÷ quadro médio × 100.
   Só de saídas (no detalhe): desligamentos ÷ quadro médio × 100.

   O SAR2G só recebe a demissão na rescisão, dias depois do desligamento: o mês que ainda não tem
   nenhuma demissão no relatório não chegou. O card mostra o último mês que o relatório cobre e diz até
   que dia ele vai, em vez de um turnover quase zero que engana. */
(function(raiz){
"use strict";

/* ── regras puras (test/turnover.test.js) ──────────────────────────────────── */
const DIA=86400000;
const semAcento=s=>String(s==null?"":s).normalize("NFD").replace(/[̀-ͯ]/g,"");
const norm=s=>semAcento(s).toUpperCase().replace(/\s+/g," ").trim();
const ehIso=s=>/^\d{4}-\d{2}-\d{2}$/.test(String(s||""));
const somaDias=(iso,n)=>new Date(Date.parse(iso+"T12:00:00Z")+n*DIA).toISOString().slice(0,10);
const ultimoDia=mes=>new Date(Date.UTC(+mes.slice(0,4),+mes.slice(5,7),0)).toISOString().slice(0,10);
const mesAnterior=mes=>somaDias(mes+"-01",-1).slice(0,7);
const mesSeguinte=mes=>somaDias(ultimoDia(mes),1).slice(0,7);
const diasEntre=(a,b)=>Math.round((Date.parse(b+"T12:00:00Z")-Date.parse(a+"T12:00:00Z"))/DIA);

function dataValida(a,m,d){
  const s=a+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0");
  const t=new Date(s+"T12:00:00Z");
  return !isNaN(t)&&t.toISOString().slice(0,10)===s?s:null;
}
/* Data do Excel → "AAAA-MM-DD". O relatório traz número serial (46281 = 15/09/2026), lido sem
   cellDates: o serial não tem fuso, então não corre o risco de virar o dia anterior. Texto ISO e
   dd/mm/aaaa também valem. Date (de quem leu com cellDates) usa o dia local, que é o que o Excel mostra. */
function isoData(v){
  if(v==null||v==="")return null;
  if(typeof v==="number"){
    if(!isFinite(v)||v<20000||v>80000)return null; // fora de 1954..2119 não é data
    return new Date(Date.UTC(1899,11,30)+Math.floor(v)*DIA).toISOString().slice(0,10);
  }
  if(v instanceof Date)return isNaN(v)?null:dataValida(v.getFullYear(),v.getMonth()+1,v.getDate());
  const s=String(v).trim();
  let m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(m)return dataValida(m[1],m[2],m[3]);
  m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if(m)return dataValida(m[3],m[2],m[1]);
  return null;
}

/* O relatório do SAR2G é lido pelo servidor (api/_demissoes_regras.js): a tela só manda as linhas da
   planilha e recebe as demissões prontas de /api/rh?modulo=demissoes&t=lista. */
const inteiro=v=>{const s=String(v==null?"":v).trim();return /^\d{1,9}(\.0+)?$/.test(s)?parseInt(s,10):null;};

/* Quem tomou a iniciativa, pela causa da rescisão (o código que vai no termo de rescisão). O motivo
   interno às vezes discorda (8 "DEMISSÃO SEM JUSTA CAUSA" com causa "INIC.EMPREGADO"): a causa vale.
   Sem causa, decide o motivo. */
const GRUPOS=[["pediu","Pediu para sair"],["empresa","Empresa desligou"],["abandono","Abandono"],["acordo","Acordo"],["fim","Fim do contrato"],["outro","Outro"]];
const ROTULO_GRUPO={};GRUPOS.forEach(g=>{ROTULO_GRUPO[g[0]]=g[1];});
function grupoDe(d){
  const c=norm(d&&d.causa),m=norm(d&&d.motivo);
  if(/ABANDONO/.test(c+" "+m))return"abandono";
  if(c){
    if(/ACORDO/.test(c))return"acordo";
    if(/EMPREGADO/.test(c))return"pediu";            // INIC.EMPREGADO S/ JUSTA CAUSA, FIM ANTECIPADO C.T.- EMPREGADO
    if(/EMPRESA/.test(c))return"empresa";            // INIC.EMPRESA S/ e C/ JUSTA CAUSA, FIM ANTECIPADO C.T.- EMPRESA
    if(/FIM DO CONTRATO|TERMINO/.test(c))return"fim"; // FIM DO CONTRATO DE TRABALHO (experiência que venceu)
  }
  if(/PEDIDO/.test(m))return"pediu";
  if(/ACORDO/.test(m))return"acordo";
  if(/JUSTA CAUSA/.test(m))return"empresa";
  if(/TERMINO DE CONTRATO|FIM DO CONTRATO/.test(m))return"fim";
  return"outro";
}
/* Saiu no contrato de experiência: a coluna EXPERIENCIA do SAR2G; sem ela, até 90 dias de casa. */
const naExperiencia=d=>d.experiencia===true||(d.experiencia==null&&ehIso(d.dt_admissao)&&ehIso(d.dt_demissao)&&diasEntre(d.dt_admissao,d.dt_demissao)<=90);

/* Supervisor que saiu: a área dele passou inteira para quem assumiu. Mesma regra de
   api/_faltas_regras.js (SUPERVISOR_ASSUMIU); um teste confere que as duas listas são iguais. */
const SUPERVISOR_ASSUMIU={EDNEY:"JEAN KLEBER",RAFAEL:"CARLOS NOGUEIRA"};
function supervisorAtual(nome){
  const primeiro=norm(nome).split(" ")[0];
  return SUPERVISOR_ASSUMIU[primeiro]||(nome==null?"":String(nome).trim());
}
const ehPJ=a=>/(^|\s)PJ(\s|$)/.test(norm(a&&a.EMPRESA));

/* Tudo o que as contas precisam, já limpo: datas ISO, PJ fora, um contrato por chave. */
function contexto(o){
  o=o||{};
  const hoje=ehIso(o.hoje)?o.hoje:new Date(Date.now()-3*3600000).toISOString().slice(0,10);
  const demissoes=(o.demissoes||[]).filter(d=>d&&ehIso(d.dt_demissao)&&ehIso(d.dt_admissao)).map(d=>Object.assign({},d,{re:Number(d.re)||d.re}));
  // admissões: um contrato por RE + data de admissão (o mesmo contrato não conta duas vezes se, por
  // atraso de uma das bases, a pessoa aparecer nos ativos e no relatório)
  const contratos=new Map();
  (o.ativos||[]).forEach(a=>{
    if(!a||ehPJ(a))return;
    const adm=isoData(a.ADMISSAO);if(!adm)return;
    const re=inteiro(a.RE);
    contratos.set((re||norm(a.NOME))+"|"+adm,{adm,dem:null,area:a.AREA==null?"":String(a.AREA)});
  });
  demissoes.forEach(d=>contratos.set(d.re+"|"+d.dt_admissao,{adm:d.dt_admissao,dem:d.dt_demissao,area:d.supervisor||""}));
  // série diária do quadro: descarta dia com planilha quebrada (menos de 60% da mediana)
  const h=(o.hist||[]).filter(x=>x&&ehIso(String(x.dia).slice(0,10))&&Number(x.ativos)>0).map(x=>({dia:String(x.dia).slice(0,10),n:Number(x.ativos)}));
  const ord=h.map(x=>x.n).sort((a,b)=>a-b),med=ord.length?ord[Math.floor(ord.length/2)]:0;
  const hist=new Map();h.filter(x=>x.n>=med*0.6).sort((a,b)=>a.dia.localeCompare(b.dia)).forEach(x=>hist.set(x.dia,x.n));
  const datas=demissoes.map(d=>d.dt_demissao).sort();
  return{
    hoje,demissoes,contratos:[...contratos.values()],hist,histDias:[...hist.keys()],
    cobertura:datas.length?datas[datas.length-1]:null,           // última demissão que o SAR2G já tem
    mesesComDemissao:new Set(datas.map(d=>d.slice(0,7))),         // mês do meio sem nenhuma = período que não foi importado
    inicio:datas.length?datas[0].slice(0,7)+"-01":null            // o relatório começa no mês da primeira demissão
  };
}

/* Quadro de cada dia entre de e ate. Dia com planilha: o número gravado. Dia sem planilha depois do
   começo da série (fim de semana, feriado): o último gravado. Antes da série: o primeiro dia gravado
   menos quem entrou no meio, mais quem saiu no meio. Sem série nenhuma: contratos que estavam
   valendo no dia. Quem é demitido trabalha no dia da demissão e sai do quadro no dia seguinte. */
function quadroDiario(ctx,de,ate){
  const out={},fontes=new Set();
  const dias=[];for(let d=de;d<=ate;d=somaDias(d,1))dias.push(d);
  const H=ctx.hist,HD=ctx.histDias,d0=HD.length?HD[0]:null;
  let ultimo=null,iH=0;
  dias.forEach(d=>{
    while(iH<HD.length&&HD[iH]<=d){ultimo=HD[iH];iH++;}
    if(H.has(d)){out[d]=H.get(d);fontes.add("diario");return;}
    if(ultimo){out[d]=H.get(ultimo);fontes.add("diario");return;}
    if(d0){
      let entra=0,sai=0;
      ctx.contratos.forEach(c=>{
        if(c.adm>d&&c.adm<=d0)entra++;
        if(c.dem&&c.dem>=d&&c.dem<d0)sai++;
      });
      out[d]=H.get(d0)-entra+sai;fontes.add("estimado");return;
    }
    let n=0;ctx.contratos.forEach(c=>{if(c.adm<=d&&(!c.dem||c.dem>=d))n++;});
    out[d]=n;fontes.add("estimado");
  });
  return{valores:out,fonte:fontes.size>1?"misto":(fontes.values().next().value||"estimado")};
}

/* Turnover de um período qualquer (de/ate em AAAA-MM-DD, inclusive). O quadro médio só vai até hoje.
   filtro(d) recorta as demissões (por área, por exemplo); com filtro, o quadro também é refeito só
   com os contratos da área (o histórico do quadro não é separado por área). */
function periodo(ctx,de,ate,filtro){
  const fimQuadro=ate>ctx.hoje?ctx.hoje:ate;
  let c=ctx;
  if(filtro){
    c=Object.assign({},ctx,{hist:new Map(),histDias:[],contratos:ctx.contratos.filter(x=>filtro.contrato(x)),demissoes:ctx.demissoes.filter(filtro.demissao)});
  }
  const lista=c.demissoes.filter(d=>d.dt_demissao>=de&&d.dt_demissao<=ate);
  const admissoes=c.contratos.filter(x=>x.adm>=de&&x.adm<=ate).length;
  let quadroMedio=null,fonteQuadro=null;
  if(de<=fimQuadro){
    const q=quadroDiario(c,de,fimQuadro),vals=Object.values(q.valores);
    quadroMedio=vals.reduce((s,v)=>s+v,0)/vals.length;fonteQuadro=q.fonte;
  }
  const grupos={};GRUPOS.forEach(g=>{grupos[g[0]]=0;});
  lista.forEach(d=>{grupos[grupoDe(d)]++;});
  const ok=quadroMedio>0;
  return{
    de,ate,admissoes,desligamentos:lista.length,quadroMedio,fonteQuadro,
    turnover:ok?((admissoes+lista.length)/2)/quadroMedio*100:null,
    saidas:ok?lista.length/quadroMedio*100:null,
    grupos,experiencia:lista.filter(naExperiencia).length,lista
  };
}

/* Situação do mês diante do relatório: "sem-relatorio" (nada importado), "antes" (antes do começo
   do relatório), "sem-dados" (o SAR2G ainda não tem nenhuma demissão do mês), "parcial" (a última
   demissão do relatório fica mais de 3 dias antes do fim do mês) ou "completo". Os 3 dias de folga
   são para fim de semana sem demissão: outubro/2026 termina num sábado e a última foi na sexta, 30. */
const FOLGA_FIM_DO_MES=3;
function situacaoMes(ctx,mes){
  if(!ctx.cobertura)return"sem-relatorio";
  if(mes+"-01"<ctx.inicio)return"antes";
  if(ctx.cobertura<mes+"-01")return"sem-dados";
  // a empresa tem dezenas de demissões por mês: mês do meio sem nenhuma é período que ficou fora das importações
  if(ctx.mesesComDemissao&&!ctx.mesesComDemissao.has(mes))return"sem-dados";
  if(ctx.cobertura<somaDias(ultimoDia(mes),-FOLGA_FIM_DO_MES))return"parcial";
  return"completo";
}
function mes(ctx,m){
  const s=situacaoMes(ctx,m),x=Object.assign(periodo(ctx,m+"-01",ultimoDia(m)),{mes:m,situacao:s});
  if(s==="sem-dados"||s==="antes"){x.turnover=null;x.saidas=null;} // sem demissões do SAR2G, não há turnover
  return x;
}
/* Mês que o card mostra: o escolhido no topo, a não ser que o SAR2G ainda não tenha nada dele;
   aí, o último mês que o relatório cobre (e a tela diz por quê). */
function mesReferencia(ctx,escolhido){
  if(!ctx.cobertura)return escolhido;
  const s=situacaoMes(ctx,escolhido);
  if(s==="antes")return ctx.inicio.slice(0,7);
  if(s==="sem-dados")return escolhido>ctx.cobertura.slice(0,7)?ctx.cobertura.slice(0,7):ultimoComDados(ctx,escolhido);
  return escolhido;
}
function ultimoComDados(ctx,m){for(let k=m;k+"-01">=ctx.inicio;k=mesAnterior(k))if(ctx.mesesComDemissao.has(k))return k;return ctx.cobertura.slice(0,7);}
/* Os últimos n meses até "ate", sem passar do começo do relatório. */
function serie(ctx,ate,n){
  const out=[];
  if(!ctx.inicio)return out;
  for(let m=ate,i=0;i<(n||12)&&m+"-01">=ctx.inicio;i++,m=mesAnterior(m))out.unshift(mes(ctx,m));
  return out;
}

/* Meta do mês: a da tela de Metas (tipo TURNOVER, empresa toda); sem meta, 3% — o ponto em que o
   card antigo já acendia. Verde até a meta, amarelo até 20% acima, vermelho além. */
const META_PADRAO=3;
function metaDoMes(metas,m){
  const x=(metas||[]).find(t=>t&&String(t.tipo).toUpperCase()==="TURNOVER"&&String(t.mes||"").slice(0,7)===m&&!t.area);
  const v=x?Number(String(x.valor).replace(",",".")):NaN;
  return isFinite(v)&&v>0?{valor:v,padrao:false}:{valor:META_PADRAO,padrao:true};
}
function corMeta(valor,meta){
  if(valor==null||!meta)return"neutro";
  if(valor<=meta)return"ok";
  return valor<=meta*1.2?"perto":"acima";
}
const pct=(v,casas)=>v==null||!isFinite(v)?"—":v.toFixed(casas==null?1:casas).replace(".",",")+"%";
const pp=v=>v==null||!isFinite(v)?"":(v>0?"+":v<0?"−":"")+Math.abs(v).toFixed(1).replace(".",",")+" p.p.";
const MESES=["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const nomeMes=m=>MESES[+m.slice(5,7)-1]||m;
const dataBR=iso=>ehIso(iso)?iso.slice(8,10)+"/"+iso.slice(5,7)+"/"+iso.slice(0,4):"—";
const diaMes=iso=>ehIso(iso)?iso.slice(8,10)+"/"+iso.slice(5,7):"—";

const nomeMesAno=m=>nomeMes(m)+"/"+m.slice(0,4);
const maiuscula=s=>s?s.charAt(0).toUpperCase()+s.slice(1):s;

/* Motivo em português de gente, a partir da causa da rescisão. Cada texto cai num grupo só de grupoDe. */
function motivoLegivel(d){
  const c=norm(d&&d.causa);
  if(/ABANDONO/.test(c))return"Abandono de emprego";
  if(/ACORDO/.test(c))return"Acordo";
  if(/FIM ANTECIPADO.*EMPREGADO/.test(c))return"Pediu para sair na experiência";
  if(/FIM ANTECIPADO.*EMPRESA/.test(c))return"Dispensa na experiência";
  if(/INIC.*EMPREGADO/.test(c))return"Pediu demissão";
  if(/INIC.*EMPRESA.*C\/ JUSTA/.test(c))return"Justa causa";
  if(/INIC.*EMPRESA/.test(c))return"Dispensa sem justa causa";
  if(/FIM DO CONTRATO|TERMINO/.test(c))return"Fim do contrato de experiência";
  const m=String((d&&(d.motivo||d.causa))||"").trim();
  return m?m.charAt(0)+m.slice(1).toLowerCase():"—";
}
/* A demissão do SAR2G no formato dos lançamentos à mão (rh_desligamentos): é o que o Painel RH e o
   detalhe dele já sabem desenhar. A área é a do supervisor de hoje (quem saiu passou a área adiante),
   como o filtro de área do topo. Os textos vêm do Excel: sem < > & " eles não viram HTML. */
const TIPO_LANC={pediu:"PEDIDO DE DEMISSÃO",empresa:"DEMITIDO",abandono:"ABANDONO",fim:"TÉRMINO DE CONTRATO",acordo:"ACORDO",outro:"OUTRO"};
const limpo=s=>String(s==null?"":s).replace(/[<>&"]/g,"").trim();
function comoLancamento(d){
  const g=grupoDe(d);
  return{
    id:"sar2g:"+(d.cod_empresa||0)+":"+d.re+":"+d.dt_admissao,fonte:"SAR2G",
    data_desligamento:d.dt_demissao,data_admissao:d.dt_admissao,funcionario:limpo(d.nome)||("RE "+d.re),re:d.re,
    cargo:limpo(d.cargo),area:limpo(supervisorAtual(d.supervisor)),posto:"",tipo:TIPO_LANC[g],motivo:limpo(motivoLegivel(d)),
    grupo:g,experiencia:naExperiencia(d),observacao:""
  };
}
/* Tempo de casa na demissão: em dias até 90 (o contrato de experiência), depois em anos e meses. */
function tempoDeCasa(adm,dem){
  if(!ehIso(adm)||!ehIso(dem))return"—";
  const dias=diasEntre(adm,dem);
  if(dias<0)return"—";
  if(dias<=90)return dias+(dias===1?" dia":" dias");
  let meses=(+dem.slice(0,4)-+adm.slice(0,4))*12+(+dem.slice(5,7)-+adm.slice(5,7));
  if(+dem.slice(8,10)<+adm.slice(8,10))meses--;
  const anos=Math.floor(meses/12),m=meses%12;
  return anos?anos+"a"+(m?" "+m+"m":""):m+"m";
}
/* Minissérie do card: a linha do turnover mês a mês e a meta tracejada. Estica na largura do card. */
function sparkSvg(vals,meta){
  const v=vals.filter(x=>x!=null&&isFinite(x));
  if(vals.length<2||v.length<2)return"";
  const W=300,H=40,P=4,todos=meta!=null?v.concat([meta]):v;
  const mn=Math.min.apply(null,todos),mx=Math.max.apply(null,todos),amp=(mx-mn)||1;
  const X=i=>P+i*(W-2*P)/(vals.length-1),Y=x=>H-P-(x-mn)/amp*(H-2*P);
  const pts=[];vals.forEach((x,i)=>{if(x!=null&&isFinite(x))pts.push(X(i).toFixed(1)+","+Y(x).toFixed(1));});
  const ym=meta!=null?Y(meta).toFixed(1):null;
  return'<svg class="to-sp" viewBox="0 0 '+W+" "+H+'" preserveAspectRatio="none" aria-hidden="true">'
    +(ym!=null?'<line class="to-sp-meta" x1="0" x2="'+W+'" y1="'+ym+'" y2="'+ym+'" vector-effect="non-scaling-stroke"/>':"")
    +'<polyline points="'+pts.join(" ")+'" vector-effect="non-scaling-stroke"/></svg>';
}

if(typeof module==="object"&&module.exports){
  module.exports={isoData,grupoDe,GRUPOS,ROTULO_GRUPO,naExperiencia,supervisorAtual,SUPERVISOR_ASSUMIU,ehPJ,
    contexto,quadroDiario,periodo,situacaoMes,mes,mesReferencia,serie,metaDoMes,corMeta,pct,pp,nomeMes,nomeMesAno,dataBR,diaMes,
    ultimoDia,mesAnterior,mesSeguinte,somaDias,META_PADRAO,motivoLegivel,comoLancamento,TIPO_LANC,tempoDeCasa,sparkSvg};
}
if(typeof window==="undefined")return;

/* ── tela ───────────────────────────────────────────────────────────────────── */
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const hojeSP=()=>new Date(Date.now()-3*3600000).toISOString().slice(0,10);
const $=id=>document.getElementById(id);
const VALIDADE=5*60*1000; // a lista vale 5 minutos; o card não pede de novo a cada batimento
const TO={rows:null,comNomes:false,podeImportar:false,status:null,erro:null,em:0,prom:null,ctx:null,meses:new Map(),pendente:null,dono:null,ger:0};
function aviso(txt){if(typeof raiz.hqToast==="function")raiz.hqToast(txt);else alert(txt);}

/* Busca as demissões no servidor (com nome só para quem pode: o servidor decide). Depois redesenha o
   que estiver aberto. Falha de rede guarda o que já tinha: número velho é melhor que card vazio. */
const dono=()=>{try{return sessionStorage.getItem("userKey")||"";}catch(e){return"";}};
raiz.toCarregar=function(forcar){
  if(TO.dono!=null&&TO.dono!==dono())esquecer(); // outra pessoa entrou nesta aba: nada da anterior fica
  if(TO.prom)return TO.prom;
  if(!forcar&&TO.em&&Date.now()-TO.em<VALIDADE)return Promise.resolve(TO.rows);
  const ger=TO.ger,quem=dono();
  const p=fetch("/api/rh?modulo=demissoes&t=lista",{cache:"no-store"})
    .then(r=>r.json().catch(()=>({})).then(j=>{
      if(ger!==TO.ger)return; // a sessão mudou enquanto a lista vinha: a resposta era da pessoa anterior
      TO.em=Date.now();TO.dono=quem;
      if(!r.ok){TO.erro=j.codigo||("HTTP "+r.status);if(TO.erro==="SEM_TABELA")TO.rows=null;return;}
      TO.erro=null;TO.rows=Array.isArray(j.demissoes)?j.demissoes:[];TO.comNomes=!!j.comNomes;TO.podeImportar=!!j.podeImportar;TO.status=j.status||null;
    }))
    .catch(()=>{if(ger!==TO.ger)return;TO.em=Date.now();TO.erro=TO.erro||"REDE";})
    .then(()=>{if(TO.prom===p)TO.prom=null;if(ger===TO.ger)atualizarTelas();return TO.rows;});
  TO.prom=p;
  return p;
};
/* Sessão caiu (12 h, bloqueio, "sair de todos os aparelhos") ou outra pessoa entrou nesta aba: esquece a
   lista (que pode ter nomes) e o que a pessoa anterior podia fazer. Mesmo jeito do assets/celulares. */
function esquecer(){
  raiz.toFechar();
  TO.ger++;TO.prom=null;TO.rows=null;TO.erro=null;TO.em=0;TO.comNomes=false;TO.podeImportar=false;TO.status=null;
  TO.ctx=null;TO.ctxRows=null;TO.meses=new Map();TO.pendente=null;TO.dono=null;
  // o que já está desenhado também sai: a lista de RH tem nomes
  const c=$("vgTurn");if(c){c.className="oc to-card";c.removeAttribute&&c.removeAttribute("title");c.innerHTML='<div class="to-vazio">Carregando o turnover…</div>';}
  const t=$("to-rh-tbl");if(t)t.innerHTML="";
}
function ligarSessao(){
  if(typeof raiz._sessaoExpirou==="function"&&!raiz._sessaoExpirou.__to){
    const e0=raiz._sessaoExpirou;
    raiz._sessaoExpirou=function(){esquecer();return e0.apply(this,arguments);};
    raiz._sessaoExpirou.__to=true;
  }
  if(typeof raiz._abrirSessao==="function"&&!raiz._abrirSessao.__to){
    const a0=raiz._abrirSessao;
    raiz._abrirSessao=function(){esquecer();return a0.apply(this,arguments);};
    raiz._abrirSessao.__to=true;
  }
}
function atualizarTelas(){
  try{raiz.toCardRender();}catch(e){console.error("[turnover] card:",e);}
  const pg=(typeof ST!=="undefined"&&ST)?ST.pg:null;
  try{if(pg==="rhdesl")raiz.toRhDesl();}catch(e){console.error("[turnover] RH:",e);}
  try{
    if(pg==="rhdash"&&typeof RDASH!=="undefined"&&RDASH&&RDASH.loaded&&typeof rhDashRender==="function"){const L=raiz.toComoLancamentos();RDASH.desl=L||[];RDASH.deslFalhou=L===null;rhDashRender();}
  }catch(e){console.error("[turnover] Painel RH:",e);}
}

/* O contexto das contas só é refeito quando muda a planilha, a lista do SAR2G, a série do quadro ou o dia.
   O batimento chama o card a cada 15 s: sem isto, o quadro diário de 12 meses seria refeito toda vez. */
function ctxAtual(){
  const D=(typeof DASHBOARD_DATA!=="undefined"&&DASHBOARD_DATA)||{};
  const H=(typeof VG!=="undefined"&&VG&&Array.isArray(VG.histEfetivo))?VG.histEfetivo:[];
  const u=H.length?H[H.length-1]:null,chave=H.length+"|"+(u?u.dia+"="+u.ativos:"")+"|"+hojeSP();
  if(TO.ctx&&TO.ctxAtivos===D.ativos&&TO.ctxRows===TO.rows&&TO.ctxChave===chave)return TO.ctx;
  TO.ctx=contexto({ativos:D.ativos||[],demissoes:TO.rows||[],hist:H,hoje:hojeSP()});
  TO.ctxAtivos=D.ativos;TO.ctxRows=TO.rows;TO.ctxChave=chave;TO.meses=new Map();
  return TO.ctx;
}
function mesC(m){const c=ctxAtual();if(!TO.meses.has(m))TO.meses.set(m,mes(c,m));return TO.meses.get(m);}
/* O mês do seletor do topo (o mesmo dos cards de RH e Comercial e da Disciplina). */
function mesEscolhido(){
  try{if(typeof comMesRef==="function"){const d=comMesRef().ini;return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");}}catch(e){}
  return hojeSP().slice(0,7);
}
const metas=()=>(typeof MT_CACHE!=="undefined"&&Array.isArray(MT_CACHE))?MT_CACHE:[];
const temDados=()=>Array.isArray(TO.rows)&&TO.rows.length>0;
function semDadosTexto(){
  if(TO.erro==="SEM_TABELA"||(Array.isArray(TO.rows)&&!TO.rows.length))return"O relatório de demissões do SAR2G ainda não foi importado."+(TO.podeImportar?" Importe em <b>RH › Desligamentos</b>.":"");
  return"Não consegui carregar as demissões agora. Tento de novo em instantes.";
}
function mesesDaSerie(c,m){const L=[];for(let k=m,i=0;i<12&&k+"-01">=c.inicio;i++,k=mesAnterior(k))L.unshift(mesC(k));return L;}
function avisoMes(c,m,escolhido,x){
  if(m!==escolhido){
    if(escolhido+"-01"<c.inicio)return"O relatório do SAR2G importado começa em "+dataBR(c.inicio)+": "+nomeMes(escolhido)+" fica de fora. Mostrando "+nomeMes(m)+".";
    if(escolhido<c.cobertura.slice(0,7))return maiuscula(nomeMes(escolhido))+" não tem demissões no relatório importado (o período ficou de fora das importações). Mostrando "+nomeMes(m)+".";
    return maiuscula(nomeMes(escolhido))+" ainda não tem demissões no SAR2G (o relatório vai até "+dataBR(c.cobertura)+"). Mostrando "+nomeMes(m)+".";
  }
  if(x.situacao==="parcial")return"Parcial: o relatório do SAR2G vai até "+dataBR(c.cobertura)+".";
  return"";
}
function barraGrupos(gr,total){
  if(!total)return"";
  const seg=GRUPOS.filter(g=>gr[g[0]]).map(g=>'<span class="to-g-'+g[0]+'" style="width:'+(gr[g[0]]/total*100).toFixed(1)+'%" title="'+esc(g[1])+": "+gr[g[0]]+'"></span>').join("");
  const leg=GRUPOS.filter(g=>gr[g[0]]).map(g=>'<span><i class="to-g-'+g[0]+'"></i>'+esc(g[1])+" <b>"+gr[g[0]]+"</b></span>").join("");
  return'<div class="to-barra">'+seg+'</div><div class="to-leg">'+leg+"</div>";
}

/* ── Visão Geral: card Turnover (faixa Indicadores de pessoas) e card Desligamentos (fileira de RH) ── */
raiz.toCardRender=function(){
  const card=$("vgTurn"),dV=$("ocDeslV"),dS=$("ocDeslSub");
  if(!card&&!dV)return;
  if(!TO.rows&&!TO.erro){if(!TO.prom)raiz.toCarregar();if(card&&!card.querySelector(".to-v"))card.innerHTML='<div class="to-vazio">Carregando o turnover…</div>';return;}
  if(TO.em&&Date.now()-TO.em>VALIDADE&&!TO.prom)raiz.toCarregar(); // atualiza em segundo plano
  const D=(typeof DASHBOARD_DATA!=="undefined"&&DASHBOARD_DATA)||{};
  if(!temDados()){
    if(card){card.className="oc to-card to-neutro";card.innerHTML=cabCard("")+'<div class="to-vazio">'+semDadosTexto()+"</div>";}
    if(dV){dV.textContent="—";if(dS)dS.textContent="aguardando o SAR2G";}
    return;
  }
  if(!(D.ativos&&D.ativos.length)){if(card)card.innerHTML='<div class="to-vazio">Carregando a planilha…</div>';return;}
  const c=ctxAtual(),escolhido=mesEscolhido(),m=mesReferencia(c,escolhido),x=mesC(m);
  if(dV){dV.textContent=x.desligamentos;if(dS)dS.textContent=(m===escolhido?"no mês ":"em ")+nomeMes(m)+" · SAR2G";}
  if(!card)return;
  const meta=metaDoMes(metas(),m),cor=corMeta(x.turnover,meta.valor);
  const ant=mesC(mesAnterior(m)),temAnt=(ant.situacao==="completo"||ant.situacao==="parcial")&&ant.turnover!=null&&x.turnover!=null;
  const dif=temAnt?x.turnover-ant.turnover:null;
  const serie_=mesesDaSerie(c,m);
  const av=avisoMes(c,m,escolhido,x);
  card.className="oc to-card to-"+cor;
  card.title=serie_.map(s=>nomeMes(s.mes).slice(0,3)+" "+pct(s.turnover)).join("  ·  ")+"\nClique para ver a conta, mês a mês, quem saiu e por quê.";
  card.innerHTML=cabCard(nomeMesAno(m))
    +'<div class="to-num"><span class="to-v">'+pct(x.turnover)+'</span><span class="to-meta">'+(meta.padrao?"referência ":"meta ")+pct(meta.valor)+"</span></div>"
    +(temAnt?'<div class="to-cmp '+(dif>0.05?"to-up":dif<-0.05?"to-dn":"to-eq")+'">'+(dif>0.05?"▲ ":dif<-0.05?"▼ ":"■ ")+pp(dif)+" vs "+nomeMes(ant.mes)+"</div>":"")
    +(serie_.length>1?sparkSvg(serie_.map(s=>s.turnover),meta.valor)+'<div class="to-eixo"><span>'+nomeMes(serie_[0].mes).slice(0,3)+"</span><span>"+nomeMes(m).slice(0,3)+"</span></div>":"")
    +'<div class="to-mov"><span><b>'+x.admissoes+"</b> admissões</span><span><b>"+x.desligamentos+"</b> desligamentos</span><span><b>"+(x.quadroMedio?Math.round(x.quadroMedio):"—")+"</b> de quadro médio</span></div>"
    +barraGrupos(x.grupos,x.desligamentos)
    +'<div class="to-pe">'+(x.desligamentos?x.experiencia+" no contrato de experiência ("+Math.round(x.experiencia/x.desligamentos*100)+"%) · ":"")+"só saídas "+pct(x.saidas)+" · SAR2G até "+diaMes(c.cobertura)+"</div>"
    +(av?'<div class="to-aviso">'+esc(av)+"</div>":"");
};
function cabCard(mesTxt){return'<div class="to-cab"><span class="to-ic" aria-hidden="true">🔁</span><span class="to-tit">Turnover</span>'+(mesTxt?'<span class="to-mes">'+esc(mesTxt)+"</span>":"")+"</div>";}

/* ── detalhe: a conta aberta, mês a mês, por iniciativa, por supervisor, por cargo e quem saiu ── */
function abrirModal(titulo,corpo){
  raiz.toFechar();
  const ov=document.createElement("div");
  ov.id="toModal";ov.className="to-ov";ov.setAttribute("role","dialog");ov.setAttribute("aria-modal","true");ov.setAttribute("aria-label",titulo.replace(/<[^>]*>/g,""));
  ov.innerHTML='<div class="to-box"><div class="to-box-cab"><div class="to-box-tit">'+titulo+'</div><button type="button" class="to-x" aria-label="Fechar" onclick="toFechar()">✖</button></div><div class="to-box-corpo">'+corpo+"</div></div>";
  ov.addEventListener("click",e=>{if(e.target===ov)raiz.toFechar();});
  document.body.appendChild(ov);
  document.addEventListener("keydown",escFecha);
}
function escFecha(e){if(e.key==="Escape")raiz.toFechar();}
raiz.toFechar=function(){const o=$("toModal");if(o)o.remove();document.removeEventListener("keydown",escFecha);};
function tabela(cab,linhas,classes){
  return'<table class="to-tab"><thead><tr>'+cab.map((c,i)=>'<th'+(classes&&classes[i]?' class="'+classes[i]+'"':"")+">"+c+"</th>").join("")+"</tr></thead><tbody>"+linhas.join("")+"</tbody></table>";
}
function contagem(lista,chave){const m=new Map();lista.forEach(d=>{const k=chave(d)||"—";m.set(k,(m.get(k)||0)+1);});return[...m.entries()].sort((a,b)=>b[1]-a[1]||String(a[0]).localeCompare(String(b[0])));}
raiz.toDetalhe=function(pedido){
  if(!temDados()){aviso(semDadosTexto().replace(/<[^>]*>/g,""));return;}
  const D=(typeof DASHBOARD_DATA!=="undefined"&&DASHBOARD_DATA)||{};
  const c=ctxAtual(),escolhido=mesEscolhido(),m=/^\d{4}-\d{2}$/.test(pedido||"")?pedido:mesReferencia(c,escolhido),x=mesC(m);
  const meta=metaDoMes(metas(),m);
  const n=v=>v==null?"—":Math.round(v);
  let h='<div class="to-sec"><div class="to-conta">'
    +"<b>Conta padrão:</b> ("+x.admissoes+" admissões + "+x.desligamentos+" desligamentos) ÷ 2 ÷ "+n(x.quadroMedio)+" de quadro médio = <b>"+pct(x.turnover,2)+"</b><br>"
    +"<b>Só de saídas:</b> "+x.desligamentos+" ÷ "+n(x.quadroMedio)+" = <b>"+pct(x.saidas,2)+"</b>"
    +" · "+(meta.padrao?"referência ":"meta ")+pct(meta.valor)+(meta.padrao?" (sem meta cadastrada)":"")+"<br>"
    +'<span class="to-mudo">Quadro médio: '+(x.fonteQuadro==="diario"?"a média do quadro de cada dia, gravado a cada planilha."
      :x.fonteQuadro==="misto"?"a média do quadro de cada dia; os dias antes de 04/08/2026, quando a série diária começou, são estimados pelas admissões e demissões."
      :"estimado pelas admissões e demissões (a série diária do quadro, que começou em 04/08/2026, não cobre este mês).")
    +" Admissões: quem está na planilha de ativos mais quem já saiu, sem PJ.</span>"
    +(avisoMes(c,m,escolhido,x)?'<div class="to-aviso">'+esc(avisoMes(c,m,escolhido,x))+"</div>":"")
    +"</div></div>";
  // mês a mês
  const serie_=mesesDaSerie(c,ctxAtual().cobertura.slice(0,7)>m?ctxAtual().cobertura.slice(0,7):m);
  h+='<div class="to-sec"><h4>Mês a mês <span class="to-mudo">· clique num mês para abrir</span></h4>'+tabela(
    ["Mês","Admissões","Desligamentos","Quadro médio","Turnover","Só saídas","Experiência"],
    serie_.map(s=>'<tr data-mes="'+s.mes+'" class="'+(s.mes===m?"to-sel":"")+'" onclick="toDetalhe(\''+s.mes+'\')"><td>'+nomeMesAno(s.mes)+(s.situacao==="parcial"?" <span class=\"to-mudo\">(parcial)</span>":"")+'</td><td class="to-nc">'+s.admissoes+'</td><td class="to-nc">'+s.desligamentos+'</td><td class="to-nc">'+n(s.quadroMedio)+'</td><td class="to-nc"><b class="to-c-'+corMeta(s.turnover,metaDoMes(metas(),s.mes).valor)+'">'+pct(s.turnover)+'</b></td><td class="to-nc">'+pct(s.saidas)+'</td><td class="to-nc">'+s.experiencia+"</td></tr>"),
    ["","to-nc","to-nc","to-nc","to-nc","to-nc","to-nc"])+"</div>";
  // por iniciativa e por supervisor
  const tot=x.desligamentos||1;
  const porGrupo=GRUPOS.filter(g=>x.grupos[g[0]]).map(g=>"<tr><td><i class=\"to-dot to-g-"+g[0]+"\"></i>"+esc(g[1])+'</td><td class="to-nc">'+x.grupos[g[0]]+'</td><td class="to-nc">'+Math.round(x.grupos[g[0]]/tot*100)+"%</td></tr>");
  const quadroArea=new Map();(D.ativos||[]).forEach(a=>{if(ehPJ(a))return;const k=supervisorAtual(a.AREA);quadroArea.set(k,(quadroArea.get(k)||0)+1);});
  // área com menos de 10 pessoas hoje: o % engana (1 saída numa área de 1 pessoa daria 100%)
  const porSup=contagem(x.lista,d=>supervisorAtual(d.supervisor)).map(([s,q])=>{const qa=quadroArea.get(s);return"<tr><td>"+esc(s)+'</td><td class="to-nc">'+q+'</td><td class="to-nc">'+(qa>=10?pct(q/qa*100):"—")+"</td></tr>";});
  h+='<div class="to-grid2"><div class="to-sec"><h4>Quem tomou a iniciativa</h4>'+(porGrupo.length?tabela(["","Saídas","%"],porGrupo,["","to-nc","to-nc"]):'<div class="to-mudo">Nenhuma saída no mês.</div>')+"</div>"
    +'<div class="to-sec"><h4>Por supervisor <span class="to-mudo">· % sobre o quadro de hoje da área (com 10 pessoas ou mais)</span></h4>'+(porSup.length?tabela(["Área","Saídas","% do quadro"],porSup,["","to-nc","to-nc"]):'<div class="to-mudo">Nenhuma saída no mês.</div>')+"</div></div>";
  const porCargo=contagem(x.lista,d=>d.cargo).slice(0,8).map(([k,q])=>"<tr><td>"+esc(k)+'</td><td class="to-nc">'+q+"</td></tr>");
  h+='<div class="to-sec"><h4>Por cargo</h4>'+(porCargo.length?tabela(["Cargo","Saídas"],porCargo,["","to-nc"]):'<div class="to-mudo">Nenhuma saída no mês.</div>')+"</div>";
  // quem saiu
  if(TO.comNomes){
    const L=x.lista.slice().sort((a,b)=>b.dt_demissao.localeCompare(a.dt_demissao)||String(a.nome||"").localeCompare(String(b.nome||"")));
    h+='<div class="to-sec"><h4>Quem saiu em '+nomeMes(m)+" ("+L.length+")</h4>"+(L.length?tabela(
      ["Demissão","Nome","Cargo","Supervisor","Tempo de casa","Motivo","Experiência"],
      L.map(d=>"<tr><td>"+dataBR(d.dt_demissao)+"</td><td><b>"+esc(d.nome||"RE "+d.re)+"</b></td><td>"+esc(d.cargo||"—")+"</td><td>"+esc(d.supervisor||"—")+(supervisorAtual(d.supervisor)!==String(d.supervisor||"").trim()?' <span class="to-mudo">(hoje '+esc(supervisorAtual(d.supervisor))+")</span>":"")+"</td><td>"+tempoDeCasa(d.dt_admissao,d.dt_demissao)+"</td><td>"+esc(motivoLegivel(d))+"</td><td>"+(naExperiencia(d)?"sim":"—")+"</td></tr>")
    ):'<div class="to-mudo">Ninguém saiu neste mês.</div>')+"</div>";
  }else{
    h+='<div class="to-sec to-mudo">A lista com os nomes fica para quem tem acesso ao RH ou ao Painel RH.</div>';
  }
  const st=TO.status||{};
  h+='<div class="to-rodape">Fonte: Relatório de Demissão do SAR2G'+(st.importadoEm?", importado em "+dataBR(String(st.importadoEm).slice(0,10))+(st.importadoPor?" por "+esc(st.importadoPor):""):"")+" (demissões de "+dataBR(c.inicio)+" a "+dataBR(c.cobertura)+"). Os lançamentos à mão do RH não entram nas contas desde 27/11/2026.</div>";
  abrirModal("🔁 Turnover — "+nomeMesAno(m),h);
};

/* ── RH › Desligamentos: caixa do relatório, números do mês, motivos, cargos e a lista do SAR2G ── */
function caixaImportacao(box){
  if(!box.querySelector(".to-imp")){
    box.innerHTML='<div class="to-imp"><div class="to-imp-tx"><div class="to-imp-tit">📥 Relatório de Demissão do SAR2G <span class="to-imp-fonte">a fonte de todos os números de desligamento</span></div><div class="to-imp-st" id="to-imp-st">Carregando…</div></div>'
      +'<button type="button" class="rh-btn" id="to-imp-btn" onclick="toImportarAbrir()" hidden>📥 Importar relatório</button><input type="file" id="to-arq" accept=".xlsx,.xls" hidden onchange="toImportarArquivo(this)"></div>'
      +'<div class="to-imp-dica">Puxe no SAR2G o Relatório de Demissão de um período (do mês passado até hoje, por exemplo) e importe aqui. Importar de novo o mesmo período não duplica: só atualiza o que mudou. O SAR2G só recebe a demissão na rescisão, então o mês corrente chega aos poucos.</div>';
  }
  const st=TO.status||{},el=$("to-imp-st"),bt=$("to-imp-btn");
  if(bt)bt.hidden=!TO.podeImportar;
  if(!el)return;
  if(TO.erro==="SEM_TABELA")el.textContent="A tabela das demissões ainda não foi criada no banco: o administrador precisa rodar docs/turnover-banco.sql no Supabase.";
  else if(!temDados())el.textContent=TO.rows?"Nenhum relatório importado ainda.":(TO.erro?"Não consegui carregar agora.":"Carregando…");
  else el.textContent=st.total+" demissões de "+dataBR(st.de)+" a "+dataBR(st.ate)+(st.importadoEm?" · importado em "+dataBR(String(st.importadoEm).slice(0,10))+(st.importadoPor?" por "+st.importadoPor:""):"");
}
function barras(el,pares,cor){
  if(!el)return;
  const max=pares.length?pares[0][1]:1;
  el.innerHTML=pares.length?pares.map(([k,q])=>'<div class="rd-bar-row"><span>'+esc(k)+"</span><b>"+q+'</b></div><div class="rd-bar" style="background:'+cor+";width:"+(q/max*100).toFixed(0)+'%"></div>').join(""):'<span style="color:#94a3b8">Sem desligamentos no período.</span>';
}
raiz.toRhDesl=function(){
  const box=$("to-rh-box");if(!box)return;
  if(!TO.rows&&!TO.erro&&!TO.prom)raiz.toCarregar();
  caixaImportacao(box);
  const set=(id,v,html)=>{const e=$(id);if(e){if(html)e.innerHTML=v;else e.textContent=v;}};
  if(!temDados()){
    ["rd-mes","rd-pedidos","rd-demit","rd-turn"].forEach(id=>set(id,"—"));
    set("rd-mess","aguardando o relatório do SAR2G");set("rd-pedidoss","—");
    barras($("rd-motivos"),[],"#fecaca");barras($("rd-cargos"),[],"#fed7aa");
    const t=$("to-rh-tbl");if(t)t.innerHTML='<div class="to-vazio" style="padding:24px;text-align:center">'+semDadosTexto()+"</div>";
    return;
  }
  const c=ctxAtual(),escolhido=mesEscolhido(),m=mesReferencia(c,escolhido),x=mesC(m);
  set("rd-mes",x.desligamentos);
  set("rd-mess",(m===escolhido?"no mês de ":"em ")+nomeMes(m)+" · SAR2G"+(x.situacao==="parcial"?" (parcial)":""));
  set("rd-pedidos",x.grupos.pediu);
  set("rd-pedidoss",x.desligamentos?"<b>"+Math.round(x.grupos.pediu/x.desligamentos*100)+"%</b> das saídas":"—",true);
  set("rd-demit",x.grupos.empresa);
  set("rd-turn",pct(x.turnover));
  // motivos e cargos: os últimos 12 meses que o relatório cobre
  const ini=mesesDaSerie(c,c.cobertura.slice(0,7))[0].mes+"-01";
  const doze=c.demissoes.filter(d=>d.dt_demissao>=ini);
  set("rd-motivos-per",nomeMes(ini.slice(0,7)).slice(0,3)+"/"+ini.slice(2,4)+" a "+nomeMes(c.cobertura.slice(0,7)).slice(0,3)+"/"+c.cobertura.slice(2,4));
  set("rd-cargos-per",$("rd-motivos-per")?$("rd-motivos-per").textContent:"");
  barras($("rd-motivos"),contagem(doze,motivoLegivel).slice(0,8),"#fecaca");
  barras($("rd-cargos"),contagem(doze,d=>d.cargo).slice(0,8),"#fed7aa");
  raiz.toRhTabela();
};
raiz.toRhTabela=function(){
  const el=$("to-rh-tbl");if(!el||!temDados())return;
  const q=norm(($("s-to-rh")||{}).value||"");
  let L=ctxAtual().demissoes.slice().sort((a,b)=>b.dt_demissao.localeCompare(a.dt_demissao)||String(a.nome||"").localeCompare(String(b.nome||"")));
  if(q)L=L.filter(d=>norm([d.nome,d.re,d.cargo,d.supervisor,motivoLegivel(d),d.causa,d.empresa].join(" ")).includes(q));
  const MAX=300;
  el.innerHTML=(L.length?tabela(
    ["Demissão",TO.comNomes?"Nome":"RE","Cargo","Supervisor","Admissão","Tempo de casa","Motivo","Causa no SAR2G","Empresa"],
    L.slice(0,MAX).map(d=>"<tr><td>"+dataBR(d.dt_demissao)+"</td><td><b>"+esc(TO.comNomes?(d.nome||"RE "+d.re):"RE "+d.re)+"</b></td><td>"+esc(d.cargo||"—")+"</td><td>"+esc(d.supervisor||"—")+"</td><td>"+dataBR(d.dt_admissao)+"</td><td>"+tempoDeCasa(d.dt_admissao,d.dt_demissao)+"</td><td>"+esc(motivoLegivel(d))+'</td><td class="to-mudo">'+esc(d.causa||"—")+'</td><td class="to-mudo">'+esc(d.empresa||"—")+"</td></tr>")
  ):'<div class="to-vazio" style="padding:24px;text-align:center">Nenhuma demissão com esse texto.</div>')
    +(L.length>MAX?'<div class="to-mudo" style="padding:8px 4px">Mostrando as '+MAX+" mais recentes de "+L.length+". Use a busca para achar as outras.</div>":"");
};

/* ── importação: o navegador lê o .xlsx; o servidor confere, mostra a prévia e só grava com confirmação ── */
raiz.toImportarAbrir=function(){const i=$("to-arq");if(i){i.value="";i.click();}};
raiz.toImportarArquivo=function(inp){
  const f=inp&&inp.files&&inp.files[0];if(!f)return;
  if(typeof XLSX==="undefined"){aviso("A leitura de Excel ainda está carregando. Tente de novo em instantes.");return;}
  const rd=new FileReader();
  rd.onload=e=>{
    let linhas=null;
    try{
      // sem cellDates: as datas chegam como número do Excel, sem fuso
      const wb=XLSX.read(new Uint8Array(e.target.result),{type:"array"});
      for(const n of wb.SheetNames){
        const L=XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:null});
        if(L.some(r=>Array.isArray(r)&&r.some(c=>norm(c)==="DTDEMISSAO"))){linhas=L;break;}
      }
      if(!linhas)linhas=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,defval:null});
    }catch(err){aviso("Não consegui ler o arquivo: "+err.message);return;}
    TO.pendente={linhas:soColunasLidas(linhas),arquivo:f.name};
    enviar(false,false);
  };
  rd.onerror=()=>aviso("Não consegui ler o arquivo.");
  rd.readAsArrayBuffer(f);
};
/* Só as colunas que o servidor lê: CPF e observação nem saem do computador, e o corpo fica bem menor. */
const LIDAS=["RE","NOMEFUNCIONARIO","NOME","FUNCIONARIO","DESC_CARGO","DESCCARGO","DTADMISSAO","DTDEMISSAO","EXPERIENCIA","DESC_MOTIVODEMISSAO","DESCMOTIVODEMISSAO","CAUSARESCISAO","TPDESLIGA","COD_EMPRESA","CODEMPRESA","EMPRESA","VINCULO","AREASUPERVISAO"];
function soColunasLidas(L){
  const i=L.findIndex(r=>Array.isArray(r)&&r.some(c=>norm(c)==="DTDEMISSAO"));
  if(i<0)return L.slice(0,3); // não é o relatório: o servidor explica o erro
  const manter=L[i].map((c,k)=>LIDAS.includes(norm(c))?k:-1).filter(k=>k>=0);
  return L.slice(i).filter(r=>Array.isArray(r)).map(r=>manter.map(k=>r[k]===undefined?null:r[k]));
}
function religar(){const b=document.querySelector(".to-prev-acoes .rh-btn");if(b){b.disabled=false;b.textContent="Importar";}}
function enviar(confirmar,substituir){
  const corpo=Object.assign({},TO.pendente,{confirmar:!!confirmar,substituir:!!substituir});
  return fetch("/api/rh?modulo=demissoes&t=importar",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(corpo)})
    .then(r=>r.json().catch(()=>({})).then(j=>{
      if(!r.ok){if(confirmar)religar();aviso(r.status===413?"O relatório é grande demais. Puxe um período menor.":(j.error||("Erro "+r.status+" ao importar.")));return;}
      if(!confirmar){mostrarPrevia(j.previa||{});return;}
      raiz.toFechar();TO.pendente=null;
      aviso("✅ Relatório importado: "+j.gravadas+" demissão(ões) gravada(s)"+(j.removidas?", "+j.removidas+" retirada(s)":"")+".");
      raiz.toCarregar(true);
    }))
    .catch(()=>{if(confirmar)religar();aviso("Sem conexão com o servidor. Tente de novo.");});
}
function mostrarPrevia(p){
  const meses=Object.keys(p.porMes||{}).sort().map(k=>nomeMes(k).slice(0,3)+"/"+k.slice(2,4)+" <b>"+p.porMes[k]+"</b>").join(" · ");
  const muda=(p.novas||0)+(p.atualizadas||0);
  let h='<div class="to-prev"><p><b>'+p.lidas+"</b> demissões lidas, de <b>"+dataBR(p.de)+"</b> a <b>"+dataBR(p.ate)+"</b>"+(p.empresas&&p.empresas.length?" ("+esc(p.empresas.join(", "))+")":"")+".</p>"
    +(meses?'<p class="to-mudo">'+meses+"</p>":"")
    +"<ul><li>Novas: <b>"+(p.novas||0)+"</b></li><li>Atualizadas (algo mudou no SAR2G): <b>"+(p.atualizadas||0)+"</b></li><li>Já estavam iguais: <b>"+(p.iguais||0)+"</b></li>"
    +(p.ignoradas?"<li>Linhas que não deu para ler: <b>"+p.ignoradas+"</b> — "+(p.ignoradasEx||[]).slice(0,5).map(x=>"linha "+x.linha+" ("+esc(x.motivo)+")").join(", ")+"</li>":"")
    +"</ul>";
  if(p.sumiram){
    h+='<label class="to-subst"><input type="checkbox" id="to-subst"> Tirar do painel <b>'+p.sumiram+"</b> demissão(ões) deste período que não vieram no arquivo (cancelada ou corrigida no SAR2G)"
      +((p.sumiramEx||[]).length&&TO.comNomes?": "+p.sumiramEx.slice(0,6).map(x=>esc(x.nome||("RE "+x.re))+" ("+diaMes(x.dt_demissao)+")").join(", "):"")+"</label>";
  }
  h+='<div class="to-prev-acoes">'+(muda||p.sumiram?'<button type="button" class="rh-btn" onclick="toImportarConfirmar()">Importar</button><button type="button" class="rh-btn rh-btn-sec" onclick="toFechar()">Cancelar</button>':'<span class="to-mudo">Nada mudou: o painel já tem este relatório.</span><button type="button" class="rh-btn rh-btn-sec" onclick="toFechar()">Fechar</button>')+"</div></div>";
  abrirModal("📥 Prévia do relatório"+(TO.pendente&&TO.pendente.arquivo?" — "+esc(TO.pendente.arquivo):""),h);
}
raiz.toImportarConfirmar=function(){
  if(!TO.pendente)return;
  const s=$("to-subst");
  const b=document.querySelector(".to-prev-acoes .rh-btn");if(b){b.disabled=true;b.textContent="Importando…";}
  enviar(true,!!(s&&s.checked));
};

/* ── Painel RH — Diretoria: as demissões no formato que ele já desenha, e o turnover do período do topo ── */
raiz.toComoLancamentos=function(){return Array.isArray(TO.rows)?TO.rows.map(comoLancamento):null;}; // null: a lista não veio
const isoLocal=d=>d instanceof Date&&!isNaN(d)?d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"):null;
raiz.toTurnoverPeriodo=function(sd,ed,area){
  if(!temDados()||!((typeof DASHBOARD_DATA!=="undefined")&&DASHBOARD_DATA&&(DASHBOARD_DATA.ativos||[]).length))return null;
  const c=ctxAtual();
  const de0=isoLocal(sd)||c.inicio,ate0=isoLocal(ed)||c.cobertura;
  const de=de0<c.inicio?c.inicio:de0,ate=ate0>c.cobertura?c.cobertura:ate0;
  if(de>ate)return{turnover:null,cortado:true,de,ate,cobertura:c.cobertura};
  const A=area?norm(supervisorAtual(area)):"";
  const f=A?{demissao:d=>norm(supervisorAtual(d.supervisor))===A,contrato:x=>norm(supervisorAtual(x.area))===A}:null;
  const p=periodo(c,de,ate,f),dias=diasEntre(de,ate)+1;
  // período de mais de um mês: o turnover é o acumulado; o equivalente por mês ajuda a comparar com o card
  return Object.assign(p,{cortado:de!==de0||ate!==ate0,cobertura:c.cobertura,estimado:!!A,dias,mensal:p.turnover!=null&&dias>35?p.turnover*30.44/dias:null});
};
ligarSessao();
})(typeof window!=="undefined"?window:globalThis);
