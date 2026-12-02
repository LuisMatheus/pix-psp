export function log(servico, tipo, campos = {}) {
  console.log(new Date().toISOString(), servico, tipo, JSON.stringify(campos));
}
