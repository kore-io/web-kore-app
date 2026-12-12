import { shownName } from '../../../shared/deleted-account';
import { useTranslation } from 'react-i18next';
import { useAdminReferrersReadControllerListV1 } from '../../../shared/api/generated/admin/admin';
import { SearchFilter, type ChosenOption } from '../filters/search-filter';

/** O indicador escolhido, com o nome que o campo mostra. */
export type ChosenReferrer = ChosenOption;

/** A busca pelo nome ou pelo e-mail do indicador. */
function useReferrerResults({ q, enabled }: { q: string; enabled: boolean }) {
  const search = useAdminReferrersReadControllerListV1({ q }, { query: { enabled } });
  return {
    results: search.data && {
      total: search.data.total,
      options: search.data.items.map((referrer) => ({
        id: referrer.id,
        label: shownName(referrer),
        description: referrer.email ?? '',
      })),
    },
    isError: search.isError,
  };
}

/**
 * O filtro Indicador (Backoffice - acesso RN05; decisões 388(1) e 393): um campo com busca
 * pelo nome ou pelo e-mail.
 */
export function ReferrerFilter({
  selected,
  onSelect,
}: {
  selected: ChosenReferrer | undefined;
  onSelect: (referrer: ChosenReferrer | undefined) => void;
}) {
  const { t } = useTranslation('admin');
  return (
    <SearchFilter
      label={t('weddings.filters.referrer')}
      selected={selected}
      onSelect={onSelect}
      useResults={useReferrerResults}
      texts={{
        hint: t('weddings.referrer.hint'),
        loading: t('weddings.referrer.loading'),
        noResults: (query) => t('weddings.referrer.noResults', { query }),
        count: (count) => t('weddings.referrer.count', { count }),
        cut: ({ total, shown }) =>
          total > shown ? t('weddings.referrer.cut', { shown, total }) : undefined,
      }}
    />
  );
}
