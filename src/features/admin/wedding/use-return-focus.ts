import { useRef, useState, type RefObject } from 'react';

/**
 * Para onde o foco volta quando o Dialog fecha: o botão que o abriu ou, se ele sumiu ou ficou
 * desabilitado, o bloco. O destino é escolhido na hora de fechar; o `abandon` avisa que o
 * botão vai sair antes de a tela redesenhar.
 */
export function useReturnFocus({
  opener,
  fallback,
}: {
  opener: RefObject<HTMLButtonElement | null>;
  fallback: RefObject<HTMLElement | null>;
}) {
  const abandoned = useRef(false);
  const [focus] = useState(() => ({
    ref: {
      get current(): HTMLElement | null {
        const button = opener.current;
        return !abandoned.current && button && !button.disabled ? button : fallback.current;
      },
    },
    abandon: () => {
      abandoned.current = true;
    },
  }));
  return focus;
}
