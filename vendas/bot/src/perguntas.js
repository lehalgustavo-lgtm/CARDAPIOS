// Lê respostas do terminal sem perder linhas (funciona digitando ou colando várias de uma vez).
import readline from "node:readline";

export function criarLeitor() {
  const io = readline.createInterface({ input: process.stdin, terminal: false });
  const fila = [];
  const esperando = [];
  let fechado = false;
  io.on("line", (l) => (esperando.length ? esperando.shift()(l) : fila.push(l)));
  io.on("close", () => {
    fechado = true;
    while (esperando.length) esperando.shift()(null);
  });
  return {
    // devolve a linha digitada, ou null se a entrada acabou
    perguntar(texto = "") {
      if (texto) process.stdout.write(texto);
      if (fila.length) return Promise.resolve(fila.shift());
      if (fechado) return Promise.resolve(null);
      return new Promise((r) => esperando.push(r));
    },
    fechar: () => io.close(),
  };
}
