import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Combobox, type ComboboxOption } from '../../../shared/components/combobox';
import { FormField } from '../../../shared/components/form-field';
import { useDebouncedValue } from '../../../shared/hooks/use-debounced-value';

/** O escolhido num filtro com busca, com o nome que o campo mostra. */
export interface ChosenOption {
  id: string;
  name: string;
}

/** O que a busca de um filtro devolve, quando a resposta chega. */
export interface SearchResults {
  options: ComboboxOption[];
  total: number;
}

/** As buscas do Backoffice: de 2 a 100 caracteres. */
const SEARCH_MIN = 2;
const SEARCH_MAX = 100;
const SEARCH_DELAY_MS = 300;

/**
 * Um filtro com busca das listas do Backoffice (decisões 388(1), 393, 398 e 415(3) e (4)): o
 * Indicador, o Casamento e o Usuário. Apagar o texto tira o filtro.
 */
export function SearchFilter({
  label,
  selected,
  onSelect,
  useResults,
  fixedOptions = [],
  texts,
}: {
  label: string;
  selected: ChosenOption | undefined;
  onSelect: (chosen: ChosenOption | undefined) => void;
  /** A busca do filtro: um hook, sempre o mesmo para o mesmo filtro. */
  useResults: (query: { q: string; enabled: boolean }) => {
    results: SearchResults | undefined;
    isError: boolean;
  };
  /** As opções que valem sem busca, antes das achadas (o "Kore (automático)"). */
  fixedOptions?: ComboboxOption[];
  texts: {
    hint: string;
    loading: string;
    noResults: (query: string) => string;
    count: (total: number) => string;
    /** O rodapé quando a lista vem cortada (398(2) e 422(2)); nulo quando ela está inteira. */
    cut?: (found: { total: number; shown: number }) => string | undefined;
  };
}) {
  const { t } = useTranslation('admin');
  const { t: tAccess } = useTranslation('access');
  // O que se está digitando; nulo mostra o nome do escolhido.
  const [draft, setDraft] = useState<string | null>(null);
  const query = (draft ?? '').trim();
  const debounced = useDebouncedValue({ value: query, delayMs: SEARCH_DELAY_MS });
  const search = useResults({ q: debounced, enabled: debounced.length >= SEARCH_MIN });
  // As opções só valem para o texto de agora, para o Enter não escolher o de uma busca antiga.
  const found = query.length >= SEARCH_MIN && query === debounced ? search.results : undefined;
  const failed = query === debounced && query.length >= SEARCH_MIN && search.isError;
  const searching = query.length >= SEARCH_MIN && !found && !failed;
  // O que a lista diz quando a busca não tem opções: a ajuda, a falha ou o vazio.
  const message =
    query.length < SEARCH_MIN
      ? texts.hint
      : failed
        ? `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`
        : found?.total === 0
          ? texts.noResults(query)
          : found && texts.cut?.({ total: found.total, shown: found.options.length });
  // O "Carregando" é só para o leitor de tela (decisão 393).
  const announcement = searching ? texts.loading : (message ?? texts.count(found?.total ?? 0));

  return (
    <FormField label={label}>
      {({ id }) => (
        <Combobox
          id={id}
          listLabel={label}
          placeholder={t('weddings.filters.all')}
          maxLength={SEARCH_MAX}
          value={draft ?? selected?.name ?? ''}
          onValueChange={(value) => {
            setDraft(value);
            if (value === '') onSelect(undefined);
          }}
          options={[...fixedOptions, ...(found?.options ?? [])]}
          selectedId={selected?.id}
          onSelect={({ id: chosenId, label: name }) => {
            setDraft(null);
            onSelect({ id: chosenId, name });
          }}
          onDismiss={() => setDraft(null)}
          {...(message !== undefined && { message })}
          announcement={announcement}
        />
      )}
    </FormField>
  );
}
