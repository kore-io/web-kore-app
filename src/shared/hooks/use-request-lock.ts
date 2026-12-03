import { useState } from 'react';

/**
 * Um clique, um pedido (decisão 430): o `disabled` só chega no redesenho, e dois cliques
 * seguidos mandariam dois pedidos. `run` só chama `send` com a trava livre; `release` a solta
 * quando a tela pode pedir de novo (na falha, ou quando o pedido termina e o botão continua lá).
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
      send();
    },
    release() {
      busy = false;
    },
  };
}
