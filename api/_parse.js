// api/_parse.js — leitura da planilha do lado do SERVIDOR.
//
// Prefixo "_" → não vira rota na Vercel (não conta no limite de 12 funções).
//
// Estas funções eram exclusivas do navegador, dentro do index.html. Enquanto
// viviam lá, importar dados exigia uma PESSOA com a tela aberta clicando em
// "Novo arquivo Excel" — nenhuma automação era possível, por construção.
// Foram copiadas para cá SEM alteração de regra: o resultado de um mesmo
// arquivo é idêntico ao do navegador, para que as duas portas de entrada
// (upload manual e robô) nunca divirjam.
//
// Ao mexer nas regras de leitura, altere NOS DOIS lugares — index.html e aqui.

const XLSX = require("xlsx");

// Constantes que vivem noutro ponto do index.html (linhas 3004 e 3106) e que o
// parser consome. Copiadas com o mesmo conteúdo — se mudarem lá, mude aqui.
const RT_INDISP=new Set(["INSS","ABANDONO","FALTA","FOLGA","SUSPENSAO","SUSPENSÃO","FERIAS"]);
const CK_MODELOS=new Set(["LIMPEZA","PORTARIA","VISITA DE ROTEIRO"]);

function isoDate(v){
  if(v===null||v===undefined||v==="")return null;
  if(v instanceof Date){
    const y=v.getFullYear(),m=String(v.getMonth()+1).padStart(2,"0"),d=String(v.getDate()).padStart(2,"0");
    return `${y}-${m}-${d}`;
  }
  if(typeof v==="number"){
    try{const d=XLSX.SSF.parse_date_code(v);if(d)return `${d.y}-${String(d.m).padStart(2,"0")}-${String(d.d).padStart(2,"0")}`;}catch(e){}
  }
  const s=String(v).trim();
  if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);
  const p=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if(p){const yr=p[3].length===2?"20"+p[3]:p[3];return yr+"-"+String(p[1]).padStart(2,"0")+"-"+String(p[2]).padStart(2,"0");}
  const p2=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  return s;
}
/* Horário da vaga (entrada–saída), como vem da planilha do SAR2G: data com hora, número do Excel ou texto.
   Lê pelos componentes locais (é como o Excel mostra) e arredonda os segundos que a biblioteca deixa. */
