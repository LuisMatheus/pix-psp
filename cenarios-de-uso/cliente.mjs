import assert from 'node:assert/strict';

export const chaveLoja = 'loja@example.test';

const base = 'http://127.0.0.1:8080';

export async function requisitar(caminho, status, { method = 'GET', headers = {}, body } = {}) {
  if (body !== undefined && !(body instanceof URLSearchParams)) {
    headers = { ...headers, 'Content-Type': 'application/json' };
    body = JSON.stringify(body);
  }
  const resposta = await fetch(base + caminho, { method, headers, body, signal: AbortSignal.timeout(15000) });
  assert.equal(resposta.status, status, `${method} ${caminho}: esperado HTTP ${status}, recebido ${resposta.status}`);
  console.log(`${method} ${caminho} → HTTP ${resposta.status}`);
  if (status !== 204) return resposta.json();
}

export async function autenticar(escopos) {
  const credenciais = Buffer.from(`${process.env.PIX_CLIENT_ID}:${process.env.PIX_CLIENT_SECRET}`).toString('base64');
  const { access_token: token } = await requisitar('/oauth/token', 200, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + credenciais },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope: escopos }),
  });
  assert(typeof token === 'string' && token.length > 0, 'O PSP deve emitir um token OAuth.');
  return (caminho, status, opcoes) => requisitar(caminho, status, {
    ...opcoes, headers: { Authorization: 'Bearer ' + token },
  });
}
