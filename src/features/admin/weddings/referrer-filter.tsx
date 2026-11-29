import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAdminReferrersReadControllerListV1 } from '../../../shared/api/generated/admin/admin';
import { Combobox } from '../../../shared/components/combobox';
import { FormField } from '../../../shared/components/form-field';
import { useDebouncedValue } from '../../../shared/hooks/use-debounced-value';

/** O indicador escolhido, com o nome que o campo mostra. */
export interface ChosenReferrer {
  id: string;
  name: string;
}

/** A busca da API: de 2 a 100 caracteres, no nome ou no e-mail. */
const SEARCH_MIN = 2;
const SEARCH_MAX = 100;
const SEARCH_DELAY_MS = 300;

/**
 * O filtro Indicador (Backoffice - acesso RN05; decisões 388(1) e 393): um campo com busca
 * pelo nome ou pelo e-mail. Apagar o texto tira o filtro.
 */
export function ReferrerFilter({
  selected,
  onSelect,
}: {
  selected: ChosenReferrer | undefined;
  onSelect: (referrer: ChosenReferrer | undefined) => void;
}) {
  const { t } = useTranslation('admin');
  const { t: tAccess } = useTranslation('access');
  // O que se está digitando; nulo mostra o nome do indicador escolhido.
  const [draft, setDraft] = useState<string | null>(null);
  const query = (draft ?? '').trim();
  const debounced = useDebouncedValue({ value: query, delayMs: SEARCH_DELAY_MS });
  const search = useAdminReferrersReadControllerListV1(
    { q: debounced },
    { query: { enabled: debounced.length >= SEARCH_MIN } },
  );
  // As opções só valem para o texto de agora, para o Enter não escolher o de uma busca antiga.
  const found = query.length >= SEARCH_MIN && query === debounced ? search.data : undefined;
  const options = (found?.items ?? []).map((referrer) => ({
    id: referrer.id,
    label: referrer.name,
    description: referrer.email,
  }));

  const failed = query === debounced && search.isError;
  const searching = query.length >= SEARCH_MIN && !found && !failed;
  // O que a lista diz quando não há opções: a ajuda, a falha ou o vazio.
  const message =
    query.length < SEARCH_MIN
      ? t('weddings.referrer.hint')
      : failed
        ? `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`
        : found?.total === 0
          ? t('weddings.referrer.noResults', { query })
          : undefined;
  // O "Carregando os indicadores" é só para o leitor de tela (decisão 393).
  const announcement = searching
    ? t('weddings.referrer.loading')
    : (message ?? t('weddings.referrer.count', { count: found?.total ?? 0 }));

  return (
    <FormField label={t('weddings.filters.referrer')}>
      {({ id }) => (
        <Combobox
          id={id}
          listLabel={t('weddings.filters.referrer')}
          placeholder={t('weddings.filters.all')}
          maxLength={SEARCH_MAX}
          value={draft ?? selected?.name ?? ''}
          onValueChange={(value) => {
            setDraft(value);
            if (value === '') onSelect(undefined);
          }}
          options={options}
          selectedId={selected?.id}
          onSelect={({ id: referrerId, label }) => {
            setDraft(null);
            onSelect({ id: referrerId, name: label });
          }}
          onDismiss={() => setDraft(null)}
          {...(message !== undefined && { message })}
          announcement={announcement}
        />
      )}
    </FormField>
  );
}
