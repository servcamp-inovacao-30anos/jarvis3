/* Guia Ronda — os relatórios do sistema de rondas (Rondas Cadastradas e Rondas Analíticas).
   Fica fora do index.html porque ele já está no limite de tamanho. As contas estão em assets/ronda/ronda-regras.js
   (window.RondaRegras), as mesmas que o servidor (api/_ronda.js, /api/rh?modulo=ronda) usa para conferir.
   • 📥 Importar relatório: escolhe um ou os dois arquivos; o tipo é reconhecido pelas colunas. Cada importação
     substitui o relatório do mesmo tipo para todo mundo. Só administrador ou quem foi liberado em
     Configurações › 👁️ Guias › ✏️ Pode editar › Ronda (quem barra é o servidor).
   • Enquanto a tabela não existir no banco (docs/ronda-banco.sql), o que foi importado fica só nesta tela.
   • Filtro: o do painel (Período, Turno e Área do topo); o index.html redesenha a guia quando ele muda (refresh › _rer).
   • Cada card abre, logo abaixo dele, a lista das rondas por trás do número; Motivo, Submotivo e Por cliente também. */
(function(raiz){
"use strict";
const R=raiz.RondaRegras;
const RO={dados:null,carregando:false,erro:null,local:{},abertos:new Set(),verSub:false,det:null,ger:0};
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmtN=n=>Number(n||0).toLocaleString("pt-BR");
const pctTxt=(a,b)=>b?Math.round(a/b*100)+"%":"—";
const dBr=d=>d?d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4):"—";
const dhBr=d=>d?d.slice(8,10)+"/"+d.slice(5,7)+" "+d.slice(11,16):"—";
const quandoBr=iso=>{if(!iso)return"—";const d=new Date(iso);if(isNaN(d))return"—";const p=n=>String(n).padStart(2,"0");return p(d.getDate())+"/"+p(d.getMonth()+1)+" às "+p(d.getHours())+":"+p(d.getMinutes());};
function dur(m){if(m==null)return"—";m=Math.round(m);if(m<60)return m+" min";return Math.floor(m/60)+"h"+(m%60?" "+String(m%60).padStart(2,"0")+"min":"");}
function toast(t){if(typeof raiz.hqToast==="function")raiz.hqToast(t);else if(typeof raiz.toast==="function")raiz.toast(t);}

async function api(t,metodo,corpo){
  const r=await fetch("/api/rh?modulo=ronda&t="+t,{method:metodo||"GET",headers:corpo?{"Content-Type":"application/json"}:{},body:corpo?JSON.stringify(corpo):undefined});
  let j=null;try{j=await r.json();}catch(e){}
  if(!r.ok){const e=new Error((j&&j.error)||("Erro "+r.status));e.status=r.status;e.codigo=j&&j.codigo;throw e;}
  return j;
}
// o que vale na tela: o do banco, ou o importado agora quando o banco ainda não tem a tabela
function rel(tipo){return RO.local[tipo]||(RO.dados&&RO.dados[tipo])||null;}

raiz.rondaLoad=function(forcar){
  if(RO.carregando)return;
  let quem="";try{quem=sessionStorage.getItem("userKey")||"";}catch(e){}
  if(quem!==RO.dono){RO.dono=quem;RO.dados=null;RO.local={};RO.erro=null;} // outra pessoa entrou: nada do anterior
  if(RO.dados&&!forcar&&Date.now()-RO.lidoEm<5*60000){raiz.rondaRender();return;}
  RO.carregando=true;RO.erro=null;const ger=++RO.ger;RO.lidoEm=Date.now();
  raiz.rondaRender();
  api("dados").then(j=>{if(ger!==RO.ger)return;RO.dados=j;})
    .catch(e=>{if(ger!==RO.ger)return;if(e.codigo==="SEM_TABELA")RO.dados={semTabela:true,podeImportar:true,cadastradas:null,analiticas:null};else RO.erro=e;})
    .then(()=>{if(ger!==RO.ger)return;RO.carregando=false;raiz.rondaRender();});
};

/* ── importação ── */
function lerArquivo(arq){
  return new Promise((ok,falha)=>{
    if(typeof raiz.XLSX==="undefined")return falha(new Error("O leitor de Excel ainda não carregou. Tente de novo em alguns segundos."));
    const rd=new FileReader();
    rd.onerror=()=>falha(new Error("Não consegui abrir "+arq.name+"."));
    rd.onload=()=>{
      try{
        const wb=raiz.XLSX.read(new Uint8Array(rd.result),{type:"array"}); // datas como número do Excel: sem efeito de fuso
        let ultimoErro="";
        for(const nome of wb.SheetNames){
          const linhas=raiz.XLSX.utils.sheet_to_json(wb.Sheets[nome],{header:1,defval:null,raw:true});
          const a=R.lerAnaliticas(linhas);
          if(!a.erro&&a.rondas.length)return ok({tipo:"analiticas",dados:a.rondas,arquivo:arq.name,resumo:fmtN(a.rondas.length)+" rondas de "+dBr(a.de)+" a "+dBr(a.ate)});
          const c=R.lerCadastradas(linhas);
          if(!c.erro&&c.pontos.length){const rc=R.resumoCadastradas(c.pontos);return ok({tipo:"cadastradas",dados:c.pontos,arquivo:arq.name,resumo:fmtN(rc.totalPontos)+" pontos em "+fmtN(rc.totalClientes)+" clientes"});}
          ultimoErro=a.erro||c.erro||"";
        }
        falha(new Error(arq.name+": não reconheci o relatório. "+(ultimoErro||"")));
      }catch(e){falha(new Error(arq.name+": "+(e&&e.message||e)));}
    };
    rd.readAsArrayBuffer(arq);
  });
}
raiz.rondaImportarAbrir=function(){const i=$("ro-arq");if(i){i.value="";i.click();}};
raiz.rondaImportarArquivos=async function(input){
  const arqs=[...(input&&input.files||[])];if(!arqs.length)return;
  const btn=$("ro-btn-imp");if(btn){btn.disabled=true;btn.textContent="⏳ Lendo…";}
  try{
    const lidos=[];
    for(const a of arqs)lidos.push(await lerArquivo(a));
    const nomes={cadastradas:"Rondas Cadastradas",analiticas:"Rondas Analíticas"};
    if(!confirm("Importar e substituir para todos:\n\n"+lidos.map(l=>"• "+nomes[l.tipo]+": "+l.resumo+" ("+l.arquivo+")").join("\n")+"\n\nOK = importar · Cancelar = não importar"))return;
    if(btn)btn.textContent="⏳ Enviando…";
    const msgs=[];
    for(const l of lidos){
      // a Vercel recusa pedido acima de ~4,5 MB: avisa antes, com o que fazer
      if(JSON.stringify(l.dados).length>4000000){msgs.push("❌ "+nomes[l.tipo]+": período grande demais para enviar de uma vez. Puxe o relatório com menos dias (até uns 2 meses).");continue;}
      try{
        const j=await api("importar","POST",{tipo:l.tipo,dados:l.dados,arquivo:l.arquivo});
        delete RO.local[l.tipo];msgs.push("✅ "+nomes[l.tipo]+": "+fmtN(j.linhas));
      }catch(e){
        if(e.codigo==="SEM_TABELA"){RO.local[l.tipo]={tipo:l.tipo,dados:l.dados,arquivo:l.arquivo,linhas:l.dados.length,importado_em:new Date().toISOString(),importado_por:"(só nesta tela)",soLocal:true};msgs.push("⚠️ "+nomes[l.tipo]+": mostrado só nesta tela (falta criar a tabela no banco)");}
        else msgs.push("❌ "+nomes[l.tipo]+": "+e.message);
      }
    }
    toast(msgs.join(" · "));
    if(msgs.some(m=>m.indexOf("❌")===0))alert(msgs.join("\n"));
    RO.dados=null;RO.carregando=false;raiz.rondaLoad(true);
  }catch(e){alert(e.message||String(e));}
  finally{const b=$("ro-btn-imp");if(b){b.disabled=false;b.textContent="📥 Importar relatório";}if(input)input.value="";}
};


/* ── filtro: o do painel (Período, Turno e Área do topo) ── */
const iso=d=>{if(!(d instanceof Date)||isNaN(d))return"";const p=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate());};
function filtroPainel(){
  const S=(typeof ST!=="undefined"&&ST)||raiz.ST||{}; // o ST do index.html é const global (não fica em window)
  return{de:iso(S.sd),ate:iso(S.ed),turno:S.turno&&S.turno!=="TODOS"?S.turno:"",area:S.area||""};
}
function filtroTexto(f){
  const p=[];
  p.push(f.de&&f.ate?(f.de===f.ate?dBr(f.de):dBr(f.de)+" a "+dBr(f.ate)):"todo o relatório");
  if(f.turno)p.push(f.turno==="NOTURNO"?"🌙 Noturno":"☀️ Diurno");
  if(f.area)p.push("Área "+esc(f.area));
  return p.join(" · ");
}

