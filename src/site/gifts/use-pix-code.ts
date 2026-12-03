import { useQuery } from '@tanstack/react-query';
import { publicGiftsControllerPixCodeV1 } from '../../shared/api/generated/sites/sites';
import { ApiError, apiErrorCode } from '../../shared/api/http-client';

/** Um pedido de código: o valor da cota (o do item vem do banco) e a vez, para pedir de novo. */
export interface PixCodeRequest {
  amountCents: number | null;
  attempt: number;
}

export type PixCodeError =
  'amount' | 'giftNotFound' | 'noKey' | 'siteGone' | 'rateLimited' | 'network';

const ERRORS: Record<string, PixCodeError> = {
  GIFT_NOT_FOUND: 'giftNotFound',
  PIX_KEY_UNAVAILABLE: 'noKey',
  SITE_NOT_FOUND: 'siteGone',
  RATE_LIMITED: 'rateLimited',
};

/** O `400` é o valor da cota fora da regra (RN06); o resto sem código é a rede. */
function pixCodeError({ error }: { error: unknown }): PixCodeError {
  if (error instanceof ApiError && error.status === 400) return 'amount';
  return ERRORS[apiErrorCode({ error }) ?? ''] ?? 'network';
}

/**
 * O código Pix de um pedido (Presentes no site RN07 e RN10). Nada fica em cache (`gcTime: 0`),
 * o código não se pede sozinho outra vez (o limite por IP da RN08) e, enquanto um novo é
 * gerado, o anterior não aparece.
 */
export function usePixCode({
  slug,
  giftId,
  request,
}: {
  slug: string;
  giftId: string;
  request: PixCodeRequest | null;
}) {
  const query = useQuery({
    queryKey: ['public-pix-code', slug, giftId, request?.amountCents, request?.attempt],
    queryFn: () =>
      publicGiftsControllerPixCodeV1(
        slug,
        giftId,
        request?.amountCents == null ? undefined : { amountCents: request.amountCents },
      ),
    enabled: request !== null,
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const generating = request !== null && query.isFetching;
  const error: PixCodeError | null =
    query.isError && !generating ? pixCodeError({ error: query.error }) : null;
  return { code: request && !generating ? query.data : undefined, generating, error };
}
