# TODO — Primeiro Pix com Docker

O objetivo do [guia do laboratório](README.md) é permitir que alguém que tenha Docker Compose e o contrato da API Pix faça um pagamento simulado e identifique a mensagem que confirmou a liquidação.

- [x] **Subir o laboratório.** Mostrar onde obter o `openapi.yaml` consolidado e como apontar `PIX_OPENAPI` para ele. Orientar o leitor a executar `docker compose up --build --wait` e conferir com `docker compose ps` que os dois serviços estão saudáveis. Explicar o papel de cada um: `psp` atende as chamadas da API e `spi` simula a liquidação entre os participantes.
- [x] **Guiar um pagamento de R$ 25,90.** Usar o Node já disponível no container para obter o token, criar uma cobrança, conferir o estado `ATIVA`, pagá-la por `POST /simulacao/spi/liquidacoes` e consultar a cobrança `CONCLUIDA`. Mostrar como usar o `txid` para localizar a cobrança e o `endToEndId` para acompanhar o pagamento.
- [x] **Ler os XMLs desse pagamento.** Exibir a ordem `pacs.008` gerada durante o exercício. Nas respostas `pacs.002`, identificar quem enviou cada mensagem e em que momento: o PSP recebedor aceita o prosseguimento com `ACSP` e o SPI confirma a liquidação com `ACCC`.
- [x] **Recuperar uma resposta perdida.** Criar outra cobrança e usar o cenário `resposta_perdida`. Conferir que a operação ficou em `RESULTADO_DESCONHECIDO` e a cobrança continua `ATIVA`. Reconciliar pelo mesmo `endToEndId` e confirmar que a cobrança passou a `CONCLUIDA` com um único Pix.

## Certificados e TLS do laboratório

- [x] Mover `certificados-laboratorio.sh` para `laboratorio/tls/gerar-certificados.sh` e o `compose.mtls.yaml` da raiz para `laboratorio/tls/compose.mtls.yaml`. Gerar as credenciais em `laboratorio/tls/certificados/`, diretório ignorado pelo Git. Manter em `src/tls.mjs` o código que usa os certificados no PSP.
- [x] Adicionar ao Compose o serviço `gerar-certificados`. Na primeira execução, gerar a CA e os certificados antes de iniciar o PSP. Nas seguintes, reutilizar as credenciais válidas. Reservar a chave privada da CA ao gerador e montar em cada serviço apenas os arquivos de que ele precisa.
- [x] Ajustar os caminhos em `tests/compose.mtls.yaml` e fazer `tests/rodar.sh` usar o gerador do Compose. Verificar o fluxo com `sh tests/rodar.sh mtls`.
- [x] **Atualizar o [README principal](README.md)** na seção “Perfil de segurança com mTLS”. Substituir a geração manual via OpenSSL pelo comando `docker compose -f compose.yaml -f laboratorio/tls/compose.mtls.yaml up -d --build --wait`, executado na raiz com `PIX_OPENAPI` definido. Atualizar o caminho de `CERTS` nos exemplos de cliente e explicar quando o Compose gera e reutiliza os certificados.

## Melhorar os logs de execução

- [x] Melhorar os logs de execução do projeto a fim de adicionar mais transparência e legibilidade aos desenvolvedores que estão aprendendo como o projeto funciona.

## Cenários de uso

- [x] Criar `cenarios-de-uso/` na raiz e iniciar o índice em ordem de leitura no README principal.
- [x] Estabelecer as convenções dos roteiros e aplicá-las ao Primeiro Pix. Usar a Loja Exemplo, o `compose.yaml` da raiz, chamadas de dentro do container e um projeto Compose próprio para a falha simulada. Documentar o ponto de partida, o comando Docker, a saída esperada e como encerrar.
- [x] Adicionar um roteiro executável com os passos, as verificações e os logs do Primeiro Pix.
- [ ] Integrar os cenários 03 e 04 ao índice e aplicar as mesmas convenções. Acrescentar serviços quando o exercício precisar deles, como o receptor de webhooks. Reaproveitar `laboratorio/tls/compose.mtls.yaml` para os canais com certificado e usar projeto Compose próprio para simular falhas ou avançar o relógio.

### 01 — Primeiro Pix

- [x] Escrever `cenarios-de-uso/01-primeiro-pix/README.md` com as etapas acima. O leitor deve conseguir localizar, pelo mesmo `endToEndId`, a ordem de R$ 25,90 e a confirmação do SPI, inclusive depois de reconciliar uma resposta perdida.

### 02 — mTLS

- [x] Escrever `cenarios-de-uso/02-mtls/README.md` e adicionar o cenário ao índice. Usar os certificados emitidos pelo serviço `gerar-certificados` do laboratório.
- [x] Obter um token com o certificado A da loja. Usar esse token para criar uma cobrança, observar `201` e guardar o `txid` para o roteiro de webhook. Repetir com o mesmo token e o certificado B, também cadastrado, e observar `401`. Identificar o certificado apresentado em cada passo sem exibir chaves privadas nem o token.

### 03 — Webhook de pagamento

- [ ] Escrever `cenarios-de-uso/03-webhook/README.md`. Após o roteiro de mTLS, cadastrar o webhook para a chave da loja e liquidar a cobrança criada com o certificado A. Conferir se o `txid` recebido na notificação corresponde ao da cobrança. Mostrar que agora o PSP inicia a conexão e que o receptor HTTPS da loja verifica o certificado apresentado pelo PSP.
- [ ] Fazer o receptor registrar a baixa e responder `503` na primeira entrega. Na reentrega, reconhecer o evento já processado e responder `204`. Mostrar nas duas pontas o mesmo `X-Pix-Evento` (identificador local do simulador) e conferir o resultado no registro da loja: duas entregas, uma baixa.

### 04 — Pix Automático

- [ ] Escrever `cenarios-de-uso/04-pix-automatico/README.md` com uma mensalidade de R$ 49,90 pela Jornada 1. Criar a recorrência, solicitar autorização e observar a recusa ao tentar criar a cobrança antes da aprovação. Depois de aprovar, criar a CobR, confirmar o agendamento, avançar o relógio simulado ao vencimento e liquidar por `/simulacao/liquidacoes`.
- [ ] Repetir com uma falha e uma recorrência que permita retentativa. Mostrar lado a lado o `idRec` do acordo, o `txid` da mensalidade e o `endToEndId` de cada tentativa. Ao final, conferir que a cobrança foi concluída com o mesmo `txid`, duas tentativas e um único pagamento.