/* ── detalhe dos cards: a lista por trás de cada número ── */
const COLS={prog:"Programada",cliente:"Cliente",ronda:"Ronda",turno:"Turno",area:"Área",sit:"Situação",ini:"Início",fim:"Fim",dur:"Duração",just:"Justificativa",motivo:"Motivo",desc:"Submotivo",func:"Vigilante"};
function celula(c,x){
  const j=R.justificativa(x.sitocor),m=R.feita(x)?R.minutosEntre(x.ini,x.fim):null;
  switch(c){
    case"prog":return'<td class="ro-nw">'+dhBr(x.prog)+'</td>';
    case"cliente":return'<td>'+esc(x.cliente)+'</td>';
    case"ronda":return'<td class="ro-pq">'+esc(x.nome)+'</td>';
    case"turno":return'<td>'+(x.turno==="NOTURNO"?"🌙":"☀️")+'</td>';
    case"area":return'<td class="ro-pq">'+esc(x.area||"—")+'</td>';
    case"sit":return'<td><span class="ro-tag ro-t-'+x.sit+'">'+R.SIT_NOME[x.sit]+'</span></td>';
    case"ini":return'<td class="ro-nw">'+(x.ini?x.ini.slice(11,16):"—")+'</td>';
    case"fim":return'<td class="ro-nw">'+(x.fim?x.fim.slice(11,16):x.sit==="concluida"&&x.ini?'<span class="ro-tag ro-t-aberta" title="O vigilante iniciou a ronda e não encerrou no sistema: sem horário de fim nem duração">não encerrada</span>':"—")+'</td>';
    case"dur":return'<td class="ro-num">'+(m!=null&&m>=0?dur(m):"—")+'</td>';
    case"just":return'<td>'+(R.pedeJustificativa(x)?'<span class="ro-tag ro-j-'+(j==="Justificada"?"ok":j==="Pendente"?"pend":"sem")+'">'+j+'</span>':'—')+'</td>';
    case"motivo":return'<td class="ro-pq">'+esc(x.motivo||"—")+'</td>';
    case"desc":return'<td class="ro-pq">'+esc(x.desc||"—")+'</td>';
    case"func":return'<td class="ro-pq">'+esc(x.func||"—")+'</td>';
  }
  return"<td></td>";
}
// cada card: título, as rondas e as colunas; "op" são as opções de recorte dentro do detalhe
const DET={
  clientes:{t:"Clientes com ronda por turno"},
  feitas:{t:"Rondas feitas",lista:L=>L.filter(R.feita),cols:["prog","cliente","ronda","turno","sit","ini","fim","dur","func"]},
  naofeitas:{t:"Rondas não feitas",lista:L=>L.filter(R.naoFeita),cols:["prog","cliente","ronda","turno","area","just","motivo","desc"]},
  estouro:{t:"Rondas com estouro de tempo",lista:L=>L.filter(x=>x.sit==="estouro"),cols:["prog","cliente","ronda","turno","ini","fim","dur","just","func"],
    op:[["","Todas"],["Sem justificativa","Sem justificativa"],["Pendente","Pendentes"],["Justificada","Justificadas"]]},
  tempo:{t:"Duração das rondas feitas (da mais longa para a mais curta)",lista:L=>L.filter(x=>R.feita(x)&&R.minutosEntre(x.ini,x.fim)!=null&&R.minutosEntre(x.ini,x.fim)>=0)
    .sort((a,b)=>R.minutosEntre(b.ini,b.fim)-R.minutosEntre(a.ini,a.fim)),ordemPropria:true,cols:["prog","cliente","ronda","turno","sit","ini","fim","dur","func"]},
  just:{t:"Justificativas — rondas não feitas e com estouro",lista:L=>L.filter(R.pedeJustificativa),cols:["prog","cliente","ronda","turno","sit","just","motivo","desc","func"],
    op:[["","Todas"],["Sem justificativa","Sem justificativa"],["Pendente","Pendentes"],["Justificada","Justificadas"]]},
  motivo:{t:"Motivo",lista:(L,v)=>L.filter(x=>(x.motivo||x.desc)&&R.norm(x.motivo||"Sem motivo")===R.norm(v)),cols:["prog","cliente","ronda","turno","sit","just","desc","func"]},
  submotivo:{t:"Submotivo",lista:(L,v)=>L.filter(x=>(x.motivo||x.desc)&&R.norm(R.submotivo(x.desc))===R.norm(v)),cols:["prog","cliente","ronda","turno","sit","just","motivo","func"]},
  cliente:{t:"Cliente",lista:(L,v)=>L.filter(x=>R.norm(x.cliente)===R.norm(v)),cols:["prog","ronda","turno","sit","ini","fim","dur","just","motivo","desc","func"],
    op:[["","Todas"],["feitas","Feitas"],["naofeitas","Não feitas"],["estouro","Com estouro"]]}
};
function abrir(tipo,valor){
  if(RO.det&&RO.det.tipo===tipo&&RO.det.valor===(valor||""))RO.det=null; // clicar de novo fecha
  else RO.det={tipo,valor:valor||"",op:tipo==="just"||tipo==="estouro"?"Sem justificativa":"",ver:100};
  raiz.rondaRender();
  const el=$("ro-det");if(el&&el.scrollIntoView)el.scrollIntoView({behavior:"smooth",block:"nearest"});
}
function detalheClientes(L){
  const s=R.resumoAnaliticas(L);
  const lin=s.porCliente.slice().sort((a,b)=>a.cliente.localeCompare(b.cliente,"pt-BR")).map(c=>{
    const d=L.filter(x=>R.norm(x.cliente)===R.norm(c.cliente)&&x.turno==="DIURNO").length,n=L.filter(x=>R.norm(x.cliente)===R.norm(c.cliente)&&x.turno==="NOTURNO").length;
    return'<tr class="ro-cli" data-ro="det" data-t="cliente" data-v="'+esc(c.cliente)+'"><td><b>'+esc(c.cliente)+'</b></td><td class="ro-pq">'+esc(c.areas.join(", "))+'</td><td class="ro-num">'+(d?fmtN(d):"—")+'</td><td class="ro-num">'+(n?fmtN(n):"—")+'</td><td class="ro-num"><b>'+fmtN(c.total)+'</b></td></tr>';}).join("");
  return'<table class="ro-tbl"><thead><tr><th>Cliente</th><th>Área</th><th class="ro-num">☀️ Rondas diurnas</th><th class="ro-num">🌙 Rondas noturnas</th><th class="ro-num">Total</th></tr></thead><tbody>'+lin+
    '<tr class="ro-tot"><td><b>'+s.clientes+' clientes</b></td><td></td><td class="ro-num"><b>'+s.clientesDiurno+' clientes</b></td><td class="ro-num"><b>'+s.clientesNoturno+' clientes</b></td><td class="ro-num"><b>'+fmtN(s.total)+'</b></td></tr></tbody></table>'+
    '<div class="ro-dica" style="margin-top:6px">Clique num cliente para ver as rondas dele.</div>';
}
function detalhe(L){
  const d=RO.det;if(!d)return"";
  const cfg=DET[d.tipo];if(!cfg)return"";
  let titulo=cfg.t+(d.valor?": "+esc(d.valor):"");
  let corpo;
  if(d.tipo==="clientes")corpo=detalheClientes(L);
  else{
    let lista=cfg.lista(L,d.valor);
    if(d.op){
      if(d.tipo==="cliente")lista=lista.filter(d.op==="feitas"?R.feita:d.op==="naofeitas"?R.naoFeita:x=>x.sit==="estouro");
      else lista=lista.filter(x=>R.justificativa(x.sitocor)===d.op);
    }
    if(!cfg.ordemPropria)lista=lista.slice().reverse(); // mais recente primeiro
    const mostra=lista.slice(0,d.ver);
    titulo+=' <span class="ro-dica">'+fmtN(lista.length)+' ronda'+(lista.length===1?"":"s")+'</span>';
    corpo=(cfg.op?'<div class="ro-det-op">'+cfg.op.map(o=>'<button type="button" class="ro-chip'+(d.op===o[0]?" on":"")+'" data-ro="detop" data-v="'+esc(o[0])+'">'+o[1]+'</button>').join("")+'</div>':'')+
      (!lista.length?'<div class="nd">Nenhuma ronda aqui com o filtro do painel.</div>':
      '<div class="ro-rola"><table class="ro-tbl"><thead><tr>'+cfg.cols.map(c=>'<th'+(c==="dur"?' class="ro-num"':'')+'>'+COLS[c]+'</th>').join("")+'</tr></thead><tbody>'+
        mostra.map(x=>'<tr>'+cfg.cols.map(c=>celula(c,x)).join("")+'</tr>').join("")+'</tbody></table></div>'+
      (lista.length>mostra.length?'<button type="button" class="ro-link" data-ro="detmais">mostrar mais ('+fmtN(lista.length-mostra.length)+' restantes)</button>':''));
  }
  return'<div class="det-panel open ro-det" id="ro-det"><div class="det-hdr"><span class="det-title">'+titulo+'</span><button type="button" class="det-close" data-ro="detfecha" title="Fechar">✕</button></div><div class="det-body">'+corpo+'</div></div>';
}

