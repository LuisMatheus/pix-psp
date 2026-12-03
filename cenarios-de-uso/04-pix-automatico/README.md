# 04 — Pix Automático

A Loja Exemplo recebe mensalidades fixas de R$ 49,90. Na Jornada 1, a loja envia a solicitação de autorização ao pagador. O roteiro usa dois acordos independentes para exercitar um pagamento no vencimento e um pagamento após retentativa. A CobR usa os dados bancários do recebedor.

## Subir o laboratório

Use Docker Compose e um `openapi.yaml` consolidado. Execute na raiz do `pix-psp`. Com os clones lado a lado, o contrato fica no caminho abaixo. Se estiver em outro lugar, ajuste `PIX_OPENAPI`.

```sh
export PIX_OPENAPI="${PIX_OPENAPI:-../pix-api/openapi.yaml}"
pix_automatico() {
  PIX_RELOGIO_SIMULADO=1 docker compose -p pix-psp-pix-automatico -f compose.yaml \
    -f cenarios-de-uso/compose.roteiros.yaml "$@"
}

pix_automatico up -d --build --wait
pix_automatico ps
```

Confira se `psp` e `spi` aparecem como `healthy`. Esse projeto tem rede e volumes próprios e roda sem publicar portas no host. A função `pix_automatico` define `PIX_RELOGIO_SIMULADO=1` apenas nos comandos deste projeto.

## Autorizar, agendar e liquidar

Execute o roteiro com o Node que já vem na imagem do PSP, na mesma sessão de terminal.

```sh
pix_automatico exec -T psp node /app/cenarios-de-uso/04-pix-automatico/rodar.mjs
```

O roteiro exibe a versão do contrato carregado, obtém um token OAuth e define a data inicial do exercício pelo relógio simulado. Na tabela, D é o dia da execução em UTC. O roteiro avança o relógio por `POST /simulacao/relogio` e usa datas corridas para a CobR.

| Etapa | Chamada | O que conferir |
| --- | --- | --- |
| Criar o acordo e pedir autorização em D | `POST /api/rec` e `POST /api/solicrec` | Recorrência `CRIADA` com periodicidade `MENSAL`, valor fixo de R$ 49,90 e solicitação `ENVIADA`. |
| Tentar cobrar antes da aprovação | `POST /api/cobr` | HTTP 400 com o detalhe `A recorrência precisa estar aprovada.` |
| Simular a aprovação do pagador | `POST /simulacao/rec/{idRec}/decisao` | As consultas retornam recorrência `APROVADA` com `tipoJornada` igual a `JORNADA_1` e solicitação `ACEITA`. |
| Criar a mensalidade com vencimento em D+2 | `POST /api/cobr` e `GET /api/cobr/{txid}` | A criação retorna `CRIADA`. Na consulta, a CobR já está `ATIVA` e a tentativa de agendamento original (`AGND`) está `SOLICITADA`. |
| Confirmar o agendamento | `POST /simulacao/cobr/{txid}/agendamento` com o `endToEndId` | Tentativa `AGENDADA`. |
| Avançar para D+2 e liquidar | `POST /simulacao/liquidacoes` com o `txid` | HTTP 201. A CobR passa a `CONCLUIDA` com a tentativa `PAGA` e um Pix de R$ 49,90. |

## Simular uma falha e pagar na retentativa

Em D+2, o roteiro repete a autorização com um acordo que usa a política `PERMITE_3R_7D`. Cria a segunda CobR com vencimento em D+4 e confirma o agendamento original. Na data agendada, chama `POST /simulacao/cobr/{txid}/falha`. A tentativa fica `EXPIRADA`, a cobrança segue `ATIVA` e a consulta ao Pix pelo identificador da tentativa retorna HTTP 404.

O roteiro solicita a retentativa para D+5 em `POST /api/cobr/{txid}/retentativa/{data}`. A nova tentativa tem tipo `NTAG` e um novo `endToEndId`. Após confirmar o agendamento com esse identificador, o roteiro avança o relógio para D+5 e liquida a mesma CobR.

A tabela na saída mostra o `idRec` do acordo, o `txid` da cobrança e o `endToEndId` de cada tentativa. As duas linhas da segunda CobR devem ter o mesmo `idRec` e o mesmo `txid`, com identificadores de tentativa distintos e os estados `EXPIRADA` e `PAGA`.

O roteiro verifica em `GET /api/cobr/{txid}` que a segunda CobR está `CONCLUIDA` com exatamente duas tentativas e um Pix de R$ 49,90. A listagem `GET /api/pix`, filtrada pelo `txid` no período do exercício, também precisa retornar um único Pix, com o `endToEndId` da retentativa. Uma verificação que falhar encerra o roteiro com código diferente de zero. Para localizar a liquidação nos logs do PSP pelo `txid` ou `endToEndId`, execute `pix_automatico logs psp`.

## Encerrar o exercício

```sh
pix_automatico down
```

O comando encerra os containers e conserva os volumes. Para repetir o roteiro, suba o projeto novamente com os comandos acima. O relógio simulado reinicia junto com o processo do PSP. Use `pix_automatico down --volumes` quando quiser apagar os dados do exercício.
