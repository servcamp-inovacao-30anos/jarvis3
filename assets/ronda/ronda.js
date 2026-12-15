/* Guia Ronda — os relatórios do sistema de rondas (Rondas Cadastradas e Rondas Analíticas).
   Fica fora do index.html porque ele já está no limite de tamanho. As contas estão em assets/ronda/ronda-regras.js
   (window.RondaRegras), as mesmas que o servidor (api/_ronda.js, /api/rh?modulo=ronda) usa para conferir.
   • 📥 Importar relatório: escolhe um ou os dois arquivos; o tipo é reconhecido pelas colunas. Cada importação
     substitui o relatório do mesmo tipo para todo mundo. Só administrador ou quem foi liberado em
     Configurações › 👁️ Guias › ✏️ Pode editar › Ronda (quem barra é o servidor).
   • Enquanto a tabela não existir no banco (docs/ronda-banco.sql), o que foi importado fica só nesta tela. */
(function(raiz){
"use strict";
const R=raiz.RondaRegras;
const RO={dados:null,carregando:false,erro:null,local:{},f:{de:"",ate:"",turno:"",area:"",cliente:""},abertos:new Set(),just:"Sem justificativa",verSub:false,verLista:100,ger:0};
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

/* ── desenho ── */
function card(cls,ic,rot,valor,sub,extra){
  return'<div class="sk '+cls+' ro-card"'+(extra||"")+'><div class="sk-top"><span class="sk-ic">'+ic+'</span></div><div class="sk-lbl">'+rot+'</div><div class="sk-v">'+valor+'</div><div class="sk-sub">'+sub+'</div></div>';
}
function statusLinha(tipo,nome){
  const r=rel(tipo);
  if(!r)return'<span class="ro-st ro-st-falta">'+nome+': ainda não importado</span>';
  return'<span class="ro-st'+(r.soLocal?' ro-st-local':'')+'"><b>'+nome+'</b>: '+(tipo==="analiticas"&&r.dados&&r.dados.length?"de "+dBr(r.de||r.dados[0].prog.slice(0,10))+" a "+dBr(r.ate||r.dados[r.dados.length-1].prog.slice(0,10))+" · ":"")+
    (r.soLocal?"só nesta tela":"importado "+quandoBr(r.importado_em)+(r.importado_por?" por "+esc(r.importado_por):""))+'</span>';
}
function tabelaContagem(titulo,lista,total,limite,chaveVer){
  const mostra=limite&&lista.length>limite&&!RO[chaveVer]?lista.slice(0,limite):lista;
  let h='<div class="ts ro-meia"><div class="th2"><div style="display:flex;align-items:center;gap:7px"><div class="chb"></div><span class="ct">'+titulo+'</span></div></div>';
  if(!lista.length)return h+'<div class="nd">Nenhuma ocorrência com esses filtros.</div></div>';
  h+='<table class="ro-tbl"><thead><tr><th>'+(titulo.indexOf("Sub")===0?"Submotivo":"Motivo")+'</th><th class="ro-num">Qtd.</th><th class="ro-num">%</th></tr></thead><tbody>'+
    mostra.map(x=>'<tr><td>'+esc(x.nome)+'</td><td class="ro-num"><b>'+fmtN(x.n)+'</b></td><td class="ro-num">'+pctTxt(x.n,total)+'</td></tr>').join("")+'</tbody></table>';
  if(limite&&lista.length>limite)h+='<button type="button" class="ro-link" data-ro="ver" data-k="'+chaveVer+'">'+(RO[chaveVer]?"mostrar menos":"ver todos ("+lista.length+")")+'</button>';
  return h+'</div>';
}
function secaoCadastradas(){
  const r=rel("cadastradas");
  let h='<div class="vg-sec-lbl ro-sec-lbl"><span class="i">📍</span>Rondas Cadastradas</div>';
  if(!r||!r.dados||!r.dados.length)return h+'<div class="ts"><div class="nd">O relatório <b>Rondas Cadastradas</b> ainda não foi importado.</div></div>';
  const s=R.resumoCadastradas(r.dados);
  h+='<div class="sec-kpis ro-kpis3">'+
    card("sk-bl","🏢","Clientes com ronda",fmtN(s.totalClientes),"coluna NOMELOCAL")+
    card("sk-gr","📍","Pontos de ronda cadastrados",fmtN(s.totalPontos),"coluna NOMEPONTO")+
    card("sk-or","📊","Média de pontos por cliente",s.media.toLocaleString("pt-BR",{maximumFractionDigits:1}),"pontos cadastrados ÷ clientes")+'</div>';
  h+='<div class="ts"><div class="th2"><div style="display:flex;align-items:center;gap:7px"><div class="chb"></div><span class="ct">Pontos cadastrados por cliente</span></div><span class="ro-dica">clique no cliente para ver os pontos</span></div>'+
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
  const todas=r.dados,f=RO.f;
  const areas=[...new Set(todas.map(x=>x.area).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
  const clientes=[...new Set(todas.map(x=>x.cliente))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
  const min=todas[0].prog.slice(0,10),max=todas[todas.length-1].prog.slice(0,10);
  const L=R.filtrar(todas,f),s=R.resumoAnaliticas(L);
  const sel=(id,ops,v)=>'<select class="ro-sel" id="'+id+'" data-ro="filtro" data-k="'+id.slice(3)+'"><option value="">'+ops[0]+'</option>'+ops[1].map(o=>'<option value="'+esc(o[0])+'"'+(v===o[0]?" selected":"")+'>'+esc(o[1])+'</option>').join("")+'</select>';
  const algum=f.de||f.ate||f.turno||f.area||f.cliente;
  h+='<div class="ro-filtros">'+
    '<label>De <input type="date" class="ro-sel" id="ro-de" data-ro="filtro" data-k="de" min="'+min+'" max="'+max+'" value="'+esc(f.de)+'"></label>'+
    '<label>Até <input type="date" class="ro-sel" id="ro-ate" data-ro="filtro" data-k="ate" min="'+min+'" max="'+max+'" value="'+esc(f.ate)+'"></label>'+
    sel("ro-turno",["Todos os turnos",[["DIURNO","☀️ Diurno"],["NOTURNO","🌙 Noturno"]]],f.turno)+
    sel("ro-area",["Todas as áreas",areas.map(a=>[a,a])],f.area)+
    sel("ro-cliente",["Todos os clientes",clientes.map(c=>[c,c])],f.cliente)+
    (algum?'<button type="button" class="ro-link" data-ro="limpar">limpar filtros</button>':'')+
    '<span class="ro-dica">'+fmtN(L.length)+' rondas programadas'+(algum?' no filtro':'')+'</span></div>';
  if(!L.length)return h+'<div class="ts"><div class="nd">Nenhuma ronda com esses filtros.</div></div>';
  const pf=s.total?s.feitas/s.total:0;
  h+='<div class="sec-kpis ro-kpis">'+
    card("sk-bl","🏢","Clientes com ronda por turno",fmtN(s.clientes),'<span class="ro-turnos"><span>☀️ Diurno <b>'+s.clientesDiurno+'</b></span><span>🌙 Noturno <b>'+s.clientesNoturno+'</b></span></span>')+
    '<div class="sk sk-gr ro-card ro-feitas"><div class="sk-top"><span class="sk-ic">✅</span></div><div class="sk-lbl">Rondas feitas × não feitas</div>'+
      '<div class="ro-par"><div><div class="sk-v ro-ok">'+fmtN(s.feitas)+'</div><div class="ro-par-l">feitas · '+pctTxt(s.feitas,s.total)+'</div></div><div><div class="sk-v ro-ruim">'+fmtN(s.naoFeitas)+'</div><div class="ro-par-l">não feitas · '+pctTxt(s.naoFeitas,s.total)+'</div></div></div>'+
      '<div class="ro-barra"><i style="width:'+(pf*100).toFixed(1)+'%"></i></div>'+
      '<div class="sk-sub">Feitas: '+fmtN(s.realizadas)+' realizadas · '+fmtN(s.concluidas)+' concluídas (execução) · '+fmtN(s.estouro)+' com estouro</div></div>'+
    card("sk-or","⏱️","Estouro de tempo",fmtN(s.estouro),'Justificadas <b>'+s.estouroJust.Justificada+'</b> · Pendentes <b>'+s.estouroJust.Pendente+'</b> · Sem justificativa <b>'+s.estouroJust["Sem justificativa"]+'</b>')+
    card("sk-dkbl","⌛","Tempo médio da ronda",dur(s.tempoMedio),"do início ao fim, em "+fmtN(s.tempoAmostra)+" rondas feitas")+
    card("sk-re","📝","Justificativas",fmtN(s.totalPedem),'rondas não feitas e com estouro:<br>Justificada <b>'+s.pedemJust.Justificada+'</b> · Pendente <b>'+s.pedemJust.Pendente+'</b> · Sem justificativa <b>'+s.pedemJust["Sem justificativa"]+'</b>')+
    '</div>';
  const comOc=s.motivos.reduce((a,x)=>a+x.n,0);
  h+='<div class="ro-duas">'+tabelaContagem("Motivo (MOTIVOOCORLOCAL)",s.motivos,comOc,0,"")+tabelaContagem("Submotivo (DESCRICAOOCORRENCIA)",s.submotivos,comOc,12,"verSub")+'</div>';
  // por cliente
  h+='<div class="ts"><div class="th2"><div style="display:flex;align-items:center;gap:7px"><div class="chb"></div><span class="ct">Por cliente</span></div><span class="ro-dica">ordenado do que menos faz ronda para o que mais faz</span></div><div class="ro-rola">'+
    '<table class="ro-tbl"><thead><tr><th>Cliente</th><th>Turno</th><th>Área</th><th class="ro-num">Programadas</th><th class="ro-num">Feitas</th><th class="ro-num">Não feitas</th><th class="ro-num">% feitas</th><th class="ro-num">Estouro</th><th class="ro-num">Sem justif.</th><th class="ro-num">Tempo médio</th></tr></thead><tbody>'+
    s.porCliente.map(c=>{const cls=c.pct==null?"":c.pct<.5?"ro-ruim":c.pct<.85?"ro-medio":"ro-ok";
      return'<tr><td><b>'+esc(c.cliente)+'</b></td><td>'+c.turnos.map(t=>t==="NOTURNO"?"🌙":"☀️").join(" ")+'</td><td class="ro-pq">'+esc(c.areas.join(", "))+'</td><td class="ro-num">'+fmtN(c.total)+'</td><td class="ro-num">'+fmtN(c.feitas)+'</td><td class="ro-num">'+fmtN(c.naoFeitas)+'</td><td class="ro-num '+cls+'"><b>'+pctTxt(c.feitas,c.total)+'</b></td><td class="ro-num">'+fmtN(c.estouro)+'</td><td class="ro-num">'+(c.semJust?'<b class="ro-ruim">'+c.semJust+'</b>':"0")+'</td><td class="ro-num">'+dur(c.tempoMedio)+'</td></tr>';}).join("")+
    '</tbody></table></div></div>';
  // rondas que pedem justificativa
  const pedem=L.filter(R.pedeJustificativa).filter(x=>!RO.just||R.justificativa(x.sitocor)===RO.just).slice().reverse();
  const mostra=pedem.slice(0,RO.verLista);
  h+='<div class="ts"><div class="th2"><div style="display:flex;align-items:center;gap:7px"><div class="chb"></div><span class="ct">Rondas não feitas e com estouro</span><span class="ro-dica">'+fmtN(pedem.length)+'</span></div>'+
    '<select class="ro-sel" data-ro="just">'+[["","Todas"],["Sem justificativa","Sem justificativa"],["Pendente","Pendentes"],["Justificada","Justificadas"]].map(o=>'<option value="'+o[0]+'"'+(RO.just===o[0]?" selected":"")+'>'+o[1]+'</option>').join("")+'</select></div>';
  if(!pedem.length)h+='<div class="nd">Nenhuma ronda nessa situação.</div>';
  else{
    h+='<div class="ro-rola"><table class="ro-tbl"><thead><tr><th>Programada</th><th>Cliente</th><th>Ronda</th><th>Turno</th><th>Situação</th><th>Justificativa</th><th>Motivo</th><th>Submotivo</th><th>Vigilante</th></tr></thead><tbody>'+
      mostra.map(x=>{const j=R.justificativa(x.sitocor);
        return'<tr><td class="ro-nw">'+dhBr(x.prog)+'</td><td>'+esc(x.cliente)+'</td><td class="ro-pq">'+esc(x.nome)+'</td><td>'+(x.turno==="NOTURNO"?"🌙":"☀️")+'</td><td><span class="ro-tag ro-t-'+x.sit+'">'+R.SIT_NOME[x.sit]+'</span></td><td><span class="ro-tag ro-j-'+(j==="Justificada"?"ok":j==="Pendente"?"pend":"sem")+'">'+j+'</span></td><td class="ro-pq">'+esc(x.motivo||"—")+'</td><td class="ro-pq">'+esc(x.desc||"—")+'</td><td class="ro-pq">'+esc(x.func||"—")+'</td></tr>';}).join("")+
      '</tbody></table></div>';
    if(pedem.length>mostra.length)h+='<button type="button" class="ro-link" data-ro="mais">mostrar mais ('+fmtN(pedem.length-mostra.length)+' restantes)</button>';
  }
  return h+'</div>';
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

// cliques e filtros (um ouvinte só, no container)
function ligar(){
  const el=$("ronda-content");if(!el||el.dataset.roLigado)return;el.dataset.roLigado="1";
  el.addEventListener("click",ev=>{
    const a=ev.target.closest("[data-ro]");if(!a||a.tagName==="SELECT"||a.tagName==="INPUT")return;
    const o=a.dataset.ro;
    if(o==="abre"){const c=a.dataset.c;RO.abertos.has(c)?RO.abertos.delete(c):RO.abertos.add(c);}
    else if(o==="ver"){RO[a.dataset.k]=!RO[a.dataset.k];}
    else if(o==="mais"){RO.verLista+=200;}
    else if(o==="limpar"){RO.f={de:"",ate:"",turno:"",area:"",cliente:""};RO.verLista=100;}
    else if(o==="recarregar"){RO.erro=null;raiz.rondaLoad(true);return;}
    else return;
    raiz.rondaRender();
  });
  el.addEventListener("change",ev=>{
    const a=ev.target;if(!a.dataset||!a.dataset.ro)return;
    if(a.dataset.ro==="filtro"){RO.f[a.dataset.k]=a.value||"";RO.verLista=100;}
    else if(a.dataset.ro==="just"){RO.just=a.value;RO.verLista=100;}
    else return;
    raiz.rondaRender();
  });
}
if(typeof document!=="undefined"){if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",ligar);else ligar();}
raiz._rondaEstado=RO; // testes
})(typeof window!=="undefined"?window:globalThis);