/* ── desenho ── */
function card(cls,ic,rot,valor,sub,abre){
  const on=abre&&RO.det&&RO.det.tipo===abre&&!RO.det.valor;
  return'<div class="sk '+cls+' ro-card'+(abre?' clickable':'')+(on?' ro-on':'')+'"'+(abre?' data-ro="det" data-t="'+abre+'" role="button" tabindex="0" title="Clique para ver as rondas"':'')+'><div class="sk-top"><span class="sk-ic">'+ic+'</span></div><div class="sk-lbl">'+rot+'</div><div class="sk-v">'+valor+'</div><div class="sk-sub">'+sub+'</div></div>';
}
function statusLinha(tipo,nome){
  const r=rel(tipo);
  if(!r)return'<span class="ro-st ro-st-falta">'+nome+': ainda não importado</span>';
  return'<span class="ro-st'+(r.soLocal?' ro-st-local':'')+'"><b>'+nome+'</b>: '+(tipo==="analiticas"&&r.dados&&r.dados.length?"de "+dBr(r.de||r.dados[0].prog.slice(0,10))+" a "+dBr(r.ate||r.dados[r.dados.length-1].prog.slice(0,10))+" · ":"")+
    (r.soLocal?"só nesta tela":"importado "+quandoBr(r.importado_em)+(r.importado_por?" por "+esc(r.importado_por):""))+'</span>';
}
function tabelaContagem(titulo,tipo,lista,total,limite,chaveVer){
  const mostra=limite&&lista.length>limite&&!RO[chaveVer]?lista.slice(0,limite):lista;
  let h='<div class="ts ro-meia"><div class="th2"><div style="display:flex;align-items:center;gap:7px"><div class="chb"></div><span class="ct">'+titulo+'</span></div><span class="ro-dica">clique para ver as rondas</span></div>';
  if(!lista.length)return h+'<div class="nd">Nenhuma ocorrência com o filtro do painel.</div></div>';
  h+='<table class="ro-tbl"><thead><tr><th>'+(tipo==="submotivo"?"Submotivo":"Motivo")+'</th><th class="ro-num">Qtd.</th><th class="ro-num">%</th></tr></thead><tbody>'+
    mostra.map(x=>{const on=RO.det&&RO.det.tipo===tipo&&R.norm(RO.det.valor)===R.norm(x.nome);
      return'<tr class="ro-cli'+(on?' ro-lin-on':'')+'" data-ro="det" data-t="'+tipo+'" data-v="'+esc(x.nome)+'"><td>'+esc(x.nome)+'</td><td class="ro-num"><b>'+fmtN(x.n)+'</b></td><td class="ro-num">'+pctTxt(x.n,total)+'</td></tr>';}).join("")+'</tbody></table>';
  if(limite&&lista.length>limite)h+='<button type="button" class="ro-link" data-ro="ver" data-k="'+chaveVer+'">'+(RO[chaveVer]?"mostrar menos":"ver todos ("+lista.length+")")+'</button>';
  return h+'</div>';
}
function secaoCadastradas(){
  const r=rel("cadastradas");
  let h='<div class="vg-sec-lbl ro-sec-lbl"><span class="i">📍</span>Rondas Cadastradas</div>';
  if(!r||!r.dados||!r.dados.length)return h+'<div class="ts"><div class="nd">O relatório <b>Rondas Cadastradas</b> ainda não foi importado.</div></div>';
  const s=R.resumoCadastradas(r.dados);
  const cardCad=(cls,ic,rot,valor,sub)=>'<div class="sk '+cls+' ro-card clickable" data-ro="cadtodos" role="button" tabindex="0" title="Clique para abrir os pontos de todos os clientes"><div class="sk-top"><span class="sk-ic">'+ic+'</span></div><div class="sk-lbl">'+rot+'</div><div class="sk-v">'+valor+'</div><div class="sk-sub">'+sub+'</div></div>';
  h+='<div class="sec-kpis ro-kpis3">'+
    cardCad("sk-bl","🏢","Clientes com ronda",fmtN(s.totalClientes),"coluna NOMELOCAL")+
    cardCad("sk-gr","📍","Pontos de ronda cadastrados",fmtN(s.totalPontos),"coluna NOMEPONTO")+
    cardCad("sk-or","📊","Média de pontos por cliente",s.media.toLocaleString("pt-BR",{maximumFractionDigits:1}),"pontos cadastrados ÷ clientes")+'</div>';
  const todos=s.clientes.every(c=>RO.abertos.has(c.local));
  h+='<div class="ts" id="ro-cad-tbl"><div class="th2"><div style="display:flex;align-items:center;gap:7px"><div class="chb"></div><span class="ct">Pontos cadastrados por cliente</span></div><button type="button" class="ro-link" data-ro="cadtodos">'+(todos?"fechar todos":"abrir todos")+'</button></div>'+
    '<table class="ro-tbl"><thead><tr><th>Cliente (NOMELOCAL)</th><th class="ro-num">Pontos cadastrados</th><th>Pontos de ronda (NOMEPONTO)</th></tr></thead><tbody>'+
    s.clientes.map(c=>{const ab=RO.abertos.has(c.local);
      return'<tr class="ro-cli" data-ro="abre" data-c="'+esc(c.local)+'"><td><span class="ro-seta">'+(ab?"▾":"▸")+'</span> <b>'+esc(c.local)+'</b></td><td class="ro-num"><b>'+c.n+'</b></td><td class="ro-pts">'+
        (ab?'<ol>'+c.pontos.map(p=>'<li>'+esc(p)+'</li>').join("")+'</ol>':'<span class="ro-dica">'+esc(c.pontos.slice(0,2).join(" · "))+(c.n>2?" · …":"")+'</span>')+'</td></tr>';}).join("")+
    '<tr class="ro-tot"><td><b>Total</b></td><td class="ro-num"><b>'+fmtN(s.totalPontos)+'</b></td><td></td></tr></tbody></table></div>';
  return h;
}
function secaoAnaliticas(){
  const r=rel("analiticas");
  let h='<div class="vg-sec-lbl ro-sec-lbl"><span class="i">🚓</span>Rondas Analíticas</div>';
  if(!r||!r.dados||!r.dados.length)return h+'<div class="ts"><div class="nd">O relatório <b>Rondas Analíticas</b> ainda não foi importado.</div></div>';
  const todas=r.dados,f=filtroPainel();
  const L=R.filtrar(todas,f),s=R.resumoAnaliticas(L);
  const min=todas[0].prog.slice(0,10),max=todas[todas.length-1].prog.slice(0,10);
  h+='<div class="ro-filtro-info">🔎 Filtro do painel: <b>'+filtroTexto(f)+'</b> · '+fmtN(L.length)+' rondas programadas'+
    (f.de&&(f.ate<min||f.de>max)?' <span class="ro-st-falta">· o relatório vai de '+dBr(min)+' a '+dBr(max)+'</span>':'')+'</div>';
  if(!L.length)return h+'<div class="ts"><div class="nd">Nenhuma ronda no filtro do painel. O relatório importado vai de <b>'+dBr(min)+'</b> a <b>'+dBr(max)+'</b>: escolha esse período no topo (Semana, Mês ou Período).</div></div>';
  const pf=s.total?s.feitas/s.total:0;
  const onF=RO.det&&(RO.det.tipo==="feitas"||RO.det.tipo==="naofeitas");
  h+='<div class="sec-kpis ro-kpis">'+
    card("sk-bl","🏢","Clientes com ronda por turno",fmtN(s.clientes)+' <span class="ro-v-sub">cliente'+(s.clientes===1?"":"s")+'</span>',
      '<span class="ro-turnos"><span>☀️ Diurno <b>'+s.clientesDiurno+'</b></span><span>🌙 Noturno <b>'+s.clientesNoturno+'</b></span>'+(s.clientesAmbos?'<span>🔁 Nos dois turnos <b>'+s.clientesAmbos+'</b></span>':'')+'</span>'+
      (s.clientesAmbos?'<span class="ro-v-nota">O mesmo cliente conta nos dois turnos, por isso Diurno + Noturno passa do total.</span>':''),"clientes")+
    '<div class="sk sk-gr ro-card ro-feitas'+(onF?' ro-on':'')+'"><div class="sk-top"><span class="sk-ic">✅</span></div><div class="sk-lbl">Rondas feitas × não feitas</div>'+
      '<div class="ro-par"><div class="ro-par-b'+(RO.det&&RO.det.tipo==="feitas"?' on':'')+'" data-ro="det" data-t="feitas" role="button" tabindex="0" title="Ver as rondas feitas"><div class="sk-v ro-ok">'+fmtN(s.feitas)+'</div><div class="ro-par-l">feitas · '+pctTxt(s.feitas,s.total)+'</div></div>'+
      '<div class="ro-par-b'+(RO.det&&RO.det.tipo==="naofeitas"?' on':'')+'" data-ro="det" data-t="naofeitas" role="button" tabindex="0" title="Ver as rondas não feitas"><div class="sk-v ro-ruim">'+fmtN(s.naoFeitas)+'</div><div class="ro-par-l">não feitas · '+pctTxt(s.naoFeitas,s.total)+'</div></div></div>'+
      '<div class="ro-barra"><i style="width:'+(pf*100).toFixed(1)+'%"></i></div>'+
      '<div class="sk-sub">Feitas: '+fmtN(s.realizadas)+' realizadas · '+fmtN(s.concluidas)+' concluídas (execução) · '+fmtN(s.estouro)+' com estouro</div></div>'+
    card("sk-or","⏱️","Estouro de tempo",fmtN(s.estouro),'Justificadas <b>'+s.estouroJust.Justificada+'</b> · Pendentes <b>'+s.estouroJust.Pendente+'</b> · Sem justificativa <b>'+s.estouroJust["Sem justificativa"]+'</b>',"estouro")+
    card("sk-dkbl","⌛","Tempo médio da ronda",dur(s.tempoMedio),"do início ao fim, em "+fmtN(s.tempoAmostra)+" rondas feitas","tempo")+
    card("sk-re","📝","Justificativas",fmtN(s.totalPedem),'rondas não feitas e com estouro:<br>Justificada <b>'+s.pedemJust.Justificada+'</b> · Pendente <b>'+s.pedemJust.Pendente+'</b> · Sem justificativa <b>'+s.pedemJust["Sem justificativa"]+'</b>',"just")+
    '</div>';
  // o detalhe dos cards abre logo abaixo deles
  if(RO.det&&["clientes","feitas","naofeitas","estouro","tempo","just"].indexOf(RO.det.tipo)>=0)h+=detalhe(L);
  const comOc=s.motivos.reduce((a,x)=>a+x.n,0);
  h+='<div class="ro-duas">'+tabelaContagem("Motivo (MOTIVOOCORLOCAL)","motivo",s.motivos,comOc,0,"")+tabelaContagem("Submotivo (DESCRICAOOCORRENCIA)","submotivo",s.submotivos,comOc,12,"verSub")+'</div>';
  if(RO.det&&(RO.det.tipo==="motivo"||RO.det.tipo==="submotivo"))h+=detalhe(L);
  // por cliente
  h+='<div class="ts"><div class="th2"><div style="display:flex;align-items:center;gap:7px"><div class="chb"></div><span class="ct">Por cliente</span></div><span class="ro-dica">do que menos faz ronda para o que mais faz · clique para ver as rondas</span></div><div class="ro-rola">'+
    '<table class="ro-tbl"><thead><tr><th>Cliente</th><th>Turno</th><th>Área</th><th class="ro-num">Programadas</th><th class="ro-num">Feitas</th><th class="ro-num">Não feitas</th><th class="ro-num">% feitas</th><th class="ro-num">Estouro</th><th class="ro-num">Sem justif.</th><th class="ro-num">Tempo médio</th></tr></thead><tbody>'+
    s.porCliente.map(c=>{const cls=c.pct==null?"":c.pct<.5?"ro-ruim":c.pct<.85?"ro-medio":"ro-ok";const on=RO.det&&RO.det.tipo==="cliente"&&R.norm(RO.det.valor)===R.norm(c.cliente);
      return'<tr class="ro-cli'+(on?' ro-lin-on':'')+'" data-ro="det" data-t="cliente" data-v="'+esc(c.cliente)+'"><td><b>'+esc(c.cliente)+'</b></td><td>'+c.turnos.map(t=>t==="NOTURNO"?"🌙":"☀️").join(" ")+'</td><td class="ro-pq">'+esc(c.areas.join(", "))+'</td><td class="ro-num">'+fmtN(c.total)+'</td><td class="ro-num">'+fmtN(c.feitas)+'</td><td class="ro-num">'+fmtN(c.naoFeitas)+'</td><td class="ro-num '+cls+'"><b>'+pctTxt(c.feitas,c.total)+'</b></td><td class="ro-num">'+fmtN(c.estouro)+'</td><td class="ro-num">'+(c.semJust?'<b class="ro-ruim">'+c.semJust+'</b>':"0")+'</td><td class="ro-num">'+dur(c.tempoMedio)+'</td></tr>';}).join("")+
    '</tbody></table></div></div>';
  if(RO.det&&RO.det.tipo==="cliente")h+=detalhe(L);
  return h;
}

