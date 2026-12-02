# Convenções dos cenários de uso

- Use a Loja Exemplo. Nas operações por chave Pix, use `loja@example.test`.
- No `README.md` de cada cenário, inclua os pré-requisitos, os comandos Docker a partir da raiz, o resultado esperado e como encerrar.
- Use `compose.yaml` da raiz como base. O complemento `cenarios-de-uso/compose.yaml` monta os roteiros em `/app/cenarios-de-uso` no PSP e retira a publicação da porta no host. Use um projeto Compose próprio ao simular falhas ou avançar o relógio. Quando um roteiro continua com a cobrança de outro, use o mesmo projeto para as duas etapas.
- Nos cenários HTTP, execute `rodar.mjs` com o Node do PSP por `docker compose exec -T psp node`. Nos cenários com mTLS, use o serviço `cliente-mtls` para apresentar os certificados de cliente na rede do Compose. O módulo `cliente.mjs` usa as credenciais configuradas no container, verifica o status HTTP de cada chamada e imprime apenas o método, a rota e o status.
- Registre os identificadores e as mudanças de estado que o leitor precisa conferir. Devolva um código de saída diferente de zero quando uma verificação falhar.

## Roteiros

1. [Primeiro Pix](01-primeiro-pix/README.md)
2. [mTLS](02-mtls/README.md)
3. [Webhook de pagamento](03-webhook/README.md)
4. [Pix Automático](04-pix-automatico/README.md)
