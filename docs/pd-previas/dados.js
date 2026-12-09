/* Dados INVENTADOS e textos comuns às 6 propostas do Ponto de Decisão (07/12/2026).
   Regra dos textos: cada aviso diz o que aconteceu, com data, e o que fazer. Nada de sigla ou jargão do sistema. */
const HOJE = "07/12/2026";

const ETAPAS = [
  { k: "convocacao", nome: "Chamados para conversar", curto: "Para conversar", desc: "Convocados para conversar com a coordenação, na base ou por telefone." },
  { k: "acordo", nome: "Em acordo", curto: "Em acordo", desc: "Combinaram algo com a coordenação e estão cumprindo o prazo." },
  { k: "concluido", nome: "Concluídos", curto: "Concluídos", desc: "Cumpriram o acordo. O histórico continua guardado." },
  { k: "alerta", nome: "Em alerta", curto: "Em alerta", desc: "Observação de perto: contrato de experiência ou situação pontual." },
  { k: "desligado", nome: "Demitidos", curto: "Demitidos", desc: "Demissão decidida pela coordenação ou registrada pelo RH." }
];
const BLACK_LIST = { nome: "Black List", desc: "Arquivo restrito: não recontratar.", total: 3 };

const ENTRADAS = {
  sem_retorno: "Não retornou as mensagens do SAC",
  feedback: "Voltou a faltar depois de conversar com o SAC"
};

