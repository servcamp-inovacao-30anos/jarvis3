/* Ponto de Decisão (coordenação): tela cheia aberta pelo botão ao lado da Black List do Feedback de Faltas.
   Fala com GET ?acao=pd, POST ?acao=pd_mover. Regras e permissão ficam no servidor (api/_pd_regras.js). */
let PD_D=null,PD_SEL=null,PD_F="";
const PD_ORDEM=["convocacao","acordo","concluido","alerta","desligado"];
const PD_ENT={sem_retorno:"Não respondeu as mensagens do SAC",feedback:"Faltou no monitoramento de 30 dias após o feedback"};
function pdBr(d){d=String(d||"").slice(0,10);return /^\d{4}-\d\d-\d\d$/.test(d)?d.slice(8)+"/"+d.slice(5,7)+"/"+d.slice(0,4):(d||"");}
function pdBotao(){return LIG_PODE_BAIXAR?'<button type="button" class="pd-btn" onclick="ligPD()" aria-label="Ponto de Decisão: casos que o SAC não resolveu"><b>PONTO DE</b> <em>DECISÃO</em></button>':"";}
// a tela é a Mesa de campo (assets/ligacoes/pd/campo.html), com os dados reais; abre por cima do Feedback de Faltas
function ligPD(){
  if(document.getElementById("lig-pd"))return;
  const ov=document.createElement("div");ov.id="lig-pd";ov.className="fb-ov pd-ov";ov.setAttribute("role","dialog");ov.setAttribute("aria-modal","true");ov.setAttribute("aria-label","Ponto de Decisão");
  ov.innerHTML='<iframe class="pd-frame" src="/assets/ligacoes/pd/campo.html?v=2" title="Ponto de Decisão"></iframe><button type="button" class="pd-x pd-xf" onclick="fbFechar(&quot;lig-pd&quot;)" aria-label="Fechar o Ponto de Decisão">×</button>';
  document.body.appendChild(ov);
}
/* atalho do card "Não responderam": abre um caso em Novos casos (POST pd_mover com re e nome) */
function ligPDEnviar(i){
  const g=LIG_VIEW_VG[i];if(!g)return;
  fbConfirm({titulo:"Enviar ao Ponto de Decisão?",ok:"Enviar",texto:"<b>"+_esc(g.nome)+"</b> entra em <b>Novos casos</b> e sai da fila de mensagens do SAC. A coordenação decide o próximo passo."})
    .then(ok=>{if(ok)ligApi("/api/ligacoes?acao=pd_mover","POST",{re:g.re,nome:g.nome,para:"novos",motivo:"Enviado pela coordenação pelo card Não responderam"})
      .then(()=>{fbToast(g.nome+" foi para o Ponto de Decisão.");ligLoad();}).catch(e=>fbToast(e.message||"Não consegui enviar.","err"));});
}
function pdCarrega(msg){
  return ligApi("/api/ligacoes?acao=pd").then(j=>{PD_D=j;if(PD_SEL){const c=PD_SEL.chave;PD_SEL=pdTodos().find(p=>p.chave===c)||null;}if(!PD_SEL)PD_SEL=(PD_D.pessoas.slice().sort(pdPri)[0])||null;pdDesenha();if(msg)fbToast(msg);})
    .catch(e=>{const b=document.getElementById("pd-corpo");if(b)b.innerHTML='<p class="pd-vazio">'+_esc(e.message||"Não consegui abrir o Ponto de Decisão.")+"</p>";});
}
const pdTodos=()=>(PD_D?PD_D.pessoas.concat(PD_D.experiencia||[]):[]);
const pdPri=(a,b)=>(b.pedidos||[]).length-(a.pedidos||[]).length;
function pdDesenha(){
  const b=document.getElementById("pd-corpo");if(!b||!PD_D)return;
  const P=PD_D.pessoas,E=PD_D.etapas,exp=PD_D.experiencia||[],n=k=>P.filter(p=>p.etapa===k).length;
  const lista=P.filter(p=>!PD_F||p.etapa===PD_F).sort(pdPri);
  b.innerHTML='<div class="pd-kpis">'+PD_ORDEM.map(k=>'<button type="button" class="pd-kpi'+(PD_F===k?" on":"")+'" onclick="pdFiltra(\''+k+'\')"><small>'+_esc(E[k])+'</small><b>'+n(k)+'</b><span>'+P.filter(p=>p.etapa===k&&(p.pedidos||[]).length).length+' pedem decisão</span></button>').join("")+'</div>'
    +'<div class="pd-grade"><aside class="pd-fila"><h3>'+(PD_F?_esc(E[PD_F]):"Todos os casos")+' · '+lista.length+'</h3>'+(lista.length?lista.map(pdLinhaFila).join(""):'<p class="pd-vazio">Nenhum caso aqui.</p>')
    +(exp.length&&!PD_F?'<h3 class="pd-h-exp">Em experiência · '+exp.length+'</h3>'+exp.map(pdLinhaFila).join(""):"")+'</aside>'
    +'<section class="pd-mapa">'+PD_ORDEM.map(k=>'<div class="pd-col"><h4>'+_esc(E[k])+' <i>'+n(k)+'</i></h4>'+P.filter(p=>p.etapa===k).sort(pdPri).map(p=>'<button type="button" class="pd-card'+(PD_SEL&&PD_SEL.chave===p.chave?" on":"")+((p.pedidos||[]).length?" ped":"")+'" onclick="pdSel(\''+_esc(p.chave)+'\')"><b>'+_esc(p.nome)+'</b><small>'+_esc((p.pedidos||[])[0]||"Sem pendência")+"</small></button>").join("")+"</div>").join("")+'</section>'
    +'<aside class="pd-ficha" id="pd-ficha">'+pdFicha()+"</aside></div>";
  const f=b.querySelector(".pd-form");if(f)pdCampos(f);
}
function pdLinhaFila(p){return'<button type="button" class="pd-it'+(PD_SEL&&PD_SEL.chave===p.chave?" on":"")+((p.pedidos||[]).length?" ped":"")+'" onclick="pdSel(\''+_esc(p.chave)+'\')"><b>'+_esc(p.nome)+'</b><small>'+_esc((p.pedidos||[])[0]||(p.etapa?PD_D.etapas[p.etapa]:"Em experiência: faltam "+((p.experiencia||{}).faltam)+" dias"))+"</small></button>";}
function pdFiltra(k){PD_F=PD_F===k?"":k;pdDesenha();}
function pdSel(c){PD_SEL=pdTodos().find(p=>p.chave===c)||null;pdDesenha();}
function pdFicha(){
  const p=PD_SEL;if(!p)return'<p class="pd-vazio">Escolha um caso.</p>';
  const x=p.experiencia,E=PD_D.etapas;
  let h='<h3>'+_esc(p.nome)+'</h3><p class="pd-sub">RE '+_esc(p.re||"")+(p.etapa?" · "+_esc(E[p.etapa])+" desde "+pdBr(p.desde):" · em experiência")+"</p>";
  if(p.entrada)h+='<p class="pd-porta"><small>Entrou por</small>'+_esc(PD_ENT[p.entrada.porta]||(PD_D.portas||{})[p.entrada.porta]||p.entrada.porta||"")+"</p>";
  if(x)h+='<p class="pd-exp"><small>Experiência</small>Admissão '+pdBr(x.admissao)+" · dia "+x.dia+" de 90 · decidir até "+pdBr(x.proximo)+" (faltam "+x.faltam+" dias)</p>";
  if(p.motivo)h+='<p class="pd-mot">'+_esc(p.motivo)+"</p>";
  if((p.pedidos||[]).length)h+='<ul class="pd-ped">'+p.pedidos.map(t=>"<li>"+_esc(t)+"</li>").join("")+"</ul>";
  const f=p.faltas_no_caso||p.faltas||[];if(f.length)h+='<p class="pd-sub">Faltas sem justificativa: '+f.map(pdBr).join(", ")+"</p>";
  h+=pdForm(p);
  if((p.linha||[]).length)h+='<h4>Histórico</h4><ul class="pd-lin">'+p.linha.map(l=>"<li><b>"+pdBr(l.em)+"</b> "+_esc((l.tipo==="etapa"?"→ "+(E[l.para]||l.para)+": ":"")+(l.texto||""))+"</li>").join("")+"</ul>";
  return h;
}
function pdForm(p){
  const E=PD_D.etapas,ops=(p.etapa?Object.keys(E).filter(k=>k!==p.etapa):["alerta","desligado","blacklist"]);
  return'<form class="pd-form" onsubmit="return pdMover(event)"><h4>Mover para…</h4><label>Etapa<select name="para" onchange="pdCampos(this.form)">'+ops.map(k=>'<option value="'+k+'">'+_esc(E[k])+"</option>").join("")+'</select></label>'
    +'<label data-c="acordo">O que foi combinado<textarea name="combinado" rows="2"></textarea></label><label data-c="acordo">Prazo do acordo<input type="date" name="prazo"></label>'
    +'<label data-c="alerta">Revisar o alerta em<input type="date" name="revisao"></label><label data-c="desligado" class="pd-ck"><input type="checkbox" name="nao_recontratar"> Não recontratar</label>'
    +'<label>Motivo (mínimo 10 letras)<textarea name="motivo" rows="3" required minlength="10"></textarea></label><button class="pd-ok" type="submit">Confirmar</button></form>';
}
function pdCampos(f){f.querySelectorAll("[data-c]").forEach(l=>{l.hidden=l.dataset.c!==f.para.value;});}
function pdMover(ev){
  ev.preventDefault();const f=ev.target,p=PD_SEL,d=new FormData(f),b={para:d.get("para"),motivo:d.get("motivo")};
  if(p.etapa)b.chave=p.chave;else{b.re=p.re;b.nome=p.nome;}
  if(b.para==="acordo"){b.combinado=d.get("combinado");b.prazo=d.get("prazo");}
  if(b.para==="alerta")b.revisao=d.get("revisao");
  if(b.para==="desligado")b.nao_recontratar=!!d.get("nao_recontratar");
  ligApi("/api/ligacoes?acao=pd_mover","POST",b).then(()=>pdCarrega("Movido para "+PD_D.etapas[b.para]+".")).catch(e=>fbToast(e.message||"Não consegui mover.","err"));
  return false;
}

