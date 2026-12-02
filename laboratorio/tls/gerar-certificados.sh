#!/bin/sh
set -eu
cd "$(dirname "$0")"
dono_cliente=$(stat -c '%u' .)
uid_psp=$(id -u node)
gid_psp=$(id -g node)
umask 077
mkdir -p certificados
cd certificados

# Projetos Compose distintos reutilizam o mesmo diretório de saída.
exec 9<.
flock -x 9
chown "$(stat -c '%u:%g' ..)" .
chmod 755 .
mkdir -p ca-privada
chmod 700 ca-privada

temporario=$(mktemp -d .gerando.XXXXXX)
renovado=0
limpar() {
  if [ "$?" -ne 0 ] && [ -s "$temporario/openssl.log" ]; then
    cat "$temporario/openssl.log" >&2
  fi
  rm -rf "$temporario"
}
trap limpar EXIT
trap 'exit 1' HUP INT TERM

par_valido() {
  [ -s "$1" ] && [ -s "$2" ] &&
    openssl pkey -in "$2" -check -noout -passin pass: &&
    pub_certificado=$(openssl x509 -in "$1" -pubkey -noout) &&
    pub_chave=$(openssl pkey -in "$2" -pubout -passin pass:) &&
    [ "$pub_certificado" = "$pub_chave" ]
}

ca_cert=ca.pem
ca_chave=ca-privada/ca.key
if ! {
  par_valido "$ca_cert" "$ca_chave" &&
    openssl x509 -in "$ca_cert" -noout -ext basicConstraints | grep -q 'CA:TRUE' &&
    openssl verify -check_ss_sig -CAfile "$ca_cert" -no-CApath -no-CAstore "$ca_cert"
} >/dev/null 2>&1; then
  ca_cert=$temporario/ca.pem
  ca_chave=$temporario/ca.key
  openssl req -x509 -newkey rsa:3072 -nodes -sha256 -days 365 \
    -subj '/CN=CA do laboratorio Pix' -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' \
    -addext 'keyUsage=critical,keyCertSign,cRLSign' -keyout "$ca_chave" -out "$ca_cert" \
    2>>"$temporario/openssl.log"
  renovado=1
fi

manter_ou_emitir() {
  nome=$1
  finalidade=$2
  hostname=$3
  shift 3
  set -- -purpose "$finalidade" "$@"
  if [ -n "$hostname" ]; then
    set -- "$@" -verify_hostname "$hostname"
  fi
  if {
    par_valido "$nome.pem" "$nome.key" &&
      [ "$(openssl x509 -in "$nome.pem" -noout -subject -nameopt RFC2253)" = "subject=CN=$nome" ] &&
      openssl verify -CAfile "$ca_cert" -no-CApath -no-CAstore "$@" "$nome.pem"
  } >/dev/null 2>&1; then
    return
  fi

  prefixo=$temporario/$nome
  printf '%s\n' 'basicConstraints=critical,CA:FALSE' 'keyUsage=critical,digitalSignature' >"$prefixo.ext"
  case "$finalidade" in
    sslserver) printf '%s\n' 'extendedKeyUsage=serverAuth' "subjectAltName=$nomes_servidor" >>"$prefixo.ext" ;;
    sslclient) printf '%s\n' 'extendedKeyUsage=clientAuth' >>"$prefixo.ext" ;;
  esac
  {
    openssl req -new -newkey rsa:2048 -nodes -subj "/CN=$nome" \
      -keyout "$prefixo.key" -out "$prefixo.csr"
    openssl x509 -req -in "$prefixo.csr" -CA "$ca_cert" -CAkey "$ca_chave" \
      -days 90 -sha256 -extfile "$prefixo.ext" -out "$prefixo.pem"
    openssl verify -CAfile "$ca_cert" -no-CApath -no-CAstore "$@" "$prefixo.pem"
  } >>"$temporario/openssl.log" 2>&1
  renovado=1
}

nomes_servidor='DNS:localhost,DNS:psp,IP:127.0.0.1'
manter_ou_emitir servidor sslserver psp -verify_ip 127.0.0.1
manter_ou_emitir cliente sslclient ''
manter_ou_emitir cliente-alternativo sslclient ''
manter_ou_emitir cliente-nao-cadastrado sslclient ''
manter_ou_emitir webhook sslclient ''
nomes_servidor='DNS:verificacao'
manter_ou_emitir receptor sslserver verificacao
manter_ou_emitir assinatura any ''

for cliente in cliente cliente-alternativo; do
  certificado=$temporario/$cliente.pem
  if [ ! -f "$certificado" ]; then
    certificado=$cliente.pem
  fi
  cat "$certificado"
done >"$temporario/clientes.pem"
if cmp -s "$temporario/clientes.pem" clientes.pem; then
  rm "$temporario/clientes.pem"
else
  renovado=1
fi

if [ -f "$temporario/ca.key" ]; then
  mv -T "$temporario/ca.key" ca-privada/ca.key
fi
# As chaves de cliente servem ao dono do checkout e ao usuário node da suíte.
for chave in "$temporario"/*.key; do
  [ -f "$chave" ] || break
  case "${chave##*/}" in
    servidor.key|webhook.key|assinatura.key) chown "$uid_psp:$gid_psp" "$chave" ;;
    *)
      chown "$dono_cliente:$gid_psp" "$chave"
      chmod 640 "$chave"
      ;;
  esac
  mv -T "$chave" "${chave##*/}"
done

for certificado in "$temporario"/*.pem; do
  [ -f "$certificado" ] || break
  chmod 644 "$certificado"
  mv -T "$certificado" "${certificado##*/}"
done
if [ "$renovado" -eq 1 ]; then
  printf '%s\n' 'Credenciais do laboratório geradas ou renovadas.'
else
  printf '%s\n' 'Credenciais válidas do laboratório reutilizadas.'
fi
