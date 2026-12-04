import { useInfiniteQuery } from '@tanstack/react-query';
import {
  declaredGiftsControllerListV1,
  getDeclaredGiftsControllerListV1QueryKey,
} from '../../../shared/api/generated/gifts/gifts';
import type { DeclaredGiftsControllerListV1Params } from '../../../shared/api/generated/model';

/**
 * Os presentes informados de uma visão (Presentes informados RN06): ativos ou ocultos, de
 * todos os presentes ou de um, 50 por vez pelo cursor, mais novos primeiro.
 */
export function useDeclaredGifts({
  weddingId,
  giftId,
  hidden,
  enabled = true,
}: {
  weddingId: string;
  giftId: string | null;
  hidden: boolean;
  enabled?: boolean;
}) {
  const params: DeclaredGiftsControllerListV1Params = {
    ...(giftId && { giftId }),
    ...(hidden && { hidden: 'true' }),
  };
  const query = useInfiniteQuery({
    queryKey: getDeclaredGiftsControllerListV1QueryKey(weddingId, params),
    queryFn: ({ pageParam, signal }) =>
      declaredGiftsControllerListV1(
        weddingId,
        { ...params, ...(pageParam && { cursor: pageParam }) },
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled,
  });
  const pages = query.data?.pages ?? [];
  return {
    items: pages.flatMap((page) => page.data),
    options: pages[0]?.giftOptions ?? [],
    isLoading: query.isPending,
    isError: query.isError && pages.length === 0,
    retry: () => void query.refetch(),
    hasMore: query.hasNextPage,
    isLoadingMore: query.isFetchingNextPage,
    loadMoreFailed: query.isFetchNextPageError,
    loadMore: () => {
      // Depois de uma falha, só o Tentar de novo pede de novo (decisão 200(d)).
      if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
    },
  };
}
