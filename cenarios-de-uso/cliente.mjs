import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request } from 'node:https';
import { json } from 'node:stream/consumers';

export const chaveLoja = 'loja@example.test';

const base = 'http://127.0.0.1:8080';
const baseMtls = 'https://psp:8080';

export function certificadoCliente(nome) {
  return {
    ca: readFileSync('/certificados/ca.pem'),
    cert: readFileSync(`/certificados/${nome}.pem`),
    key: readFileSync(`/certificados/${nome}.key`),
  };
}

function enviarMtls(caminho, { method, headers, body, tls, signal }) {
  return new Promise((resolve, reject) => {
    const chamada = request(baseMtls + caminho, { ...tls, method, headers, signal, agent: false }, resolve);
    chamada.on('error', reject);
    chamada.end(body);
  });
}

export async function requisitar(caminho, status, { method = 'GET', headers = {}, body, tls, semCorpo = status === 204 } = {}) {
  if (body instanceof URLSearchParams) {
    headers = { ...headers, 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' };
    body = body.toString();
  } else if (body !== undefined) {
    headers = { ...headers, 'Content-Type': 'application/json' };
    body = JSON.stringify(body);
  }
  const signal = AbortSignal.timeout(15000);
  const resposta = tls
    ? await enviarMtls(caminho, { method, headers, body, tls, signal })
    : await fetch(base + caminho, { method, headers, body, signal });
  const recebido = resposta.statusCode ?? resposta.status;
  // O roteiro mTLS reserva a saída padrão para o txid.
  const registrar = tls ? console.error : console.log;
  if (tls && (recebido !== status || semCorpo)) resposta.resume();
  assert.equal(recebido, status, `${method} ${caminho}: esperado HTTP ${status}, recebido ${recebido}`);
  registrar(`${method} ${caminho} → HTTP ${recebido}`);
  if (semCorpo) return;
  try {
    return await (tls ? json(resposta) : resposta.json());
  } catch {
    throw new Error(`${method} ${caminho}: falha ao ler a resposta JSON.`);
  }
}

export async function autenticar(escopos, tls) {
  const credenciais = Buffer.from(`${process.env.PIX_CLIENT_ID}:${process.env.PIX_CLIENT_SECRET}`).toString('base64');
  const { access_token: token } = await requisitar('/oauth/token', 200, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + credenciais },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope: escopos }),
    tls,
  });
  assert(typeof token === 'string' && token.length > 0, 'O PSP deve emitir um token OAuth.');
  return (caminho, status, opcoes) => requisitar(caminho, status, {
    ...opcoes, tls: opcoes?.tls ?? tls, headers: { Authorization: 'Bearer ' + token },
  });
}
