import assert from 'node:assert/strict';
import { autenticar, requisitar } from '../cliente.mjs';

const valor = '49.90';
const devedor = { cpf: '12345678901', nome: 'Cliente Exemplo' };

async function avancarRelogio(chamar, data) {
  const relogio = await chamar('/simulacao/relogio', 200, { method: 'POST', body: { data } });
  assert.equal(relogio.data, data);
  console.log(`Relógio simulado → ${data}`);
}

async function criarCobranca(chamar, { contrato, vencimento, expiracao, politicaRetentativa }) {
  const rec = await chamar('/api/rec', 201, {
    method: 'POST',
    body: {
      vinculo: { contrato, objeto: 'Mensalidade Loja Exemplo', devedor },
      calendario: { dataInicial: vencimento, periodicidade: 'MENSAL' },
      valor: { valorRec: valor },
      politicaRetentativa,
    },
  });
  const { idRec } = rec;
  assert.equal(rec.status, 'CRIADA');
  assert.equal(rec.calendario.periodicidade, 'MENSAL');
  assert.equal(rec.valor.valorRec, valor);
  assert.equal(rec.politicaRetentativa, politicaRetentativa);
  console.log(`Recorrência ${idRec} → CRIADA, R$ 49,90 por mês, ${politicaRetentativa}`);

  const solicitacao = await chamar('/api/solicrec', 201, {
    method: 'POST',
    body: {
      idRec,
      calendario: { dataExpiracaoSolicitacao: expiracao },
      destinatario: { ispbParticipante: '99999999', conta: '12345', cpf: devedor.cpf },
    },
  });
  assert.equal(solicitacao.idRec, idRec);
  assert.equal(solicitacao.status, 'ENVIADA');
  console.log(`Solicitação ${solicitacao.idSolicRec} → ENVIADA`);

  const body = {
    idRec,
    calendario: { dataDeVencimento: vencimento },
    valor: { original: valor },
    ajusteDiaUtil: false,
    recebedor: { conta: '54321', tipoConta: 'CORRENTE' },
  };
  const recusa = await chamar('/api/cobr', 400, { method: 'POST', body });
  assert.equal(recusa.detail, 'A recorrência precisa estar aprovada.');
  console.log(`CobR recusada. ${recusa.detail}`);

  await chamar(`/simulacao/rec/${idRec}/decisao`, 200, {
    method: 'POST', body: { status: 'APROVADA' },
  });
  const aprovada = await chamar(`/api/rec/${idRec}`, 200);
  assert.equal(aprovada.status, 'APROVADA');
  assert.equal(aprovada.ativacao.tipoJornada, 'JORNADA_1');
  const aceita = await chamar(`/api/solicrec/${solicitacao.idSolicRec}`, 200);
  assert.equal(aceita.idRec, idRec);
  assert.equal(aceita.status, 'ACEITA');
  console.log(`Recorrência ${idRec} → APROVADA na JORNADA_1, solicitação ACEITA`);

  const criada = await chamar('/api/cobr', 201, { method: 'POST', body });
  assert.equal(criada.idRec, idRec);
  assert.equal(criada.status, 'CRIADA');
  assert.equal(criada.valor.original, valor);
  console.log(`CobR ${criada.txid} → CRIADA, vencimento em ${vencimento}`);

  const ativa = await chamar(`/api/cobr/${criada.txid}`, 200);
  assert.equal(ativa.status, 'ATIVA');
  assert.equal(ativa.tentativas.length, 1);
  assert.equal(ativa.tentativas[0].tipo, 'AGND');
  assert.equal(ativa.tentativas[0].dataLiquidacao, vencimento);
  return ativa;
}

async function confirmarAgendamento(chamar, { txid, tentativas }) {
  const tentativa = tentativas.at(-1);
  assert.equal(tentativa.status, 'SOLICITADA');
  const { endToEndId, tipo, dataLiquidacao } = tentativa;
  assert.match(endToEndId, /^E[A-Za-z0-9]{31}$/);
  console.log(`Tentativa ${tipo} ${endToEndId} → SOLICITADA para ${dataLiquidacao}`);

  const agendada = await chamar(`/simulacao/cobr/${txid}/agendamento`, 200, {
    method: 'POST', body: { endToEndId },
  });
  assert.equal(agendada.txid, txid);
  assert.equal(agendada.tentativas.length, tentativas.length);
  assert.equal(agendada.tentativas.at(-1).endToEndId, endToEndId);
  assert.equal(agendada.tentativas.at(-1).status, 'AGENDADA');
  console.log(`Tentativa ${tipo} ${endToEndId} → AGENDADA`);
  return agendada;
}

