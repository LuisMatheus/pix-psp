import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as esperar } from 'node:timers/promises';
import { autenticar, certificadoCliente, chaveLoja } from '../cliente.mjs';

const webhookUrl = 'https://verificacao:8091/webhook';

async function conferirEntregas(chamar, txid, endToEndId) {
  const db = new DatabaseSync('/registro-webhook/baixas.sqlite', { readOnly: true, timeout: 1000 });
  try {
    const consultar = db.prepare('SELECT evento, endToEndId, valor, entregas FROM baixas WHERE txid = ?');
    const prazo = performance.now() + 15000;
    while (performance.now() < prazo) {
      const baixas = consultar.all(txid);
      assert(baixas.length <= 1, 'A loja deve registrar uma única baixa para a Cob.');
      const baixa = baixas[0];
      if (baixa?.entregas >= 2) {
        const fila = await chamar('/simulacao/notificacoes', 200);
        const entrega = fila.find(item => String(item.id) === baixa.evento);
        if (entrega?.status === 'entregue') {
          assert.equal(entrega.url, webhookUrl + '/pix');
          assert.equal(entrega.attempts, 2, 'O PSP deve registrar duas tentativas.');
          assert.equal(baixa.entregas, 2, 'A loja deve registrar duas entregas.');
          assert.equal(baixa.endToEndId, endToEndId);
          assert.equal(baixa.valor, '25.90');
          console.log(`PSP e loja → txid ${txid}, X-Pix-Evento ${baixa.evento}, endToEndId ${endToEndId}`);
          console.log('PSP: 2 tentativas, evento entregue. Loja: 2 entregas, 1 baixa de R$ 25,90.');
          return;
        }
      }
      await esperar(250);
    }
    throw new Error(`A reentrega da Cob ${txid} não foi confirmada pelo receptor e pelo PSP em 15 s.`);
  } finally {
    db.close();
  }
}

async function rodar() {
  const [txid] = process.argv.slice(2);
  assert(typeof txid === 'string' && /^[A-Za-z0-9]{26,35}$/.test(txid), 'Informe o PIX_COB_TXID do roteiro mTLS.');
  const chamar = await autenticar('cob.read webhook.write webhook.read simulacao.write', certificadoCliente('cliente'));
  const caminhoCob = `/api/cob/${txid}`;
  const cob = await chamar(caminhoCob, 200);
  assert(cob.txid === txid && cob.status === 'ATIVA' && cob.chave === chaveLoja && cob.valor.original === '25.90',
    'Use a Cob ativa de R$ 25,90 da Loja Exemplo criada no roteiro mTLS.');

  const caminhoWebhook = '/api/webhook/' + encodeURIComponent(chaveLoja);
  await chamar(caminhoWebhook, 200, { method: 'PUT', body: { webhookUrl }, semCorpo: true });
  assert.equal((await chamar(caminhoWebhook, 200)).webhookUrl, webhookUrl);
  console.log(`Webhook de ${chaveLoja} cadastrado em ${webhookUrl}`);

  const pagamento = await chamar('/simulacao/spi/liquidacoes', 201, { method: 'POST', body: { txid } });
  assert.equal(pagamento.txid, txid);
  assert.equal(pagamento.status, 'LIQUIDADA');
  assert.equal(pagamento.codigoSpi, 'ACCC');
  const paga = await chamar(caminhoCob, 200);
  assert.equal(paga.status, 'CONCLUIDA');
  assert.equal(paga.pix?.length, 1);
  assert.equal(paga.pix[0].endToEndId, pagamento.endToEndId);
  console.log(`Cob ${txid} → CONCLUIDA, 1 Pix de R$ 25,90`);

  await conferirEntregas(chamar, txid, pagamento.endToEndId);
}

rodar().catch(erro => {
  console.error(`Falha no roteiro: ${erro.message}`);
  process.exitCode = 1;
});
