# 02 — mTLS

A Loja Exemplo, com a chave `loja@example.test`, vai criar uma cobrança de R$ 25,90. O PSP emite um token OAuth vinculado ao certificado A da loja. Você vai usar esse mesmo token com o certificado B, também cadastrado, e conferir a rejeição. A cobrança fica ativa para o próximo cenário, Webhook de pagamento.

## Subir o laboratório

Use Docker Compose e um `openapi.yaml` consolidado. O arquivo fica na raiz do clone `pix-api` e também está disponível nos releases da API Pix. Execute na raiz do `pix-psp`. Com os clones lado a lado, use os comandos abaixo. Se o arquivo estiver em outro lugar, informe o caminho em `PIX_OPENAPI`. [Releases da API Pix](https://github.com/bacen/pix-api/releases)

```sh
export PIX_OPENAPI=../pix-api/openapi.yaml
pix_mtls() {
  docker compose -p pix-psp-cenarios-mtls -f compose.yaml \
    -f cenarios-de-uso/compose.yaml -f laboratorio/tls/compose.mtls.yaml \
    -f cenarios-de-uso/02-mtls/compose.yaml "$@"
}

pix_mtls up -d --build --wait psp
pix_mtls ps
```

Confira se `psp` e `spi` aparecem como `healthy`. O serviço `gerar-certificados` emite ou reutiliza a CA e os certificados cadastrados `cliente.pem` (A) e `cliente-alternativo.pem` (B). O container `cliente-mtls` usa a CA para verificar o PSP em `https://psp:8080` pela rede do Compose. As chaves A e B são montadas em modo somente leitura no container cliente.

## Executar somente o cenário mTLS

Com o projeto em execução, rode este trecho. O comando exibe as etapas e coloca o `txid` validado em `PIX_COB_TXID` na sessão atual.

```sh
PIX_COB_TXID=$(pix_mtls run --rm --no-deps -T cliente-mtls) &&
  export PIX_COB_TXID &&
  printf 'txid para o webhook = %s\n' "$PIX_COB_TXID"
```

| Certificado | Chamada | O que conferir |
| --- | --- | --- |
| A | `POST /oauth/token` | HTTP 200 com um token vinculado ao certificado A. |
| A com o token A | `POST /api/cob` | HTTP 201 com o `txid` da Cob de R$ 25,90. |
| B com o mesmo token A | `POST /api/cob` com o mesmo corpo | HTTP 401 porque o token está vinculado a outro certificado. |
| A com o token A | `GET /api/cob/{txid}` | HTTP 200 com o mesmo `txid` e estado `ATIVA`. |

O roteiro também mostra a versão do contrato carregado pelo PSP. A saída exibe os nomes dos certificados, os status HTTP e o `txid`. O cliente usa o token, o segredo OAuth e as chaves privadas internamente. Se uma verificação falhar, o roteiro termina com código diferente de zero e a variável fica vazia. Cada execução bem-sucedida cria uma nova cobrança.

## Continuar no cenário de webhook

Mantenha o projeto `pix-psp-cenarios-mtls` em execução e use o `PIX_COB_TXID` na mesma sessão. Se trocar de terminal, copie o `txid` mostrado, defina a variável com esse valor e carregue novamente a função `pix_mtls`. Ao acrescentar o receptor, use o mesmo nome de projeto e os mesmos arquivos Compose para reutilizar os volumes do PSP e do SPI. O próximo roteiro pode obter um novo token com o certificado A e liquidar essa Cob pelo `txid`.

A cobrança expira 24 horas após a criação. Se precisar de uma Cob nova, execute novamente somente o trecho mTLS e use o novo `txid`.

## Encerrar o exercício

```sh
pix_mtls down
```

O comando encerra os containers e conserva os volumes. Para retomar a mesma cobrança, suba o projeto com a mesma função e use o `txid` que você guardou. Quando quiser apagar os dados do exercício, execute `pix_mtls down --volumes`.