/* tom do aviso: urgente (precisa decidir já), prazo (tem data para acabar), rotina */
const PESSOAS = [
  { re: "48213", nome: "Carlos Ribeiro", s: "h1", cargo: "Vigilante", posto: "Shopping Norte", sup: "Frank Pimentel", etapa: "convocacao", desde: "04/12", dias: 3,
    entrada: "feedback", entradaTexto: "Conversou com o SAC em 24/11 (Joyce) e faltou de novo em 02/12.",
    situacao: "Conversa marcada na base para 09/12.",
    faltas: [["06/11", "antes"], ["11/11", "antes"], ["19/11", "antes"], ["24/11", "conversa"], ["02/12", "depois"], ["06/12", "aguardando"]],
    resumoFaltas: "3 faltas nos 30 dias antes da conversa com o SAC. 2 depois.",
    medidas: "1 advertência escrita (10/11)",
    pedido: { tom: "urgente", titulo: "Faltou de novo enquanto aguarda decisão", detalhe: "Faltou em 06/12, antes da conversa marcada para 09/12. A falta entra como prova no caso.", acao: "Antecipar a conversa" },
    linha: [["06/12", "Faltou sem justificativa (aguardando decisão)"], ["05/12", "Coordenação marcou conversa na base para 09/12"], ["04/12", "Entrou no Ponto de Decisão: voltou a faltar depois da conversa com o SAC"], ["02/12", "Faltou sem justificativa"], ["24/11", "Conversou com o SAC (Joyce)"]] },
  { re: "39004", nome: "Marcos Alves", s: "h2", cargo: "Auxiliar de limpeza", posto: "Hospital Sul", sup: "Frank Pimentel", etapa: "acordo", desde: "10/11", dias: 27,
    entrada: "feedback", entradaTexto: "Conversou com o SAC em 28/10 e faltou de novo em 03/11.",
    situacao: "Acordo: avisar o supervisor com 1 dia de antecedência antes de qualquer falta. Prazo até 09/01.",
    faltas: [["20/10", "antes"], ["27/10", "antes"], ["28/10", "conversa"], ["03/11", "depois"], ["05/12", "aguardando"]],
    resumoFaltas: "2 faltas antes da conversa com o SAC. 2 depois, uma delas durante o acordo.",
    medidas: "Nenhuma no ano",
    pedido: { tom: "urgente", titulo: "Descumpriu o acordo", detalhe: "Tinha combinado avisar antes de faltar. Faltou sem aviso em 05/12, 27 dias depois do acordo.", acao: "Decidir o próximo passo" },
    linha: [["05/12", "Faltou sem aviso: descumpriu o acordo"], ["10/11", "Acordo firmado com Jussilene, prazo até 09/01"], ["06/11", "Entrou no Ponto de Decisão"]] },
  { re: "70101", nome: "Teste Experiência A", s: "h1", cargo: "Teste", posto: "Posto de teste", sup: "Frank Pimentel", etapa: "alerta", desde: "07/12", dias: 0, admissao: "20/11/2026", periodo1: "05/01/2027", termino: "19/02/2027", entrada: "feedback", entradaTexto: "Dado de teste.", situacao: "Dado de teste, em experiência.", experiencia: "Contrato de experiência: 1º período termina em 05/01/2027", ocorrencias: [{ data: "30/11/2026", tipo: "Falta injustificada", texto: "Dado de teste." }], faltas: [], medidas: "Nenhuma", resumoFaltas: "Dado de teste.", pedido: null, linha: [["07/12", "Dado de teste"]] },
  { re: "70102", nome: "Teste Experiência B", s: "h2", cargo: "Teste", posto: "Posto de teste", sup: "Juliana Rocha", etapa: "alerta", desde: "07/12", dias: 0, admissao: "08/11/2026", periodo1: "22/12/2026", termino: "06/02/2027", entrada: "sem_retorno", entradaTexto: "Dado de teste.", situacao: "Dado de teste, em experiência.", experiencia: "Contrato de experiência: 1º período termina em 22/12/2026", ocorrencias: [{ data: "01/12/2026", tipo: "Medida disciplinar", texto: "Dado de teste." }, { data: "03/12/2026", tipo: "Falta abonada", texto: "Dado de teste." }], faltas: [], medidas: "Dado de teste", resumoFaltas: "Dado de teste.", pedido: null, linha: [["07/12", "Dado de teste"]] },
  { re: "51877", nome: "Ana Prado", s: "f1", cargo: "Porteira", posto: "Condomínio Jardim", sup: "Juliana Rocha", etapa: "alerta", desde: "06/12", dias: 1, admissao: "31/10/2026", periodo1: "14/12/2026", termino: "28/01/2027",
    entrada: "sem_retorno", entradaTexto: "O SAC mandou 2 mensagens pedindo contato, em 28/11 e 04/12. Ela não ligou.",
    situacao: "Em período de experiência, em observação. Decidir se continua antes de 14/12.",
    experiencia: "Contrato de experiência: 1º período termina em 14/12",
    ocorrencias: [{ data: "14/11/2026", tipo: "Falta abonada", texto: "Atestado de 1 dia entregue ao RH." }, { data: "26/11/2026", tipo: "Falta injustificada", texto: "Faltou sem aviso ao posto." }, { data: "03/12/2026", tipo: "Falta injustificada", texto: "Faltou sem aviso e sem justificativa." }],
    faltas: [["26/11", "antes"], ["03/12", "antes"]],
    resumoFaltas: "2 faltas sem justificativa desde a admissão, em 31/10.",
    medidas: "Nenhuma",
    pedido: { tom: "prazo", titulo: "Contrato de experiência termina em 7 dias", detalhe: "O 1º período termina em 14/12. Tem 2 faltas sem justificativa e não retornou o SAC.", acao: "Decidir se continua" },
    linha: [["06/12", "Entrou no Ponto de Decisão: não retornou as mensagens do SAC"], ["04/12", "2ª mensagem do SAC, sem resposta"], ["28/11", "1ª mensagem do SAC, sem resposta"], ["31/10", "Admitida"]] },
  { re: "60120", nome: "Juliana Souza", s: "f2", cargo: "Recepcionista", posto: "Edifício Central", sup: "Juliana Rocha", etapa: "alerta", desde: "01/12", dias: 6,
    entrada: "feedback", entradaTexto: "Colocada em alerta pela coordenação.",
    situacao: "Em alerta por atrasos repetidos, relatados pelo supervisor. Revisão marcada para hoje.",
    faltas: [["25/11", "abonada"]],
    resumoFaltas: "Nenhuma falta sem justificativa. 1 falta com atestado (25/11).",
    medidas: "Nenhuma",
    pedido: { tom: "prazo", titulo: "Revisão do alerta é hoje", detalhe: "Ficou combinado rever o caso em 07/12. Motivo do alerta: atrasos repetidos no posto.", acao: "Revisar o caso" },
    linha: [["01/12", "Colocada em alerta por Raphael: atrasos repetidos"]] },
  { re: "22781", nome: "Paulo Mendes", s: "h3", cargo: "Vigilante", posto: "Indústria Leste", sup: "Frank Pimentel", etapa: "desligado", desde: "27/11", dias: 10,
    entrada: "feedback", entradaTexto: "Conversou com o SAC em 05/11 e faltou de novo 3 vezes.",
    situacao: "Demissão decidida em 27/11. Marcado para não recontratar.",
    faltas: [["20/10", "antes"], ["28/10", "antes"], ["05/11", "conversa"], ["10/11", "depois"], ["14/11", "depois"], ["21/11", "depois"]],
    resumoFaltas: "2 faltas antes da conversa com o SAC. 3 depois.",
    medidas: "Advertência escrita (30/10), suspensão de 1 dia (17/11)",
    pedido: { tom: "rotina", titulo: "Demissão ainda não registrada pelo RH", detalhe: "A coordenação decidiu demitir em 27/11. Já se passaram 10 dias e a demissão não apareceu na planilha do RH.", acao: "Cobrar o RH" },
    linha: [["27/11", "Demissão decidida por Raphael. Não recontratar"], ["22/11", "Entrou no Ponto de Decisão"]] },
  { re: "44120", nome: "Diego Lima", s: "h4", cargo: "Vigilante", posto: "Shopping Norte", sup: "Frank Pimentel", etapa: "acordo", desde: "25/11", dias: 12,
    entrada: "sem_retorno", entradaTexto: "Não retornou 2 mensagens do SAC (12/11 e 19/11).",
    situacao: "Acordo: trazer atestado no mesmo dia da falta. Prazo até 24/01.",
    faltas: [["10/11", "antes"], ["18/11", "antes"]], resumoFaltas: "Nenhuma falta desde o acordo.", medidas: "Nenhuma", pedido: null,
    linha: [["25/11", "Acordo firmado com João, prazo até 24/01"], ["20/11", "Entrou no Ponto de Decisão"]] },
  { re: "47301", nome: "Bruno Costa", s: "h1", cargo: "Auxiliar de limpeza", posto: "Hospital Sul", sup: "Frank Pimentel", etapa: "convocacao", desde: "05/12", dias: 2,
    entrada: "sem_retorno", entradaTexto: "Não retornou 2 mensagens do SAC (27/11 e 03/12).",
    situacao: "Conversa por telefone marcada para 08/12.",
    faltas: [["25/11", "antes"], ["02/12", "antes"]], resumoFaltas: "2 faltas sem justificativa em 30 dias.", medidas: "Nenhuma", pedido: null,
    linha: [["05/12", "Entrou no Ponto de Decisão"]] },
  { re: "30455", nome: "Rita Lopes", s: "f1", cargo: "Copeira", posto: "Escritório Centro", sup: "Juliana Rocha", etapa: "concluido", desde: "20/11", dias: 17,
    entrada: "sem_retorno", entradaTexto: "Não retornou 2 mensagens do SAC em setembro.",
    situacao: "Cumpriu o acordo de 60 dias sem faltar.",
    faltas: [], resumoFaltas: "Nenhuma falta desde o acordo.", medidas: "Nenhuma", pedido: null,
    linha: [["20/11", "Caso encerrado: cumpriu o acordo"], ["21/09", "Acordo firmado, prazo de 60 dias"]] }
];