function fmHoraDe(v){
  if(v==null||v==="")return"";
  let min=null;
  if(v instanceof Date){if(isNaN(v))return"";min=Math.round((v.getHours()*3600+v.getMinutes()*60+v.getSeconds())/60);}
  else if(typeof v==="number"){min=Math.round((v-Math.floor(v))*1440);}
  else{const m=String(v).trim().match(/^(\d{1,2})[:h](\d{2})/);if(m)min=parseInt(m[1],10)*60+parseInt(m[2],10);}
  if(min==null||min<0)return"";
  min=min%1440;
  return String(Math.floor(min/60)).padStart(2,"0")+":"+String(min%60).padStart(2,"0");
}
function fmHorarioDe(ent,sai){const a=fmHoraDe(ent),b=fmHoraDe(sai);return a&&b?a+"–"+b:"";}
/*fim fmHorarioDe*/
function turnoFromEscala(esc,hrEntrada){
  const e=String(esc||"").toUpperCase();
  if(!e.includes("12X36"))return"DIURNO";
  // 12X36: noturno somente se entrada >= 18:00
  if(hrEntrada!=null){
    let h=null;
    if(typeof hrEntrada==="number"){
      // Excel serial fraction: 0.75 = 18:00
      h=hrEntrada*24;
    }else{
      const m=String(hrEntrada).match(/(\d{1,2})[:\h](\d{2})/);
      if(m)h=parseInt(m[1],10)+parseInt(m[2],10)/60;
    }
    if(h!=null)return h>=18?"NOTURNO":"DIURNO";
  }
  return"NOTURNO"; // sem hora, mantém noturno como fallback conservador
}
function normTxt(v){
  return String(v||"").trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
}
// Horario de uma celula de ponto -> "HH:MM", ou "AAAA-MM-DDTHH:MM" quando a
// celula tambem traz a data. A hora sai do texto formatado (o que o Excel
// mostra): com cellDates:true, reconstrui-la do objeto Date pode errar por
// segundos, por causa do fuso historico das datas-base de 1899.
function horaDaCelula(v,txt){
  const p2=n=>String(n).padStart(2,"0");
  let hm="",dia="";
  const t=String(txt==null?"":txt).trim();
  const m=t.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?$/i);
  if(m){
    let h=Number(m[1]);const ap=(m[3]||"").toUpperCase();
    if(ap==="PM"&&h<12)h+=12;if(ap==="AM"&&h===12)h=0;
    if(h<24)hm=p2(h)+":"+m[2];
  }
  if(typeof v==="number"&&isFinite(v)&&v>=0){
    const tot=Math.round(v*1440),dias=Math.floor(tot/1440),min=tot-dias*1440;
    if(!hm)hm=p2(Math.floor(min/60))+":"+p2(min%60);
    if(v>=1){try{const d=XLSX.SSF.parse_date_code(dias);if(d)dia=d.y+"-"+p2(d.m)+"-"+p2(d.d);}catch(e){}}
  }else if(v instanceof Date&&!isNaN(v.getTime())){
    const r=new Date(Math.round(v.getTime()/60000)*60000);
    if(!hm)hm=p2(r.getHours())+":"+p2(r.getMinutes());
    if(v.getFullYear()>=1900)dia=v.getFullYear()+"-"+p2(v.getMonth()+1)+"-"+p2(v.getDate());
  }else{
    const iso=t.match(/^(\d{4}-\d{2}-\d{2})/);if(iso)dia=iso[1];
  }
  return hm?(dia?dia+"T"+hm:hm):"";
}
function findSheet(wb,name){
  const target=normTxt(name);
  for(const n of wb.SheetNames){if(normTxt(n)===target)return wb.Sheets[n];}
  return null;
}
function sheetRows(ws){
  if(!ws)return{idx:{},body:[]};
  const rows=XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:null});
  if(!rows.length)return{idx:{},body:[]};
  const hdr=rows[0];
  const idx={};
  hdr.forEach((h,i)=>{if(h!==null&&h!==undefined)idx[String(h).trim()]=i;});
  return{idx,body:rows.slice(1)};
}
// Normalizacao de nome usada para casar pessoas pelo nome (ativosNomeMap). O
// monitoramento de ponto reusa esta mesma funcao: duas normalizacoes diferentes
// fariam o mesmo nome casar num lugar e nao no outro.
function normNome(v){
  return String(v==null?"":v).trim().toUpperCase().replace(/\s+/g," ");
}
// Uma linha da aba DISCIPLINA (ou do relatorio de ocorrencias do SAR2G) -> ocorrencia que explica a ausencia, ou null.
// g(coluna) devolve o valor da coluna na linha. Medida disciplinar (advertencia, suspensao) e ocorrencia de
// COD: A atestado/abono medico, J justificada, L abono legal (obito, casamento...), AF afastamento ou
// licenca (INSS, doenca, acidente...). Atraso, saida antecipada e declaracao de horas tambem contam (PARCIAL:
// cobrem so parte do dia, mas quem apresentou a declaracao nao esta em falta injustificada naquele dia).
// So o que o SAR2G marca como INJUSTIFICADO fica de fora.
// Cancelada tambem sai (com a FASE), para quem guardou a ocorrencia saber que ela caiu.
function ocorrenciaDaLinha(g){
  const desc=String(g("DESCRICAO")||"").toUpperCase();
  if((desc+" "+String(g("PUNICAO")||"").toUpperCase()).search(/SUSPEN|ADVER/)>=0)return null;
  const tpa=String(g("TPABONO")||"").toUpperCase();
  const parcial=/ATRASO|SA[I\u00cd]DA|DECLARA[C\u00c7]/.test(desc);
  const afast=!parcial&&/AFAST|LICEN|DOEN[C\u00c7]A/.test(desc);
  const cod=afast?"AF":(tpa.indexOf("INJUST")>=0?"":(tpa.indexOf("DICO")>=0?"A":(tpa.indexOf("JUSTIF")>=0?"J":(tpa.indexOf("LEGAL")>=0?"L":((/TREINAMENTO|ALINHAMENTO/.test(desc)||parcial)?"J":"")))));
  const re=String(g("RE")||"").trim();
  const ini=afast?(isoDate(g("DTINICIOAFASTAMENTO"))||isoDate(g("DTINICIOOCORRENCIA"))):isoDate(g("DTINICIOOCORRENCIA"));
  let fim=afast?isoDate(g("DTFIMAFASTAMENTO")):(isoDate(g("DTFIMOCORRENCIA"))||ini);
  if(!cod||!re||!ini)return null;
  // o SAR2G grava o fim um dia antes do inicio enquanto o afastamento esta aberto
  if(fim&&fim<ini)fim=afast?null:ini;
  return{RE:re,NOME:g("NOME")||"",COD:cod,INI:ini,FIM:fim||null,PARCIAL:parcial,FASE:String(g("FASEATUAL")||""),DESC:desc.slice(0,60),HIST:String(g("HISTDISCIPLINAR")||"").trim()};
}
function buildDataFromWorkbook(wb){
  const data={};
  // Linha "vazia" nao e so array sem itens: uma linha do Excel que tem apenas
  // formatacao vira um array CHEIO DE null, com length > 0. O filtro antigo
  // (r && r.length) deixava essas passarem, e elas viravam registros com todos
  // os campos em branco - foi assim que "Sem Alocacao" contou 31 quando havia
  // 12 pessoas de verdade. Aqui a linha so entra se tiver ALGUM conteudo.
  const _linhaVazia=r=>!r||!r.length||r.every(c=>c===null||c===undefined||String(c).trim()==="");
  function ext(sheetName,mapFn,key){
    const ws=findSheet(wb,sheetName);
    const{idx,body}=sheetRows(ws);
    data[key]=(body||[]).filter(r=>!_linhaVazia(r)).map(r=>mapFn(r,idx)).filter(Boolean);
  }
  // Tenta ler da Ficha de Presença unificada (substitui FALTAS + FTS + COBERTURA)
  const wsFicha=findSheet(wb,"FICHA PRESENCA")||findSheet(wb,"FICHA DE PRESENCA")||findSheet(wb,"FICHA");
  if(wsFicha){
    const fichaRows=XLSX.utils.sheet_to_json(wsFicha,{raw:true,defval:null});
    const faltas=[],ftsArr=[],cobArr=[];
    // Situacao de cada dia, por RE. O modulo Faltas x Medidas precisa saber em
    // que dia quem faltou VOLTOU a trabalhar: o prazo da medida conta do retorno.
    // Guarda so de quem teve falta, para nao inflar o snapshot com o quadro todo.
    const diasPorRE={};
    for(const r of fichaRows){
      const nome=r["NOMEFUNCIONARIO"];
      if(!nome||String(nome).trim()==="")continue;
      const tipo=(r["DESCTPCOBERTURA"]||"").toUpperCase().trim();
      const sit=(r["DESCSITUACAOHOJE"]||"").toUpperCase().trim();
      const base={
        // RE = matricula do colaborador. Vem da FICHA DE PRESENCA e era
        // descartada aqui; sem ela o SAC nao consegue identificar quem e quem
        // na hora de abrir o cadastro no sistema de origem.
        NOME:nome,RE:r["RE"]||"",DATA:isoDate(r["DATA"]),LOCAL:r["NOMELOCAL"],
        CARGO:r["DESC_CARGO"],AREA:r["AREASUPERVISAO"],
        TIPO:r["TPCLIENTE"],TURNO:turnoFromEscala(r["DESCESCALA"],r["HRENTRADA"]),
        ESCALA:r["DESCESCALA"]||""
      };
      // Mais de uma linha no mesmo dia (o proprio posto e uma FT, por exemplo):
      // guarda todas as situacoes, separadas por "|", e a regra decide depois.
      const reDia=String(r["RE"]||"").trim();
      if(reDia&&base.DATA){
        const d=(diasPorRE[reDia]=diasPorRE[reDia]||{});
        const s=sit||"—";
        if(!d[base.DATA])d[base.DATA]=s;
        else if(d[base.DATA].split("|").indexOf(s)<0)d[base.DATA]+="|"+s;
      }
      if(sit.includes("FALT")||sit.includes("AUSENCIA")||sit.includes("AUSÊNCIA"))
        faltas.push({...base,ABONO:r["DESCTPABONO"]||"—",HORARIO:fmHorarioDe(r["HRENTRADA"],r["HRSAIDA"])});
      const cargoVaga=r["CARGO_VAGA"]||r["DESC_CARGO"]||"—"; // cargo do POSTO coberto (não o do colaborador)
      if(tipo==="FT")
        ftsArr.push({...base,CARGO:cargoVaga,MOTIVO:r["DESCIMPLA"]||"—"});
      if(tipo==="COBERTURA"||tipo==="DOBRA"||tipo==="CONVOCACAO"||tipo==="CONVOCAÇÃO")
        cobArr.push({NOME:base.NOME,DATA:base.DATA,LOCAL:base.LOCAL,AREA:base.AREA,TURNO:base.TURNO,CARGO:cargoVaga,MOTIVO:r["DESCIMPLA"]||"—"});
    }
    data.faltas=faltas;data.fts=ftsArr;data.cobertura=cobArr;
    // De quem faltou nesta planilha: todos os dias. Dos demais: os ultimos 10
    // dias, porque quem faltou numa planilha anterior volta numa seguinte (e na
    // virada da folha, no dia 26, a falta nem aparece mais aqui).
    data.fichaDias={};
    const comFalta=new Set(faltas.map(f=>String(f.RE||"").trim()).filter(Boolean));
    const ultimoDia=Object.values(diasPorRE).reduce((m,d)=>Object.keys(d).reduce((x,k)=>k>x?k:x,m),"");
    const desde=ultimoDia?new Date(new Date(ultimoDia+"T12:00:00Z").getTime()-9*86400000).toISOString().slice(0,10):"";
    Object.keys(diasPorRE).forEach(k=>{
      if(comFalta.has(k)){data.fichaDias[k]=diasPorRE[k];return;}
      const rec={};Object.keys(diasPorRE[k]).forEach(dia=>{if(dia>=desde)rec[dia]=diasPorRE[k][dia];});
      if(Object.keys(rec).length)data.fichaDias[k]=rec;
    });
  }else{
    ext("FALTAS",(r,I)=>({
      NOME:r[I["NOMEFUNCIONARIO"]],RE:r[I["RE"]]||"",DATA:isoDate(r[I["DATA"]]),
      LOCAL:r[I["NOMELOCAL"]],CARGO:r[I["DESC_CARGO"]],
      AREA:r[I["AREASUPERVISAO"]],ABONO:r[I["DESCTPABONO"]],
      TIPO:r[I["TPCLIENTE"]],TURNO:turnoFromEscala(r[I["DESCESCALA"]],r[I["HRENTRADA"]]),
      ESCALA:r[I["DESCESCALA"]]||"",HORARIO:fmHorarioDe(r[I["HRENTRADA"]],r[I["HRSAIDA"]])
    }),"faltas");
    // Sem a Ficha de Presenca nao ha como saber os dias trabalhados.
    data.fichaDias={};
    ext("FTS",(r,I)=>{
      const nomeF=r[I["NOMEFUNCIONARIO"]];
      if(nomeF===null||nomeF===undefined||String(nomeF).trim()==="")return null;
      return{
        NOME:nomeF,DATA:isoDate(r[I["DATA"]]),
        LOCAL:r[I["NOMELOCAL"]],CARGO:r[I["DESC_CARGO"]],
        AREA:r[I["AREASUPERVISAO"]],TIPO:r[I["TPCLIENTE"]],
        TURNO:turnoFromEscala(r[I["DESCESCALA"]],r[I["HRENTRADA"]]),MOTIVO:r[I["DESCIMPLA"]]
      };
    },"fts");
    ext("COBERTURA",(r,I)=>({
      NOME:r[I["NOMEFUNCIONARIO"]],DATA:isoDate(r[I["DATA"]]),
      LOCAL:r[I["NOMELOCAL"]],AREA:r[I["AREASUPERVISAO"]],CARGO:r[I["DESC_CARGO"]],
      TURNO:turnoFromEscala(r[I["DESCESCALA"]],r[I["HRENTRADA"]]),MOTIVO:r[I["DESCIMPLA"]]
    }),"cobertura");
  }
  const wsHE=findSheet(wb,"HR EXTRA")||findSheet(wb,"HORAS EXTRAS")||findSheet(wb,"HREXTRA");
  if(wsHE){
    const heRows=XLSX.utils.sheet_to_json(wsHE,{raw:false,defval:""});
    // Segunda leitura com raw:true so para as horas: assim os horarios vem
    // como numero serial do Excel e a subtracao entre eles e exata.
    const heRaw=XLSX.utils.sheet_to_json(wsHE,{raw:true,defval:""});
    if(heRows.length){
      const keys=Object.keys(heRows[0]);
      const fk=function(names){for(const n of names){const found=keys.find(k=>k.trim().toUpperCase()===n.toUpperCase());if(found)return found;}return null;};
      const kMin=fk(["MINUTOS"])||keys.find(k=>k.trim().toUpperCase()==="MINUTOS");
      const kFunc=fk(["FUNCIONARIO","NOMEFUNCIONARIO"]);
      const kData=fk(["DATA"]);
      const kLocal=fk(["LOCAL"]);
      const kCli=fk(["CLIENTE"]);
      const kArea=fk(["AREASUPERVISAO"]);
      const kCargo=fk(["NOMECARGOFUNCIONARIO"]);
      const kMotivo=fk(["MOTIVO"]);
      const kTipo=fk(["TIPOEXTRA"]);
      const kEnt=fk(["HRENTRADA"]),kMrEnt=fk(["HRMRENTRADA"]);
      const kSai=fk(["HRSAIDA"]),kMrSai=fk(["HRMRSAIDA"]);
      const kRe=fk(["RE"]);
      data.hrextra=heRows.map((r,_i)=>{
        let seg=0;
        if(kMin){
          const raw=r[kMin];
          if(typeof raw==="number"&&raw>0&&raw<2){seg=Math.round(raw*24*3600);}
          else if(raw instanceof Date){const iso=raw.toISOString();const p=iso.match(/T(\d+):(\d+):(\d+)/);if(p)seg=parseInt(p[1])*3600+parseInt(p[2])*60+parseInt(p[3]);}
          else{
            const minStr=String(raw||"");
            const p=minStr.match(/(\d+):(\d+):?(\d+)?/);
            if(p)seg=parseInt(p[1])*3600+parseInt(p[2])*60+(parseInt(p[3])||0);
          }
        }
        // Sem a coluna MINUTOS, calcula pelo relogio: previsto x marcado.
        //
        // A exportacao de 19/08 veio SEM essa coluna e todos os 712 registros
        // sairiam zerados — o card de Horas Extras cairia de 155h para 0 sem
        // ninguem perceber que era falha de leitura, e nao queda real.
        //
        // TOTHORAS existe, mas NAO serve: e a jornada inteira do turno (12h, 9h)
        // e nao o excedente; somaria 2.268h. O excedente e a diferenca entre o
        // horario previsto e a marcacao real.
        //   entrada: chegou antes  -> HRENTRADA - HRMRENTRADA
        //   saida  : saiu depois   -> HRMRSAIDA - HRSAIDA
        // FT e DOBRA ficam de fora: sao turno inteiro, contados em outro card.
        if(!seg&&heRaw&&heRaw[_i]){
          const b=heRaw[_i];
          const n=v=>typeof v==="number"?v:null;
          const tipoU=String((kTipo?r[kTipo]:"")||"").toUpperCase();
          let d=null;
          if(tipoU.indexOf("ENTRADA")>=0){const a=n(b[kEnt]),c=n(b[kMrEnt]);if(a!==null&&c!==null)d=(a-c)*86400;}
          else if(tipoU.indexOf("SAIDA")>=0){const a=n(b[kSai]),c=n(b[kMrSai]);if(a!==null&&c!==null)d=(c-a)*86400;}
          if(d!==null&&d>0&&d<12*3600)seg=Math.round(d);
        }
        // RE e horarios crus da linha: o monitoramento de ponto precisa deles
        // para aplicar a tolerancia e montar a orientacao (o total em MINUTOS
        // nao basta). RE fica vazio quando a aba nao traz essa coluna.
        const cr=(heRaw&&heRaw[_i])||{};
        return{
          NOME:kFunc?r[kFunc]:"—",DATA:isoDate(kData?r[kData]:""),
          LOCAL:kLocal?r[kLocal]:"—",CLIENTE:(kCli?r[kCli]:"")||(kLocal?r[kLocal]:"")||"—",
          AREA:kArea?r[kArea]:"—",CARGO:kCargo?r[kCargo]:"—",
          MOTIVO:kMotivo?r[kMotivo]:"—",TIPO:kTipo?r[kTipo]:"—",
          MINUTOS:seg,TURNO:"DIURNO",
          RE:kRe?r[kRe]:"",
          HRENTRADA:kEnt?horaDaCelula(cr[kEnt],r[kEnt]):"",HRMRENTRADA:kMrEnt?horaDaCelula(cr[kMrEnt],r[kMrEnt]):"",
          HRSAIDA:kSai?horaDaCelula(cr[kSai],r[kSai]):"",HRMRSAIDA:kMrSai?horaDaCelula(cr[kMrSai],r[kMrSai]):""
        };
      }).filter(Boolean);
    }else{data.hrextra=[];}
  }else{data.hrextra=[];console.warn("[HR EXTRA] Guia não encontrada. Guias:",wb.SheetNames.join(", "));}
  ext("NOVOS CLIENTES",(r,I)=>{
    const cli=r[I["CLIENTE"]];
    if(cli===null||cli===undefined||String(cli).trim()==="")return null;
    return{CLIENTE:cli,DATA:isoDate(r[I["DATA DA IMPLANTAÇÃO"]])};
  },"novosClientes");
  ext("JUSTIFICATIVA VAGA DESCOBERTA",(r,I)=>({
    DATA:isoDate(r[I["DATA"]]),LOCAL:r[I["LOCALSERVICO"]],
    CARGO:r[I["DESCCARGO"]],AREA:r[I["AREA"]],
    TURNO:r[I["DESCTURNO"]],MOTIVO:r[I["DESCMOTIVO"]]
  }),"justif");
  ext("OS AVULSOS",(r,I)=>{
    const tipoCol=I["TIPO DE OS"]??I["TIPO OS"]??I["TIPOOS"]??I["TIPO"];
    const tipo=(r[tipoCol]||"").toString().toUpperCase().trim();
    // Data do serviço = DTPONTO (o dia em que o serviço foi de fato prestado).
    // Antes usava DTINICIO, que é o início da SOLICITAÇÃO: numa OS que se estende
    // por vários dias, todas as linhas repetem o mesmo DTINICIO e variam o DTPONTO,
    // então a guia empilhava tudo no dia da abertura. Sem retorno a outra coluna de
    // data — usar DTINICIO como reserva reintroduziria exatamente essa divergência.
    const dtCol=I["DTPONTO"]??I["DT PONTO"]??I["DATAPONTO"]??I["DATA PONTO"];
    return{
      DATA:isoDate(r[dtCol]),LOCAL:r[I["NOMELOCAL"]],
      CARGO:r[I["CARGO"]],TIPO:tipo,
      TURNO:(r[I["TURNO"]]||"").toString().toUpperCase().trim(),
      STATUS:r[I["SITSOLICITACAO"]],
      RESPONSAVEL:r[I["NOMESOLICITACAONTE"]],NOME:r[I["NOMEFUNC"]]
    };
  },"os");
  ext("DISPONIBILIDADE DE PLANTÃO",(r,I)=>({
    DATA:isoDate(r[I["DATA"]]),NOME:r[I["FUNCIONARIO"]],
    TURNO:r[I["TURNO"]],RESERVA:r[I["RESERVA"]],
    SITUACAO:r[I["SITUACAOPONTO"]],AREA:r[I["AREASUPERVISAO"]],
    CARGO:r[I["CARGOVAGA"]]
  }),"dispo");
  ext("CLIENTES",(r,I)=>({
    NOME:r[I["CLIENTE"]],TPCLIENTE:r[I["TPCLIENTE"]],
    TURNO:r[I["TURNO"]],AREA:r[I["AREALOCAL"]],
    EMPRESA:r[I["EMPRESA"]]||"—"
  }),"clientes");
  ext("FICHA DE PRESENÇA",(r,I)=>{
    const tpc=function(){
      for(const k of Object.keys(I)){const u=k.toUpperCase().replace(/[\s_]/g,"");if(u==="TPCLIENTE"||u==="TIPOCLIENTE")return r[I[k]];}
      return r[I["TPCLIENTE"]]||r[I["TpCliente"]]||r[I["TIPOCLIENTE"]]||r[I["Tipo Cliente"]]||r[I["TIPO"]]||"";
    }();
    return{RE:r[I["RE"]],NOME:r[I["FUNCIONARIO"]]!==undefined?r[I["FUNCIONARIO"]]:r[I["NOMEFUNCIONARIO"]],
    DATA:isoDate(r[I["DATA"]]),
    DESCSITUACAO:r[I["DESCSITUACAO"]],DESCSITUACAOHOJE:r[I["DESCSITUACAOHOJE"]],
    NOMELOCAL:r[I["NOMELOCAL"]]||"",
    TPCLIENTE:tpc||""};
  },"presenca");
  const _presDedup={};
  (data.presenca||[]).forEach(r=>{
    if(r.RE!=null){
      const k=String(r.RE)+"|"+String(r.NOME||"");
      if(!_presDedup[k]||String(r.DATA||"")>String(_presDedup[k].DATA||""))_presDedup[k]=r;
    }
  });
  data.presenca=Object.values(_presDedup);
  const wsA=findSheet(wb,"FUNCIONARIOS ATIVOS");
  const sa=sheetRows(wsA);
  const emps={};
  (sa.body||[]).forEach(r=>{
    if(!r||!r.length)return;
    const re_=r[sa.idx["RE"]];
    const nome_=r[sa.idx["FUNCIONARIO"]];
    if(re_===null||re_===undefined)return;
    const key=String(re_)+"|"+String(nome_||"");
    if(!(key in emps)){
      emps[key]={
        RE:re_,NOME:nome_,CARGO:r[sa.idx["CARGO"]]||"—",
        AREA:r[sa.idx["AREASUPERVISAO"]]||"—",ESCALA:r[sa.idx["ESCALA"]]||"—",
        TPCLIENTE:r[sa.idx["CLIENTE"]]||"—",LOCAL:r[sa.idx["LOCALSERVICO"]]||"—",
        TURNO:r[sa.idx["TURNO"]]||"DIURNO",TIPO:r[sa.idx["TIPO"]]||"—",
        SITUACAO:r[sa.idx["SITMOBRAHOJE"]]||"—",EMPRESA:r[sa.idx["EMPRESA"]]||"—",
        // O RE e reaproveitado depois de uma demissao: RE + admissao separa quem
        // tem o numero hoje de quem teve antes.
        ADMISSAO:isoDate(r[sa.idx["DTADMISSAO"]]),
        // JORNADA traz o horário do posto em texto: "09H 06:30 - 15:30 C/ 1H INT".
        // É a única fonte da hora de abertura, e é o que permite medir quanto
        // tempo o supervisor leva para chegar depois de o posto iniciar.
        JORNADA:r[sa.idx["JORNADA"]]||""
      };
    }
  });
  data.ativos=Object.values(emps).sort((a,b)=>String(a.NOME||"").localeCompare(String(b.NOME||"")));
  // Mantém na ficha de presença apenas quem está no quadro ativo (RE presente em FUNCIONARIOS ATIVOS).
  // Assim funcionários já desligados/transferidos que ainda têm histórico na ficha não inflam a contagem.
  const _activeRE=new Set(data.ativos.map(e=>String(e.RE)));
  data.presenca=(data.presenca||[]).filter(r=>r.RE!=null&&_activeRE.has(String(r.RE)));
  const _cargoMap={
    "PORTEIRO (A)":["AUX  ADM II","AUX ADM II","AUX ADM III","AUX ADM IV","MENSAGEIRO","PORTEIRO I","CONT ACESSO II","PORTEIRO (A)","CONTROLADORA DE ACESSO","FISCAL DE PISO","OPERADORA DE ATENDIMENTO","PORTEIRO LÍDER","PORTEIRO LIDER","PORTEIRO IV","PORTEIRO VI","PORTEIRO III","CONT ACESSO IV","AUXILIAR DE MANUTENCAO","AUXILIAR DE MANUTENÇÃO","RECEPCIONISTA"],
    "AUXILIAR DE SERVIÇOS GERAIS":["AUXILIAR DE SERVIÇOS GERAIS","AUX SERV GERAIS I","AUX SERV  GERAIS I","AUX SERV GERAIS II","AUX SERV GERAIS III","AUX SERV GERAIS IV","AUX SERV GERAIS V","ENCAR LIMPEZA I","ENCARREGADA DE LIMPEZA I","LIDER DE LIMPEZA","LÍDER DE LIMPEZA","PINTOR","TRATORISTA"],
    "ZELADOR":["ZELADOR","ZELADOR I","ZELADOR II","ZELADOR III","ZELADOR IV","ZELADOR IX","ZELADOR V","ZELADOR VI","ZELADOR VII","ZELADOR XI","ZELADOR XII","ZELADOR XIII","ZELADOR XIV","ZELADOR XV","ZELADORA","ZELADOR (A) VI","ZELADOR(A) VI","ZELADOR (A)"],
    "JARDINEIRO":["JARDINEIRO","JARDINEIRO I","JARDINEIRO II","JARDINEIRO III","JARDINEIRO IV","JARDINEIRO V"],
    "ADMINISTRATIVO":["ANALISTA DE DP SENIOR","ANALISTA FINANCEIRO SENIOR","ANALISTA OPERACIONAL","ASSISTENTE ADMINISTRATIVO","ASSISTENTE DEPTO PESSOAL","AUX SUPERVISÃO I - B","AUX SUPERVISAO I - B","COSTUREIRA","CUIDADOR (A)","CUIDADORA","DIRETOR","GERENTE DEPTO FINANCEIRO","GERENTE DEPTO PESSOAL","GERENTE OPERACIONAL","INSPETOR DE QUALIDDE","INSPETOR DE QUALIDADE","QUALIDADE","RECURSOS HUMANOS","SUPERVISOR SENIOR","SUPERVISOR I"]
  };
  const _cargoLookup={};
  function _normCargo(s){return(s||"").toUpperCase().trim().replace(/\s+/g," ");}
  for(const[grupo,cargos] of Object.entries(_cargoMap)){cargos.forEach(c=>{_cargoLookup[_normCargo(c)]=grupo;});}
  data.ativos.forEach(r=>{const u=_normCargo(r.CARGO);if(_cargoLookup[u])r.CARGO=_cargoLookup[u];});
  const ativosMap={};
  const ativosNomeMap={};
  data.ativos.forEach(r=>{
    if(r.RE!=null)ativosMap[String(r.RE)]=r;
    if(r.NOME){const k=normNome(r.NOME);ativosNomeMap[k]=r;}
  });
  (data.presenca||[]).forEach(r=>{
    if(!r.TPCLIENTE&&r.RE!=null){const at=ativosMap[String(r.RE)];if(at)r.TPCLIENTE=at.TIPO||at.TPCLIENTE||"";}
  });
  (data.cobertura||[]).forEach(r=>{
    const nm=String(r.NOME||"").trim().toUpperCase().replace(/\s+/g," ");
    const at=ativosNomeMap[nm];
    r.CARGO=at?at.CARGO:"—";
  });
  (data.fts||[]).forEach(r=>{
    const nm=String(r.NOME||"").trim().toUpperCase().replace(/\s+/g," ");
    const at=ativosNomeMap[nm];
    if(at)r.TURNO=at.TURNO||"DIURNO";
  });
  (data.faltas||[]).forEach(r=>{
    const nm=String(r.NOME||"").trim().toUpperCase().replace(/\s+/g," ");
    const at=ativosNomeMap[nm];
    if(at&&!r.TURNO)r.TURNO=at.TURNO||"DIURNO";
  });
  const wsBDV=findSheet(wb,"BDV - LANÇAMENTOS")||findSheet(wb,"BDV LANÇAMENTOS")||findSheet(wb,"BDV LANCAMENTOS");
  if(wsBDV){
    const bdvRows=XLSX.utils.sheet_to_json(wsBDV,{raw:false,defval:""});
    data.bdvCobertura=bdvRows.filter(r=>(r["MOTIVO"]||"").toUpperCase().includes("COBERTURA")).map(r=>{
      const dtRaw=(r["DTHRINICIO"]||r["DATA"]||"").toString().trim();
      const dtMatch=dtRaw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
      const dt=dtMatch?(dtMatch[3].length===2?"20"+dtMatch[3]:dtMatch[3])+"-"+String(dtMatch[1]).padStart(2,"0")+"-"+String(dtMatch[2]).padStart(2,"0"):dtRaw;
      return{NOME:r["FUNCIONARIO"]||"—",DATA:dt,DESTINO:r["DESTINO"]||"—",KM:r["KMRODADO"]||"0",TEMPO:r["TEMPO"]||"—",MOTIVO:r["MOTIVO"]||"—",TURNO:"DIURNO",HORARIO:r["HORARIO"]||r["HORÁRIO"]||"—"};
    });
  }else{data.bdvCobertura=[];}
  ext("RESERVAS TECNICAS",(r,I)=>{
    const mot=String(r[I["MOTIVO"]]||r[I["MOTIVOS"]]||"").trim();
    const status=RT_INDISP.has(normTxt(mot))?"INDISPONÍVEL":"TRABALHO";
    return{
      NOME:r[I["FUNCIONARIO"]]||r[I["NOMEFUNCIONARIO"]]||r[I["NOME"]]||"—",
      CARGO:r[I["CARGO"]]||r[I["DESC_CARGO"]]||r[I["CARGOVAGA"]]||"—",
      TURNO:r[I["TURNO"]]||turnoFromEscala(r[I["DESCESCALA"]],r[I["HRENTRADA"]])||"DIURNO",
      MOTIVO:mot||"—",
      STATUS:status
    };
  },"restec");
  // CHECK LIST — deduplicar por CHECKLIST ID (cada checklist = 1 visita)
  const wsCK=findSheet(wb,"CHECK LIST")||findSheet(wb,"CHECKLIST")||findSheet(wb,"Planilha1");
  if(wsCK){
    const{idx:CI,body:cbody}=sheetRows(wsCK);
    const seen=new Set();
    data.checklist=(cbody||[]).filter(r=>r&&r.length).map(r=>{
      const modelo=String(r[CI["MODELO"]]||"").trim().toUpperCase();
      if(!CK_MODELOS.has(modelo))return null;
      const ckId=r[CI["CHECKLIST"]];
      if(!ckId)return null;
      if(seen.has(ckId))return null;
      seen.add(ckId);
      const dh=r[CI["DATAHORA"]];
      let dt="";
      if(typeof dh==="number"){const d=new Date(Math.round((dh-25569)*86400000));dt=d.toISOString().slice(0,10);}
      else dt=isoDate(dh);
      const func=String(r[CI["FUNCIONARIO"]]||r[CI["NOMEFUNCIONARIO"]]||"—").trim();
      const fn=func.toUpperCase();
      const CK_NOT=["RONALDO","PAULO"];
      const turno=CK_NOT.some(n=>fn.includes(n))?"NOTURNO":"DIURNO";
      return{
        DATA:dt,CLIENTE:String(r[CI["NOMECLIENTE"]]||"—").trim(),
        MODELO:String(r[CI["MODELO"]]||"—").trim(),
        FUNCIONARIO:func,
        TURNO:turno
      };
    }).filter(Boolean);
  }else{data.checklist=[];}
  // ── DISCIPLINA: advertencias e suspensoes ────────────────────
  // A aba tem ~195 linhas, mas quase tudo e falta abonada, atestado e INSS.
  // Disciplinar mesmo sao ~21. Tres armadilhas que a base exige tratar:
  //
  //  1. Nenhuma das colunas de tipo esta completa sozinha. Usando so PUNICAO
  //     perde-se 1 advertencia (registro com a punicao em branco); usando so
  //     DESCRICAO perdem-se 3, incluindo duas suspensoes escritas como
  //     "FALTA INJUSTIFICADA". Por isso o teste olha as duas juntas.
  //  2. A MESMA ocorrencia se repete quando o colaborador ocupa duas vagas.
  //     HISTDISCIPLINAR e o numero do processo, entao ele deduplica.
  //  3. TPCOBERTURA nao diz se a pessoa e efetivo ou reserva: descreve a VAGA
  //     (20 dos 21 saem como EFETIVO). Quem diz e o TIPO em Funcionarios
  //     Ativos, cruzado pelo RE.
  //
  // A origem grava "ADVERTTENCIA", com dois T, em quase todos os registros;
  // por isso o teste procura apenas "ADVER".
  const wsDIS=findSheet(wb,"DISCIPLINA")||findSheet(wb,"INDISCIPLINA");
  data.disciplina=[];
  // Ocorrencias que explicam a ausencia sem serem medida: falta abonada, atestado, justificada, abono
  // legal (obito, casamento...), afastamento (INSS, doenca, acidente) e licenca. Ficam em data.ocorrencias
  // (COD A, J, L ou AF, com INI e FIM) e a apuracao de faltas confere cada "I" da Ficha com elas.
  data.ocorrencias=[];
  if(wsDIS){
    const dRows=sheetRows(wsDIS);
    const iD=dRows.idx;
    const tipoPorRE={};
    (data.ativos||[]).forEach(a=>{const k=String(a.RE||"").trim();if(k)tipoPorRE[k]=String(a.TIPO||"").toUpperCase();});
    const jaVi={};
    const jaViOc={};
    (dRows.body||[]).filter(r=>!_linhaVazia(r)).forEach(r=>{
      const pun=String(r[iD["PUNICAO"]]||"").toUpperCase();
      const t=String(r[iD["DESCRICAO"]]||"").toUpperCase()+" "+pun;
      const ehSusp=t.indexOf("SUSPEN")>=0, ehAdv=t.indexOf("ADVER")>=0;
      if(!ehSusp&&!ehAdv){
        const oc=ocorrenciaDaLinha(k=>r[iD[k]]);
        if(!oc)return;
        const chO=oc.HIST||[oc.RE,oc.COD,oc.INI,oc.FIM||""].join("|");
        if(jaViOc[chO])return;jaViOc[chO]=1;
        data.ocorrencias.push(oc);
        return;
      }
      const hid=String(r[iD["HISTDISCIPLINAR"]]||"").trim();
      if(hid){if(jaVi[hid])return;jaVi[hid]=1;}
      const m=pun.match(/SUSPENS[\u00c3A]O\s+(\d+)/);
      const reCol=String(r[iD["RE"]]||"").trim();
      const tp=tipoPorRE[reCol]||"";
      data.disciplina.push({
        TIPO:ehSusp?"SUSPENS\u00c3O":"ADVERT\u00caNCIA",
        GRAU:ehSusp?"SUSPENS\u00c3O":(pun.indexOf("VERBAL")>=0?"VERBAL":"ESCRITA"),
        DIAS:m?parseInt(m[1],10):0,
        NOME:r[iD["NOME"]]||"\u2014",
        RE:reCol,
        CLASSE:tp==="PLANTONISTA"?"RESERVA":(tp==="EFETIVO"?"EFETIVO":(tp||"N\u00c3O LOCALIZADO")),
        DATA:isoDate(r[iD["DTINICIOOCORRENCIA"]]),
        FIM:isoDate(r[iD["DTFIMAFASTAMENTO"]]),
        LOCAL:r[iD["CLIENTE"]]||"\u2014",
        CARGO:r[iD["LOCAL"]]||"",
        MOTIVO:r[iD["DESCRICAO"]]||"\u2014",
        OBS:String((r[iD["OBSDOCUMENTO"]]||"")+" "+(r[iD["OBSDOCUMENTO_CONTINUACAO"]]||"")).trim().slice(0,220),
        FASE:r[iD["FASEATUAL"]]||"",
        // Numero do processo: identifica a medida entre uma planilha e outra.
        HIST:hid
      });
    });
  }
  // Demissões do SAR2G (guia DEMISSÕES, desde 01/12/2026): o Relatório de Demissão vem na própria planilha.
  // Só as colunas que o servidor lê (api/_demissoes_regras.js), como lista de listas com o cabeçalho; CPF e
  // observação ficam de fora. O envio grava em rh_demissoes e tira a lista do snapshot (api/import.js).
  data.demissoes=[];
  const wsDEM=findSheet(wb,"DEMISSOES")||findSheet(wb,"DESLIGAMENTOS");
  if(wsDEM){
    const LD=XLSX.utils.sheet_to_json(wsDEM,{header:1,raw:true,defval:null});
    const COLS_DEM=["RE","NOMEFUNCIONARIO","NOME","FUNCIONARIO","DESC_CARGO","DESCCARGO","DTADMISSAO","DTDEMISSAO","EXPERIENCIA","DESC_MOTIVODEMISSAO","DESCMOTIVODEMISSAO","CAUSARESCISAO","TPDESLIGA","COD_EMPRESA","CODEMPRESA","EMPRESA","VINCULO","AREASUPERVISAO"];
    const iC=LD.findIndex(r=>Array.isArray(r)&&r.some(c=>normTxt(c)==="DTDEMISSAO"));
    if(iC>=0){
      const manter=LD[iC].map((c,k)=>COLS_DEM.indexOf(normTxt(c))>=0?k:-1).filter(k=>k>=0);
      // data lida com cellDates vira AAAA-MM-DD pelo dia local, que é o que o Excel mostra
      const val=v=>v instanceof Date?(isNaN(v)?null:v.getFullYear()+"-"+String(v.getMonth()+1).padStart(2,"0")+"-"+String(v.getDate()).padStart(2,"0")):(v===undefined?null:v);
      data.demissoes=LD.slice(iC).filter(r=>Array.isArray(r)&&r.some(c=>c!=null&&String(c).trim()!=="")).map(r=>manter.map(k=>val(r[k])));
    }
  }
  return data;
}

module.exports = { ocorrenciaDaLinha, fmHoraDe, fmHorarioDe, buildDataFromWorkbook, isoDate, turnoFromEscala, normTxt, normNome, horaDaCelula, findSheet, sheetRows };
