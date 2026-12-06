import { useCallback, useState } from 'react';
import { keepFocus } from './keep-focus';

/**
 * Um clique, um pedido (decisão 430) para as mutações do TanStack Query: o `mutate` devolvido
 * não manda de novo um pedido igual (as mesmas variáveis) que ainda não terminou. Pedidos
 * diferentes (outra linha, outro valor) saem normalmente, e o mesmo volta a sair depois da
 * resposta, com sucesso ou falha. Na volta, o foco que o botão desabilitado perdeu volta a ele.
 */
export function useOneRequest<
  Mutation extends {
    mutate: (...args: never[]) => void;
    mutateAsync: (...args: never[]) => Promise<unknown>;
  },
>(mutation: Mutation): Mutation {
  const [flying] = useState(() => new Set<string>());
  const { mutateAsync } = mutation;
  const mutate = useCallback(
    (...args: Parameters<Mutation['mutate']>) => {
      const key = requestKey(args[0]);
      if (flying.has(key)) return;
      flying.add(key);
      const refocus = keepFocus();
      // O `mutateAsync` do observador é o `mutate` que se pode esperar: os mesmos callbacks.
      // A falha já é tratada neles.
      void mutateAsync(...(args as Parameters<Mutation['mutateAsync']>))
        .catch(() => undefined)
        .finally(() => {
          flying.delete(key);
          refocus();
        });
    },
    [flying, mutateAsync],
  );
  return { ...mutation, mutate: mutate as Mutation['mutate'] };
}

/** As variáveis em texto; o arquivo entra pelo nome, tamanho e data, que o JSON não leva. */
function requestKey(variables: unknown): string {
  return (
    JSON.stringify(variables, (_, value: unknown) => {
      if (typeof Blob !== 'undefined' && value instanceof Blob) {
        const file = value as Blob & { name?: string; lastModified?: number };
        return [file.name, file.size, file.lastModified];
      }
      return value;
    }) ?? ''
  );
}
