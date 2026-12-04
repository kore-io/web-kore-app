import { useState } from 'react';

/**
 * Um clique, um pedido (decisão 430): o `disabled` só chega no redesenho, e dois cliques
 * seguidos mandariam dois pedidos. `run` só chama `send` com a trava livre; `release` a solta
 * quando a tela pode pedir de novo (na falha, ou quando o pedido termina e o botão continua lá).
 * Se o próprio `send` estourar, a trava se solta sozinha. `hold` é para o envio que se espera:
 * prende até a tarefa acabar, e o segundo toque não faz nada.
 */
export function useRequestLock() {
  const [lock] = useState(createRequestLock);
  return lock;
}

function createRequestLock() {
  let busy = false;
  return {
    run(send: () => void) {
      if (busy) return;
      busy = true;
      try {
        send();
      } catch (error) {
        busy = false;
        throw error;
      }
    },
    release() {
      busy = false;
    },
    async hold<Result>(task: () => Promise<Result>): Promise<Result | undefined> {
      if (busy) return undefined;
      busy = true;
      try {
        return await task();
      } finally {
        busy = false;
      }
    },
  };
}
