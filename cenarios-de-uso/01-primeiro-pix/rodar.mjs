import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lerPacs002, lerPacs008, pagador, recebedor, spi } from '../../src/spi/mensagens.mjs';
import { autenticar, chaveLoja, requisitar } from '../cliente.mjs';

const valor = '25.90';
const liquidacoes = '/simulacao/spi/liquidacoes';

async function criarCob(chamar) {
  const cob = await chamar('/api/cob', 201, {
    method: 'POST',
    body: { calendario: { expiracao: 3600 }, valor: { original: valor }, chave: chaveLoja },
  });
  assert.match(cob.txid, /^[a-zA-Z0-9]{26,35}$/);
  const ativa = await chamar(`/api/cob/${cob.txid}`, 200);
  assert.equal(ativa.txid, cob.txid);
  assert.equal(ativa.status, 'ATIVA');
  assert.equal(ativa.valor.original, valor);
  console.log(`Cob ${cob.txid} da Loja Exemplo → ATIVA, R$ 25,90`);
  return cob.txid;
}

async function verificarLiquidacao(chamar, txid, endToEndId) {
  const operacao = await chamar(`${liquidacoes}/${endToEndId}`, 200);
  assert.equal(operacao.txid, txid);
  assert.equal(operacao.endToEndId, endToEndId);
  assert.equal(operacao.status, 'LIQUIDADA');
  assert.equal(operacao.codigoSpi, 'ACCC');

  const cob = await chamar(`/api/cob/${txid}`, 200);
  assert.equal(cob.txid, txid);
  assert.equal(cob.status, 'CONCLUIDA');
  const pix = await chamar(`/api/pix/${endToEndId}`, 200);
  assert.equal(pix.txid, txid);
  assert.equal(pix.endToEndId, endToEndId);
  assert.equal(pix.valor, valor);
  assert.deepEqual(cob.pix, [pix], 'A cobrança concluída deve ter exatamente um Pix.');
  console.log(`Cob ${txid} → CONCLUIDA, 1 Pix de R$ 25,90`);
  console.log(`Ordem ${endToEndId} → LIQUIDADA (ACCC)`);
  return operacao.mensagens;
}

function imprimirXml(rotulo, xml) {
  const formatado = execFileSync('xmllint', ['--nonet', '--format', '-'], { input: xml, encoding: 'utf8' });
  console.log(`\n${rotulo}\n${formatado.trimEnd()}`);
}

function mostrarMensagens({ ordem, aceiteRecebedor, resultadoPagador, resultadoRecebedor }, txid, endToEndId) {
  const inicio = lerPacs008(ordem);
  assert.equal(inicio.e2e, endToEndId);
  assert.equal(inicio.valor, valor);
  assert.equal(inicio.de, pagador);
  assert.equal(inicio.para, spi);
  assert(ordem.includes(`<TxId>${txid}</TxId>`), 'A pacs.008 deve carregar o txid da cobrança.');

  const aceite = lerPacs002(aceiteRecebedor);
  assert.equal(aceite.e2e, endToEndId);
  assert.equal(aceite.codigo, 'ACSP');
  assert.equal(aceite.de, recebedor);
  assert.equal(aceite.para, spi);
  for (const [xml, destino] of [[resultadoPagador, pagador], [resultadoRecebedor, recebedor]]) {
    const confirmacao = lerPacs002(xml);
    assert.equal(confirmacao.e2e, endToEndId);
    assert.equal(confirmacao.codigo, 'ACCC');
    assert.equal(confirmacao.de, spi);
    assert.equal(confirmacao.para, destino);
  }

  imprimirXml('pacs.008 | PSP pagador → SPI | Ordem de R$ 25,90', ordem);
  imprimirXml('pacs.002 | PSP recebedor → SPI | ACSP: aceita prosseguir', aceiteRecebedor);
  imprimirXml('pacs.002 | SPI → PSP pagador | ACCC: liquidação confirmada', resultadoPagador);
  imprimirXml('pacs.002 | SPI → PSP recebedor | ACCC: liquidação confirmada', resultadoRecebedor);
}

async function rodar() {
  const saude = await requisitar('/saude', 200);
  assert.equal(saude.status, 'ok');
  assert(saude.versao, 'O PSP deve informar a versão do contrato.');
  console.log(`Contrato da API Pix carregado: ${saude.versao}`);
  const chamar = await autenticar('cob.write cob.read pix.read simulacao.write');

  console.log('\nPagamento da primeira cobrança');
  const txid = await criarCob(chamar);
  const pagamento = await chamar(liquidacoes, 201, { method: 'POST', body: { txid } });
  assert.equal(pagamento.status, 'LIQUIDADA');
  const mensagens = await verificarLiquidacao(chamar, txid, pagamento.endToEndId);
  mostrarMensagens(mensagens, txid, pagamento.endToEndId);

  console.log('\nPagamento com resposta perdida');
  const segundoTxid = await criarCob(chamar);
  assert.notEqual(segundoTxid, txid);
  const pendente = await chamar(liquidacoes, 202, {
    method: 'POST', body: { txid: segundoTxid, cenario: 'resposta_perdida' },
  });
  const { endToEndId } = pendente;
  assert.notEqual(endToEndId, pagamento.endToEndId);
  assert.equal(pendente.status, 'RESULTADO_DESCONHECIDO');
  assert.equal(pendente.txid, segundoTxid);
  const ativa = await chamar(`/api/cob/${segundoTxid}`, 200);
  assert.equal(ativa.status, 'ATIVA');
  assert.equal(ativa.pix?.length ?? 0, 0);
  await chamar(`/api/pix/${endToEndId}`, 404);
  console.log(`Ordem ${endToEndId} → RESULTADO_DESCONHECIDO, cobrança ainda ATIVA`);

  const caminho = `${liquidacoes}/${endToEndId}/reconciliar`;
  const recuperada = await chamar(caminho, 200, { method: 'POST' });
  assert.equal(recuperada.endToEndId, endToEndId);
  assert.equal(recuperada.status, 'LIQUIDADA');
  assert.equal(recuperada.mensagens.ordem, pendente.mensagens.ordem, 'A reconciliação deve recuperar a ordem original.');
  assert.deepEqual(await chamar(caminho, 200, { method: 'POST' }), recuperada);
  const recuperadas = await verificarLiquidacao(chamar, segundoTxid, endToEndId);
  mostrarMensagens(recuperadas, segundoTxid, endToEndId);

  console.log('\nRoteiro concluído: duas cobranças, um Pix de R$ 25,90 em cada uma.');
}

rodar().catch(erro => {
  console.error(`Falha no roteiro: ${erro.message}`);
  process.exitCode = 1;
});