raiz.rondaRender=function(){
  const el=$("ronda-content");if(!el)return;
  if(!R){el.innerHTML='<div class="nd">As regras da Ronda não carregaram. Atualize a página.</div>';return;}
  if(RO.carregando&&!RO.dados){el.innerHTML='<div class="nd">Carregando as rondas…</div>';return;}
  if(RO.erro){el.innerHTML=RO.erro.status===403?'<div class="nd">🔒 A guia Ronda não está liberada para você.</div>':'<div class="nd">Não consegui carregar as rondas: '+esc(RO.erro.message)+'<br><button type="button" class="rh-btn rh-btn-sec" data-ro="recarregar" style="margin-top:12px">Tentar de novo</button></div>';return;}
  const d=RO.dados||{};
  let h='<div class="ro-topo"><div class="ro-sts">'+statusLinha("cadastradas","Rondas Cadastradas")+statusLinha("analiticas","Rondas Analíticas")+'</div>'+
    (d.podeImportar?'<div><input type="file" id="ro-arq" accept=".xlsx,.xls" multiple hidden onchange="rondaImportarArquivos(this)"><button type="button" class="rh-btn" id="ro-btn-imp" onclick="rondaImportarAbrir()">📥 Importar relatório</button></div>':'')+'</div>';
  if(d.semTabela)h+='<div class="ro-aviso">⚠️ A tabela das rondas ainda não existe no banco: o que for importado aparece só nesta tela. Para todos verem, rode <b>docs/ronda-banco.sql</b> no Supabase uma vez.</div>';
  h+=secaoAnaliticas()+secaoCadastradas();
  el.innerHTML=h;
};

