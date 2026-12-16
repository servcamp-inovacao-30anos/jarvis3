// api/_aso_documento.js: só a parte pura (tirar matrícula, nome e data do texto já lido).
// O OCR em si (tesseract.js lendo a imagem de verdade) não entra aqui — é pesado e determinístico
// demais para depender da máquina que roda o teste; fica para a conferência ao vivo.
const test = require("node:test");
const assert = require("node:assert");
const { extrairCampos, achaMatricula, achaNome, achaDatasExame } = require("../api/_aso_documento");

// texto parecido com o que o OCR tira de um ASO real (modelo SOC), com os rótulos cada um na
// sua linha, como o layout em colunas do documento costuma sair
const TEXTO_ASO = `
SOC - [documentoCustomizavel.jsp]
A S O - ATESTADO DE SAÚDE OCUPACIONAL
Empresa
Razão Social: Serv Camp Terceirização de Mão de Obra e Comércio Ltda
Funcionário
Nome:
EVELIN DA SILVA TORRES
Nascimento:
26/06/1990 Idade -36
CPF:
416.690.758-18
RG:
485907732
Matrícula:
004402
Função:
PORTEIRO (A)
Setor:
CONDOMINIO AGUA BRANCA
Tipo de Exame:
Periódico
Avaliação Clínica e Exames Complementares Realizados:
02/12/2026 Avaliação Clínica Ocupacional (Anamnese e Exame físico) - Cod 0295
02/12/2026 Avaliação da acuidade visual - Cod 0296
Conclusão do Exame: Apto para função
Declaro para fins de direito que fui clinicamente examinado na data acima
`;

test("ASO (SOC): tira matrícula, nome e a data da avaliação clínica, sem confundir com o nascimento", () => {
  const c = extrairCampos(TEXTO_ASO);
  assert.strictEqual(c.matricula, "004402");
  assert.strictEqual(c.nome, "EVELIN DA SILVA TORRES");
  assert.strictEqual(c.data_sugerida, "2026-12-02");
  assert.ok(!c.datas_candidatas.includes("1990-06-26"), "a data de nascimento não entra como candidata");
});

test("achaMatricula: aceita rótulo com ou sem acento, maiúsculo ou minúsculo", () => {
  assert.strictEqual(achaMatricula("Matrícula: 004402"), "004402");
  assert.strictEqual(achaMatricula("MATRICULA\n1234"), "1234");
  assert.strictEqual(achaMatricula("matricula:123"), "123");
  assert.strictEqual(achaMatricula("sem essa etiqueta aqui"), null);
});

test("achaNome: etiqueta em qualquer caixa, nome em maiúsculas de pelo menos 2 palavras", () => {
  assert.strictEqual(achaNome("Nome:\nEVELIN DA SILVA TORRES\nNascimento:"), "EVELIN DA SILVA TORRES");
  assert.strictEqual(achaNome("NOME: JOAO DA SILVA"), "JOAO DA SILVA");
  assert.strictEqual(achaNome("nome\nMARIA SOUZA"), "MARIA SOUZA");
  assert.strictEqual(achaNome("Nome:\nsó um nome em minúsculo não vale"), null, "nome tem que estar impresso em maiúsculas");
  assert.strictEqual(achaNome("Nome:\nUNICO"), null, "uma palavra só não é nome completo");
  assert.strictEqual(achaNome("nada disso aqui"), null);
});

test("achaDatasExame: ignora a data de nascimento, prefere a que está perto de Avaliação/Cod", () => {
  const t = "Nascimento: 26/06/1990 Idade -36\n01/12/2026 Avaliação Clínica Ocupacional - Cod 0295";
  const { datas, sugerida } = achaDatasExame(t);
  assert.deepStrictEqual(datas, ["2026-12-01"]);
  assert.strictEqual(sugerida, "2026-12-01");
});

test("achaDatasExame: data de 31 de fevereiro (impossível) não entra", () => {
  const { datas, sugerida } = achaDatasExame("31/02/2026 Avaliação Clínica Ocupacional");
  assert.deepStrictEqual(datas, []);
  assert.strictEqual(sugerida, null);
});

test("achaDatasExame: duas datas candidatas (exames em dias diferentes) ficam as duas, mais a mais próxima do exame sugerida", () => {
  const t = "01/12/2026 Avaliação Clínica Ocupacional - Cod 0295\n02/12/2026 Avaliação da acuidade visual - Cod 0296";
  const { datas, sugerida } = achaDatasExame(t);
  assert.deepStrictEqual(datas, ["2026-12-01", "2026-12-02"]);
  assert.ok(["2026-12-01", "2026-12-02"].includes(sugerida));
});

test("extrairCampos: documento sem nenhum dos três campos legíveis devolve tudo nulo/vazio, sem explodir", () => {
  const c = extrairCampos("texto qualquer sem nada reconhecível");
  assert.strictEqual(c.matricula, null);
  assert.strictEqual(c.nome, null);
  assert.strictEqual(c.data_sugerida, null);
  assert.deepStrictEqual(c.datas_candidatas, []);
});
