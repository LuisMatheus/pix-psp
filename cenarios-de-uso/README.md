# Convenções dos cenários de uso

- Use a Loja Exemplo. Nas operações por chave Pix, use `loja@example.test`.
- No `README.md` de cada cenário, inclua os pré-requisitos, os comandos Docker a partir da raiz, o resultado esperado e como encerrar.
- Nos cenários HTTP, execute `rodar.mjs` com o Node do PSP por `docker compose exec -T psp node`. Nos cenários com mTLS, use o serviço `cliente-mtls` para apresentar os certificados de cliente na rede do Compose. O módulo `cliente.mjs` usa as credenciais configuradas no container, verifica o status HTTP de cada chamada e imprime apenas o método, a rota e o status.
- Registre os identificadores e as mudanças de estado que o leitor precisa conferir. Devolva um código de saída diferente de zero quando uma verificação falhar.

## Docker Compose

Execute os comandos na raiz do `pix-psp`. O primeiro `-f` aponta para o `compose.yaml` da raiz, que sobe o PSP e o SPI. O Docker Compose resolve os caminhos relativos dos arquivos seguintes a partir dessa raiz. Por exemplo, o volume `./cenarios-de-uso:/app/cenarios-de-uso:ro` monta esta pasta do repositório naquele caminho dentro do container, em modo somente leitura. [Como o Docker Compose combina arquivos](https://docs.docker.com/compose/how-tos/multiple-compose-files/merge/#merging-rules)

| Complemento | Onde é usado |
| --- | --- |
| [compose.roteiros.yaml](compose.roteiros.yaml) | Todos os roteiros. Monta os scripts no PSP e remove a publicação da porta no host. |
| [compose.cliente-mtls.yaml](compose.cliente-mtls.yaml) | mTLS e webhook, junto com o [Compose de TLS do laboratório](../laboratorio/tls/compose.mtls.yaml). Acrescenta o container que apresenta os certificados de cliente. |
| [compose.receptor-webhook.yaml](compose.receptor-webhook.yaml) | Webhook. Acrescenta o receptor HTTPS e o volume com o registro de baixas. |

O Primeiro Pix usa apenas o complemento de roteiros. O Pix Automático usa o mesmo complemento e ativa o relógio simulado pela variável `PIX_RELOGIO_SIMULADO=1`. Cada exercício usa um projeto Compose próprio, com exceção de mTLS e webhook, que usam o mesmo projeto por padrão para continuar com a mesma cobrança.

## Roteiros

1. [Primeiro Pix](01-primeiro-pix/README.md)
2. [mTLS](02-mtls/README.md)
3. [Webhook de pagamento](03-webhook/README.md)
4. [Pix Automático](04-pix-automatico/README.md)
