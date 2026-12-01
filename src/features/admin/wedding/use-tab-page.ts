import { useCallback, useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { paginationRange } from '../../../shared/components/pagination';

/** O maior número de página que a API aceita. */
const LAST_PAGE = 10_000;

/** A página da aba, no endereço (`?page=`), sem criar passos no histórico. */
export function useTabPage() {
  const [search, setSearch] = useSearchParams();
  const state = useLocation().state as unknown;
  const value = Number(search.get('page') ?? '1');
  const page = Number.isInteger(value) && value >= 1 && value <= LAST_PAGE ? value : 1;
  const setPage = useCallback(
    (next: number) =>
      setSearch(
        (current) => {
          const params = new URLSearchParams(current);
          if (next > 1) params.set('page', String(next));
          else params.delete('page');
          return params;
        },
        { replace: true, state },
      ),
    [setSearch, state],
  );
  return [page, setPage] as const;
}

/**
 * A página que ficou além do fim (uma remoção tirou o último dela, ou um endereço antigo)
 * volta à última.
 */
export function useLastPage({
  data,
  page,
  setPage,
  busy,
}: {
  data: { total: number; pageSize: number };
  page: number;
  setPage: (page: number) => void;
  /** Ainda com a página de antes na tela. */
  busy: boolean;
}) {
  const { pages } = paginationRange({ ...data, page });
  const beyond = !busy && data.total > 0 && page > pages;
  useEffect(() => {
    if (beyond) setPage(pages);
  }, [beyond, pages, setPage]);
}
