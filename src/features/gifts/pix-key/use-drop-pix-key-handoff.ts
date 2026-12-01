import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { paths } from '../../../app/paths';
import { clearPendingPixKeyConfirm } from './pix-key-link-fragment';

/** As telas por onde o link de confirmar passa: o próprio link e o Entrar (código e Google). */
const HANDOFF_PATHS: readonly string[] = [
  paths.pixKeyConfirm,
  paths.signIn,
  paths.signInConfirm,
  paths.signInGoogle,
];

/**
 * Quem abre o link da chave Pix sem sessão e desiste do login deixa `{ weddingId, token }` no
 * aparelho: ao sair do fluxo (qualquer outra tela), o token é apagado (sugestão do Crivo no W2).
 */
export function useDropPixKeyHandoff() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!HANDOFF_PATHS.includes(pathname)) clearPendingPixKeyConfirm();
  }, [pathname]);
}
