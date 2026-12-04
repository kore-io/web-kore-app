/*
 * O botão desabilitado durante o pedido perde o foco para o corpo da página; quando a falha
 * mantém a tela (o Dialog aberto), o foco volta a ele (sugestão do Crivo no E32 e no E33).
 */

const RETRY_MS = 25;
const RETRIES = 20;

/** Guarda quem tem o foco agora e devolve a função que o repõe, se ele tiver se perdido. */
export function keepFocus(): () => void {
  const origin = document.activeElement;
  if (!(origin instanceof HTMLElement) || origin === document.body) return () => {};
  return () => restore({ origin, left: RETRIES });
}

function restore({ origin, left }: { origin: HTMLElement; left: number }) {
  setTimeout(() => {
    // Saiu da tela (o Dialog fechou): quem fecha cuida do foco.
    if (!origin.isConnected) return;
    // O redesenho que reabilita o botão pode ainda não ter vindo.
    if (origin.matches(':disabled')) {
      if (left > 0) restore({ origin, left: left - 1 });
      return;
    }
    const current = document.activeElement;
    // Quem já levou o foco para outro lugar fica com ele.
    if (current && current !== document.body && !current.matches('[role$="dialog"]')) return;
    origin.focus();
  }, RETRY_MS);
}
