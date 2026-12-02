import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { DatabaseSync } from 'node:sqlite';
import { json } from 'node:stream/consumers';
import { chaveLoja } from '../cliente.mjs';

const ca = readFileSync('/certificados/ca.pem');
const cert = readFileSync('/certificados/receptor.pem');
const key = readFileSync('/certificados/receptor.key');
const certificadoPsp = new X509Certificate(readFileSync('/certificados/webhook.pem'));

const db = new DatabaseSync('/data/baixas.sqlite', { timeout: 1000 });
db.exec(`
  CREATE TABLE IF NOT EXISTS baixas (
    evento TEXT PRIMARY KEY, txid TEXT NOT NULL, endToEndId TEXT NOT NULL,
    valor TEXT NOT NULL, entregas INTEGER NOT NULL DEFAULT 1
  ) STRICT
`);
// A baixa e o contador ficam no mesmo registro. Somente o contador muda na reentrega.
const registrar = db.prepare(`
  INSERT INTO baixas (evento, txid, endToEndId, valor) VALUES (?, ?, ?, ?)
  ON CONFLICT (evento) DO UPDATE SET entregas = entregas + 1
  WHERE txid = excluded.txid AND endToEndId = excluded.endToEndId AND valor = excluded.valor
  RETURNING entregas
`);

const servidor = createServer({ ca, cert, key, requestCert: true, rejectUnauthorized: true }, async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/webhook/pix') return res.writeHead(404).end();
  const certificado = req.socket.getPeerCertificate().fingerprint256;
  if (!req.socket.authorized || certificado !== certificadoPsp.fingerprint256) return res.writeHead(403).end();

  const evento = req.headers['x-pix-evento'];
  let pix;
  try {
    ({ pix } = await json(req));
  } catch {
    return res.writeHead(400).end();
  }
  if (typeof evento !== 'string' || !/^[1-9]\d*$/.test(evento) || !Array.isArray(pix) || pix.length !== 1) {
    return res.writeHead(400).end();
  }
  const { txid, endToEndId, valor, chave } = pix[0] ?? {};
  if (chave !== chaveLoja || typeof txid !== 'string' || !/^[A-Za-z0-9]{26,35}$/.test(txid) ||
      typeof endToEndId !== 'string' || !/^E[A-Za-z0-9]{31}$/.test(endToEndId) || valor !== '25.90') {
    return res.writeHead(400).end();
  }

  let baixa;
  try {
    baixa = registrar.get(evento, txid, endToEndId, valor);
  } catch (erro) {
    console.error(`Falha ao gravar a baixa do evento ${evento}: ${erro.message}`);
    return res.writeHead(500).end();
  }
  if (!baixa) return res.writeHead(409).end();
  const { entregas } = baixa;
  const statusHttp = entregas === 1 ? 503 : 204;
  console.log('loja webhook_pix', JSON.stringify({
    evento, txid, endToEndId, tentativa: entregas, baixaRegistrada: entregas === 1, statusHttp,
    certificadoCliente: certificadoPsp.subject,
  }));
  res.writeHead(statusHttp).end();
});

servidor.listen(8091, '0.0.0.0', () => console.log('Receptor HTTPS da Loja Exemplo pronto na porta 8091.'));