/* ajudas comuns */
const FOTO = s => "../../assets/ligacoes/bx-sil-" + s + ".webp";
const ETAPA = k => ETAPAS.find(e => e.k === k);
const PEDIDOS = PESSOAS.filter(p => p.pedido);
const TOM = { urgente: "Decidir agora", prazo: "Tem prazo", rotina: "Acompanhar" };
const porEtapa = k => PESSOAS.filter(p => p.etapa === k);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/* legenda única das faltas, igual em todas as propostas */
/* conteúdo do caso, igual em todas: cada proposta só muda o estilo das classes */
function casoHTML(p) {
  const e = ETAPA(p.etapa);
  return '<section class="c-bloco c-por"><h4>Por que está aqui</h4><p><b>' + ENTRADAS[p.entrada] + '.</b> ' + esc(p.entradaTexto) + '</p></section>'
    + '<section class="c-bloco c-sit"><h4>Situação agora · ' + e.nome + ' desde ' + p.desde + '</h4><p>' + esc(p.situacao) + '</p>' + (p.experiencia ? '<p class="c-exp">' + esc(p.experiencia) + '</p>' : '') + '</section>'
    + (p.pedido ? '<section class="c-bloco c-pede c-' + p.pedido.tom + '"><h4>Precisa de decisão</h4><p><b>' + esc(p.pedido.titulo) + '.</b> ' + esc(p.pedido.detalhe) + '</p></section>' : '')
    + '<section class="c-bloco c-faltas"><h4>Faltas e conversas</h4><ol>' + p.faltas.map(f => '<li class="f-' + f[1] + '"><span class="f-d">' + f[0] + '</span><span class="f-t">' + FALTA_ROT[f[1]] + '</span></li>').join("") + '</ol><p class="c-res">' + esc(p.resumoFaltas) + ' Medidas: ' + esc(p.medidas) + '.</p></section>'
    + '<section class="c-bloco c-hist"><h4>Histórico</h4><ol>' + p.linha.map(l => '<li><span class="h-d">' + l[0] + '</span><span>' + esc(l[1]) + '</span></li>').join("") + '</ol></section>';
}
function acoesHTML(p) {
  return '<div class="c-acoes">' + (p.pedido ? '<button class="c-bt c-pri" type="button">' + esc(p.pedido.acao) + '</button>' : '')
    + '<button class="c-bt" type="button">Registrar conversa</button><button class="c-bt" type="button">Mudar de etapa</button><button class="c-bt" type="button">Gerar termo</button></div>';
}
const FALTA_ROT = { antes: "Falta sem justificativa", depois: "Faltou de novo depois da conversa", aguardando: "Faltou aguardando decisão", abonada: "Falta com atestado", conversa: "Conversa com o SAC" };
