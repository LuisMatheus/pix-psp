import assert from 'node:assert/strict';
import { autenticar, certificadoCliente, chaveLoja, requisitar } from '../cliente.mjs';

async function rodar() {
  const a = certificadoCliente('cliente');
  const b = certificadoCliente('cliente-alternativo');

  console.error('Certificado A (cliente.pem) → verificar o laboratório');
  const saude = await requisitar('/saude', 200, { tls: a });
  assert(saude.status === 'ok' && saude.versao, 'O PSP deve informar a versão do contrato.');
  console.error(`Contrato da API Pix carregado: ${saude.versao}`);

  console.error('Certificado A (cliente.pem) → obter o token A');
  const chamar = await autenticar('cob.write cob.read', a);
  const opcoes = {
    method: 'POST',
    body: { calendario: { expiracao: 86400 }, valor: { original: '25.90' }, chave: chaveLoja },
  };

  console.error('Certificado A (cliente.pem) + token A → criar a Cob da Loja Exemplo');
  const { txid } = await chamar('/api/cob', 201, opcoes);
  assert(typeof txid === 'string' && /^[a-zA-Z0-9]{26,35}$/.test(txid), 'A Cob deve retornar um txid válido.');

  console.error('Certificado B (cliente-alternativo.pem) + token A → repetir a criação');
  const rejeicao = await chamar('/api/cob', 401, { ...opcoes, tls: b });
  assert(rejeicao.detail === 'Token vinculado a outro certificado.', 'O PSP deve rejeitar o vínculo do token A com B.');
  console.error('O PSP reconheceu o certificado B, mas o token está vinculado a A.');

  console.error('Certificado A (cliente.pem) + token A → consultar a Cob para o webhook');
  const cob = await chamar(`/api/cob/${txid}`, 200);
  assert(cob.txid === txid && cob.status === 'ATIVA' && cob.chave === chaveLoja && cob.valor.original === '25.90',
    'A Cob original da Loja Exemplo deve estar ativa, com o mesmo txid e valor.');
  console.error(`Cob ${txid} da Loja Exemplo → ATIVA, R$ 25,90`);
  console.log(txid);
}

rodar().catch(erro => {
  console.error(`Falha no roteiro: ${erro.message}`);
  process.exitCode = 1;
});
