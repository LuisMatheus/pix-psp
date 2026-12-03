# 03 — Webhook de pagamento

A Loja Exemplo vai registrar a baixa da [Cob de R$ 25,90 criada no roteiro mTLS](../02-mtls/README.md). A loja cadastra o webhook com o certificado A e liquida a cobrança no SPI simulado. Para entregar a notificação, o PSP inicia uma nova conexão HTTPS e apresenta seu próprio certificado de cliente, `webhook.pem`.

## Subir o receptor HTTPS

Use Docker Compose, o `openapi.yaml` consolidado e o `PIX_COB_TXID` do roteiro mTLS. Execute na raiz do `pix-psp`. O exemplo aponta para o contrato no clone vizinho. Se você usou outro caminho no mTLS, mantenha esse caminho.

```sh
export PIX_OPENAPI="${PIX_OPENAPI:-../pix-api/openapi.yaml}"
pix_webhook() {
  docker compose -p "${PIX_WEBHOOK_PROJETO:-pix-psp-cenarios-mtls}" -f compose.yaml \
    -f cenarios-de-uso/compose.roteiros.yaml -f laboratorio/tls/compose.mtls.yaml \
    -f cenarios-de-uso/compose.cliente-mtls.yaml -f cenarios-de-uso/compose.receptor-webhook.yaml "$@"
}

pix_webhook up -d --build --wait psp verificacao
pix_webhook ps
```

Confira se `psp`, `spi` e `verificacao` aparecem como `healthy`. O nome padrão reaproveita os volumes do cenário 02 e mantém o exercício isolado dos outros projetos Compose. Para começar com volumes próprios para este exercício, defina `export PIX_WEBHOOK_PROJETO=pix-psp-cenarios-webhook` antes do `up` e crie a cobrança nesse projeto com o mesmo runner mTLS:

```sh
PIX_COB_TXID=$(pix_webhook run --rm --no-deps -T cliente-mtls) &&
  export PIX_COB_TXID &&
  printf 'txid para o webhook = %s\n' "$PIX_COB_TXID"
```

O serviço `verificacao` usa o par `receptor.pem` e `receptor.key` gerado pelo laboratório para o nome DNS `verificacao`. O PSP verifica o nome do receptor e a cadeia até a CA do laboratório. O receptor exige um certificado de cliente válido dessa CA e compara sua impressão digital com a do certificado público `webhook.pem`. A chave privada desse certificado fica com o PSP. As conexões acontecem na rede do projeto, com as portas internas dos containers.

## Cadastrar, liquidar e conferir

```sh
pix_webhook run --rm --no-deps -T --entrypoint node cliente-mtls \
  /app/cenarios-de-uso/03-webhook/rodar.mjs "${PIX_COB_TXID:?execute o roteiro mTLS e guarde o txid}"

pix_webhook logs --no-color psp verificacao
```

O runner usa o certificado A para consultar a Cob ativa e cadastrar `https://verificacao:8091/webhook` para `loja@example.test` com `PUT /api/webhook/{chave}`. Depois de liquidar a Cob em `POST /simulacao/spi/liquidacoes`, ele confirma que ela passou a `CONCLUIDA` com um único Pix. Cada execução precisa de uma Cob ativa.

O PSP envia `POST /webhook/pix` com o `txid` e o `endToEndId` no corpo. A loja grava a baixa no SQLite antes de responder `503` de propósito. Na segunda tentativa, encontra o mesmo `X-Pix-Evento`, incrementa o contador do registro existente e responde `204`. O cabeçalho é um identificador local do simulador.

| Onde olhar | O que conferir |
| --- | --- |
| PSP, log `ordem_spi` | O `txid` da Cob, o `endToEndId` e a confirmação `ACCC`. |
| PSP, log `entrega_webhook` | Mesmo `evento` nas tentativas 1 e 2, com `503` e estado `pendente`, depois `204` e estado `entregue`. |
| Loja, log `webhook_pix` | Mesmo `txid`, `endToEndId` e `evento` nas duas entregas, com certificado de cliente `CN=webhook`. O campo `baixaRegistrada` muda de `true` para `false`. |

O runner confere o mesmo identificador no registro SQLite da loja e em `GET /simulacao/notificacoes` do PSP. A saída final confirma duas entregas e uma baixa de R$ 25,90. Qualquer falha de verificação encerra o runner com código diferente de zero.

## Encerrar o exercício

```sh
pix_webhook down
```

O comando conserva os volumes do PSP, do SPI e do registro de baixas da loja. Quando quiser apagar os dados do projeto usado no exercício, execute `pix_webhook down --volumes` com a mesma função.