/* Avisos para a Jussilene pelo WhatsApp do SAC. O servidor só diz quais estão pendentes (GET pd → avisos_pendentes);
   quem manda é o programa do WhatsApp deste computador (waLocal, o mesmo dos envios do SAC). Com o computador ou o WhatsApp
   desligados o aviso espera; depois de enviar, pd_aviso_enviado registra e ele não volta. */
const PD_AVISO_NUMERO="5519981661320";
let PD_AVISANDO=false;
async function pdAvisar(){
  if(PD_AVISANDO||!LIG_PODE_BAIXAR)return;
  PD_AVISANDO=true;
  try{
    const lista=((await ligApi("/api/ligacoes?acao=pd")).avisos_pendentes)||[];
    if(!lista.length)return;
    const z=await waStatus();
    if(!(z&&z.ok&&z.state==="open"))return;
    for(const a of lista){
      const r=await waLocal("POST","/send",{numero:PD_AVISO_NUMERO,texto:a.texto},90000);
      if(!(r.ok&&r.json&&r.json.ok))break;
      await ligApi("/api/ligacoes?acao=pd_aviso_enviado","POST",{id:a.id});
    }
  }catch(e){}finally{PD_AVISANDO=false;}
}
setTimeout(pdAvisar,15000);setInterval(pdAvisar,300000);
