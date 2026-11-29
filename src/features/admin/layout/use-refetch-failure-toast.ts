import { useEffect, useRef } from 'react';
import { useGenericErrorToast } from './use-generic-error-toast';

/**
 * A releitura que falha, com os dados já na tela, mantém o que está e avisa no Toast (318(30));
 * cada falha, uma vez.
 */
export function useRefetchFailureToast(query: {
  isError: boolean;
  data: unknown;
  errorUpdatedAt: number;
}) {
  const showError = useGenericErrorToast();
  const failedAt = query.isError && query.data !== undefined ? query.errorUpdatedAt : null;
  const warned = useRef<number | null>(null);
  useEffect(() => {
    if (failedAt === null || warned.current === failedAt) return;
    warned.current = failedAt;
    showError();
  }, [failedAt, showError]);
}
