# 01 — Primeiro Pix

A Loja Exemplo vai receber dois Pix simulados de R$ 25,90. No primeiro, você acompanha a liquidação do início ao fim. No segundo, você recupera a confirmação que se perdeu depois que o SPI liquidou o pagamento.

## Subir o laboratório

Use Docker Compose e um `openapi.yaml` consolidado. O arquivo fica na raiz do clone `pix-api` e também está disponível nos releases da API Pix. Execute na raiz do `pix-psp`. Com os clones lado a lado, use os comandos abaixo. Se o arquivo estiver em outro lugar, informe o caminho em `PIX_OPENAPI`. [Releases da API Pix](https://github.com/bacen/pix-api/releases)

```sh
export PIX_OPENAPI="${PIX_OPENAPI:-../pix-api/openapi.yaml}"
primeiro_pix() {
  docker compose -p pix-psp-primeiro-pix -f compose.yaml -f cenarios-de-uso/compose.roteiros.yaml "$@"
}

primeiro_pix up -d --build --wait
primeiro_pix ps
```

Confira se `psp` e `spi` aparecem como `healthy`. O `psp` atende as chamadas à API Pix e simula os papéis de pagador e recebedor. O `spi` simula a liquidação entre os participantes. O projeto `pix-psp-primeiro-pix` usa volumes próprios e se comunica pela rede do Compose.

## Executar o roteiro

Na mesma sessão de terminal, execute o roteiro com o Node que já vem na imagem do PSP.

```sh
primeiro_pix exec -T psp node /app/cenarios-de-uso/01-primeiro-pix/rodar.mjs
```

O roteiro mostra a versão do contrato que o PSP carregou e obtém um token OAuth com as credenciais configuradas no container. Em seguida, executa e verifica estas chamadas.

| Etapa | Chamada | O que conferir |
| --- | --- | --- |
| Criar a Cob de R$ 25,90 | `POST /api/cob` | HTTP 201 com o `txid` da cobrança. |
| Consultar a Cob | `GET /api/cob/{txid}` | HTTP 200 e estado `ATIVA`. |
| Pagar pelo SPI simulado | `POST /simulacao/spi/liquidacoes` com o `txid` | HTTP 201, operação `LIQUIDADA` e `endToEndId` do pagamento. |
| Conferir o pagamento | `GET /api/cob/{txid}` e `GET /api/pix/{endToEndId}` | Cob `CONCLUIDA` com um único Pix de R$ 25,90. |

### Acompanhar a ordem nos XMLs

Use o `txid` para localizar a cobrança e o `endToEndId` para acompanhar a ordem. O roteiro consulta `GET /simulacao/spi/liquidacoes/{endToEndId}` e imprime os XMLs gerados para a operação.

| Mensagem | Momento | Campos para conferir |
| --- | --- | --- |
| `pacs.008` do PSP pagador para o SPI | O PSP pagador envia a ordem. | `EndToEndId`, `TxId` e `IntrBkSttlmAmt` com `Ccy="BRL"` e valor `25.90`. |
| `pacs.002` do PSP recebedor para o SPI | Após receber a ordem encaminhada, o PSP recebedor aceita prosseguir. | `OrgnlEndToEndId` da ordem e `TxSts` igual a `ACSP`. |
| `pacs.002` do SPI para cada PSP | Após liquidar a ordem, o SPI confirma o resultado ao pagador e ao recebedor. | O mesmo `OrgnlEndToEndId`, `TxSts` igual a `ACCC` e a hora efetiva em `FctvIntrBkSttlmDt`. |

Em cada XML, o `AppHdr` identifica o remetente em `Fr` e o destinatário em `To`. Os participantes do laboratório são `99999999` (PSP pagador), `99999011` (PSP recebedor) e `00038166` (SPI).

### Reconciliar uma resposta perdida

O roteiro cria outra Cob de R$ 25,90 e envia seu `txid` com `"cenario":"resposta_perdida"` para `POST /simulacao/spi/liquidacoes`. O SPI liquida a ordem e a resposta se perde no caminho de volta ao PSP. A chamada retorna HTTP 202 e `RESULTADO_DESCONHECIDO`. A Cob continua `ATIVA` e a consulta ao Pix retorna HTTP 404 enquanto o resultado estiver pendente.

O roteiro usa o `endToEndId` recebido no HTTP 202 para chamar `POST /simulacao/spi/liquidacoes/{endToEndId}/reconciliar`. O PSP recupera a confirmação original do SPI. O roteiro repete a reconciliação e confere que as duas respostas coincidem, que a Cob está `CONCLUIDA` e que ela tem um único Pix. A ordem e os XMLs recuperados exibem o `endToEndId` recebido antes da reconciliação.

A execução bem-sucedida termina com `Roteiro concluído: duas cobranças, um Pix de R$ 25,90 em cada uma.`. Se uma verificação falhar, o roteiro indica o erro e termina com código diferente de zero. Para acompanhar o mesmo pagamento nos logs dos serviços, copie o `endToEndId` da saída e procure por ele em `primeiro_pix logs psp spi`.

## Encerrar o exercício

```sh
primeiro_pix down
```

Esse comando encerra os containers e conserva os volumes do cenário para uma consulta futura. Quando quiser apagar as cobranças e as ordens salvas nesse projeto, execute `primeiro_pix down --volumes`.
