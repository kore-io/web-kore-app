import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { publicGiftsControllerListV1 } from '../../shared/api/generated/sites/sites';
import { apiErrorCode } from '../../shared/api/http-client';

/** Os erros que dizem que o site mudou: a página o relê, e a seção ou a página saem. */
const SITE_CHANGED = [
  'SECTION_UNAVAILABLE',
  'SITE_NOT_FOUND',
  'SITE_DRAFT',
  'SITE_EXPIRED',
  'SITE_UNAVAILABLE',
];

/**
 * A lista de presentes do site (Presentes no site RN02 e RN04), com os cookies do grupo e da
 * prévia. Seção desligada ou sumida e site fora do ar mandam reler o site; o `429` e a rede
 * ficam na seção, com Tentar de novo (decisão 421(1)).
 */
export function usePublicGifts({ slug }: { slug: string }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['public-gifts', slug],
    queryFn: () => publicGiftsControllerListV1(slug),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const code = apiErrorCode({ error: query.error });
  const gone = code !== undefined && SITE_CHANGED.includes(code);

  useEffect(() => {
    if (gone) void queryClient.invalidateQueries({ queryKey: ['public-site', slug] });
  }, [gone, queryClient, slug, query.errorUpdatedAt]);

  return {
    list: query.data,
    loading: query.isPending || (query.isError && query.isFetching),
    gone,
    error: query.isError && !gone ? (code === 'RATE_LIMITED' ? 'rateLimited' : 'load') : null,
    retry: () => void query.refetch(),
  } as const;
}
