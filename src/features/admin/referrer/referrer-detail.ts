import { createContext, useContext, useState } from 'react';
import {
  getAdminReferrersReadControllerDetailV1QueryKey,
  useAdminReferrersReadControllerDetailV1,
} from '../../../shared/api/generated/admin/admin';
import type { AdminReferrersReadControllerDetailV1Tab } from '../../../shared/api/generated/model';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';
import { useTabPage } from '../wedding/use-tab-page';

/**
 * A leitura do detalhe de quem indica: **uma por visita a cada aba** (decisão 435(2)), porque
 * cada uma vai ao log (`admin.referrer_viewed`). A aba aberta traz o cabeçalho junto; enquanto
 * outra aba carrega, ou se ela falhar, fica o último cabeçalho lido.
 */
export function useReferrerDetail({
  referrerId,
  tab,
}: {
  referrerId: string;
  tab: AdminReferrersReadControllerDetailV1Tab;
}) {
  const [page] = useTabPage();
  const [key] = getAdminReferrersReadControllerDetailV1QueryKey(referrerId);
  const query = useAdminReferrersReadControllerDetailV1(
    referrerId,
    { tab, ...(page > 1 && { page }) },
    {
      query: {
        // Ao trocar de página, a de antes fica até a nova chegar; de aba ou de cadastro, não.
        placeholderData: (previous, last) =>
          last?.queryKey[0] === key &&
          (last.queryKey[1] as { tab?: string } | undefined)?.tab === tab
            ? previous
            : undefined,
      },
    },
  );
  useRefetchFailureToast(query);
  const latest = query.data?.referrer;
  const [seen, setSeen] = useState(latest);
  if (latest && latest !== seen) setSeen(latest);
  return { query, referrer: latest ?? (seen?.id === referrerId ? seen : undefined) };
}

export type ReferrerDetailQuery = ReturnType<typeof useReferrerDetail>['query'];

export const ReferrerDetailContext = createContext<ReferrerDetailQuery | null>(null);

/** A leitura da aba aberta, feita pela página. */
export function useOpenTabQuery(): ReferrerDetailQuery {
  const query = useContext(ReferrerDetailContext);
  if (!query) throw new Error('Falta o ReferrerDetailContext.');
  return query;
}