async function liquidar(chamar, { idRec, txid, tentativas }, inicio, fim) {
  const { endToEndId } = tentativas.at(-1);
  const pix = await chamar('/simulacao/liquidacoes', 201, { method: 'POST', body: { txid } });
  assert.equal(pix.txid, txid);
  assert.equal(pix.endToEndId, endToEndId);
  assert.equal(pix.valor, valor);
  assert.equal(pix.horario, fim);

  const concluida = await chamar(`/api/cobr/${txid}`, 200);
  assert.equal(concluida.idRec, idRec);
  assert.equal(concluida.txid, txid);
  assert.equal(concluida.status, 'CONCLUIDA');
  assert.deepEqual(concluida.pix, [pix]);
  assert.deepEqual(
    concluida.tentativas.map(({ endToEndId, status, tipo }) => ({ endToEndId, status, tipo })),
    tentativas.map(tentativa => ({
      endToEndId: tentativa.endToEndId,
      status: tentativa.endToEndId === endToEndId ? 'PAGA' : tentativa.status,
      tipo: tentativa.tipo,
    })),
  );
  const consulta = new URLSearchParams({ inicio, fim, txid });
  const recebidos = await chamar(`/api/pix?${consulta}`, 200);
  assert.equal(recebidos.parametros.paginacao.quantidadeTotalDeItens, 1);
  assert.deepEqual(recebidos.pix, [pix]);
  console.log(`CobR ${txid} → CONCLUIDA, ${tentativas.length} tentativa(s), 1 Pix de R$ 49,90`);
  return concluida;
}

async function rodar() {
  const saude = await requisitar('/saude', 200);
  assert.equal(saude.status, 'ok');
  assert(saude.versao, 'O PSP deve informar a versão do contrato.');
  console.log(`Contrato da API Pix carregado: ${saude.versao}`);
  const chamar = await autenticar('rec.write rec.read solicrec.write solicrec.read cobr.write cobr.read pix.read simulacao.write');

  const hoje = new Date();
  hoje.setUTCHours(12, 0, 0, 0);
  const horario = dias => new Date(hoje.getTime() + dias * 86400000).toISOString();
  const data = dias => horario(dias).slice(0, 10);
  await avancarRelogio(chamar, horario(0));

  console.log('\nPrimeira mensalidade');
  const primeira = await criarCobranca(chamar, {
    contrato: 'ASSINATURA-01', vencimento: data(2), expiracao: horario(1), politicaRetentativa: 'NAO_PERMITE',
  });
  const primeiraAgendada = await confirmarAgendamento(chamar, primeira);
  await avancarRelogio(chamar, horario(2));
  const primeiraPaga = await liquidar(chamar, primeiraAgendada, horario(0), horario(2));

  console.log('\nSegunda mensalidade com retentativa');
  const segunda = await criarCobranca(chamar, {
    contrato: 'ASSINATURA-02', vencimento: data(4), expiracao: horario(3), politicaRetentativa: 'PERMITE_3R_7D',
  });
  const { txid, idRec } = segunda;
  assert.notEqual(idRec, primeira.idRec);
  assert.notEqual(txid, primeira.txid);
  const segundaAgendada = await confirmarAgendamento(chamar, segunda);
  const original = segundaAgendada.tentativas[0];
  await avancarRelogio(chamar, horario(4));
  const falhou = await chamar(`/simulacao/cobr/${txid}/falha`, 200, { method: 'POST' });
  assert.equal(falhou.txid, txid);
  assert.equal(falhou.status, 'ATIVA');
  assert.equal(falhou.tentativas[0].endToEndId, original.endToEndId);
  assert.equal(falhou.tentativas[0].status, 'EXPIRADA');
  await chamar(`/api/pix/${original.endToEndId}`, 404);
  console.log(`Tentativa AGND ${original.endToEndId} → EXPIRADA, sem pagamento`);

  const retentativa = await chamar(`/api/cobr/${txid}/retentativa/${data(5)}`, 201, { method: 'POST' });
  assert.equal(retentativa.idRec, idRec);
  assert.equal(retentativa.txid, txid);
  assert.equal(retentativa.tentativas.length, 2);
  assert.deepEqual(retentativa.tentativas[0], falhou.tentativas[0]);
  const nova = retentativa.tentativas[1];
  assert.equal(nova.tipo, 'NTAG');
  assert.equal(nova.dataLiquidacao, data(5));
  assert.notEqual(nova.endToEndId, original.endToEndId);

  const retentativaAgendada = await confirmarAgendamento(chamar, retentativa);
  await avancarRelogio(chamar, horario(5));
  const segundaPaga = await liquidar(chamar, retentativaAgendada, horario(2), horario(5));
  assert.equal(segundaPaga.tentativas[0].status, 'EXPIRADA');

  console.table([primeiraPaga, segundaPaga].flatMap(({ idRec, txid, tentativas }) =>
    tentativas.map(({ endToEndId, tipo, status }) => ({ idRec, txid, endToEndId, tipo, status })),
  ));
  console.log('Roteiro concluído: duas CobR de R$ 49,90, um Pix por cobrança e duas tentativas na segunda.');
}

rodar().catch(erro => {
  console.error(`Falha no roteiro: ${erro.message}`);
  process.exitCode = 1;
});
