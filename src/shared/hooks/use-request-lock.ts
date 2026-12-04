import { useState } from 'react';
import { keepFocus } from './keep-focus';

/**
 * Um clique, um pedido (decisão 430): o `disabled` só chega no redesenho, e dois cliques
 * seguidos mandariam dois pedidos. `run` só chama `send` com a trava livre; `release` a solta
 * quando a tela pode pedir de novo (na falha, ou quando o pedido termina e o botão continua lá).
 * Se o próprio `send` estourar, a trava se solta sozinha. `hold` é para o envio que se espera:
 * prende até a tarefa acabar, e o segundo toque não faz nada. Ao soltar, o foco que o botão
 * desabilitado perdeu volta a ele.
 */
export function useRequestLock() {
  const [lock] = useState(createRequestLock);
  return lock;
}

function createRequestLock() {
  let busy = false;
  let refocus = () => {};
  function free() {
    busy = false;
    refocus();
  }
  function take() {
    busy = true;
    refocus = keepFocus();
  }
  return {
    run(send: () => void) {
      if (busy) return;
      take();
      try {
        send();
      } catch (error) {
        free();
        throw error;
      }
    },
    release: free,
    async hold<Result>(task: () => Promise<Result>): Promise<Result | undefined> {
      if (busy) return undefined;
      take();
      try {
        return await task();
      } finally {
        free();
      }
    },
  };
}