// cliques (um ouvinte só, no container); Enter e espaço nos cards também abrem
function acao(a){
  const o=a.dataset.ro;
  if(o==="abre"){const c=a.dataset.c;RO.abertos.has(c)?RO.abertos.delete(c):RO.abertos.add(c);}
  else if(o==="cadtodos"){const r=rel("cadastradas");const s=r&&r.dados?R.resumoCadastradas(r.dados):{clientes:[]};const todos=s.clientes.every(c=>RO.abertos.has(c.local));
    RO.abertos=todos&&a.tagName==="BUTTON"?new Set():new Set(s.clientes.map(c=>c.local));raiz.rondaRender();const t=$("ro-cad-tbl");if(t&&t.scrollIntoView&&a.tagName!=="BUTTON")t.scrollIntoView({behavior:"smooth",block:"start"});return;}
  else if(o==="ver"){RO[a.dataset.k]=!RO[a.dataset.k];}
  else if(o==="det"){abrir(a.dataset.t,a.dataset.v);return;}
  else if(o==="detop"){if(RO.det){RO.det.op=a.dataset.v;RO.det.ver=100;}}
  else if(o==="detmais"){if(RO.det)RO.det.ver+=200;}
  else if(o==="detfecha"){RO.det=null;}
  else if(o==="recarregar"){RO.erro=null;raiz.rondaLoad(true);return;}
  else return;
  raiz.rondaRender();
}
function ligar(){
  const el=$("ronda-content");if(!el||el.dataset.roLigado)return;el.dataset.roLigado="1";
  el.addEventListener("click",ev=>{const a=ev.target.closest("[data-ro]");if(a&&a.tagName!=="SELECT"&&a.tagName!=="INPUT"){ev.stopPropagation();acao(a);}});
  el.addEventListener("keydown",ev=>{if(ev.key!=="Enter"&&ev.key!==" ")return;const a=ev.target.closest("[data-ro]");if(a&&a.getAttribute("role")==="button"){ev.preventDefault();acao(a);}});
}
if(typeof document!=="undefined"){if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",ligar);else ligar();}
raiz._rondaEstado=RO; // testes
raiz._rondaAcao=acao; // testes
})(typeof window!=="undefined"?window:globalThis);
