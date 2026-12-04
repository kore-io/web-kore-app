import { Checkbox, Input, Select } from '@kore-io/design';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../../shared/components/form-field';
import {
  CITY_MAX,
  filterText,
  SEARCH_MAX,
  SEARCH_MIN,
  STATUS_OPTIONS,
  type ReferrersView,
} from './referrers-params';

const SEARCH_DELAY_MS = 300;

/**
 * Os filtros de Cerimonialistas (Backoffice - cobrança RN08; Voz, página 11; decisões 69, 266(1)
 * e 423(3)): Nome ou e-mail, Status, Cidade e, só no Admin, Com repasse pedido.
 */
export function ReferrersFilters({
  view,
  admin,
  onChange,
}: {
  view: ReferrersView;
  admin: boolean;
  /** O filtro mudado; a lista volta à 1ª página. */
  onChange: (patch: Partial<ReferrersView>) => void;
}) {
  const { t } = useTranslation('admin');
  return (
    <div className="kore-admin-referrers__filters">
      <SearchField applied={view.q ?? ''} onApply={(q) => onChange({ q })} />
      <FormField label={t('referrers.filters.status')}>
        {({ id }) => (
          <Select
            id={id}
            value={view.status ?? ''}
            onChange={(event) =>
              onChange({ status: STATUS_OPTIONS.find((item) => item === event.target.value) })
            }
          >
            <option value="">{t('referrers.filters.all')}</option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {t(`referrers.status.${status}`)}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <CityField applied={view.city ?? ''} onApply={(city) => onChange({ city })} />
      {admin && (
        <Checkbox
          className="kore-admin-referrers__check"
          checked={view.hasPayout ?? false}
          onChange={(event) => onChange({ hasPayout: event.target.checked || undefined })}
        >
          {t('referrers.filters.hasPayout')}
        </Checkbox>
      )}
    </div>
  );
}

/** O campo guarda o que se digita e acompanha o filtro quando ele muda por fora. */
function useDraft(applied: string) {
  const [draft, setDraft] = useState(applied);
  const [seen, setSeen] = useState(applied);
  if (seen !== applied) {
    setSeen(applied);
    if (draft.trim() !== applied) setDraft(applied);
  }
  return [draft, setDraft] as const;
}

/** A busca por um trecho do nome ou do e-mail: filtra 300 ms depois, a partir de 2 letras. */
function SearchField({
  applied,
  onApply,
}: {
  applied: string;
  onApply: (q: string | undefined) => void;
}) {
  const { t } = useTranslation('admin');
  const [draft, setDraft] = useDraft(applied);
  const timer = useRef<number>(undefined);
  // O filtro de agora, e não o de quando a tecla foi apertada.
  const apply = useRef(onApply);
  useEffect(() => {
    apply.current = onApply;
  });
  // O filtro mudou por fora (o Limpar filtros, o Voltar): o que esperava não vale mais.
  useEffect(() => () => window.clearTimeout(timer.current), [applied]);
  return (
    <FormField label={t('referrers.filters.search')}>
      {({ id }) => (
        <Input
          id={id}
          type="search"
          autoComplete="off"
          maxLength={SEARCH_MAX}
          value={draft}
          onChange={(event) => {
            const value = event.target.value;
            setDraft(value);
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => {
              const q = filterText({ value, min: SEARCH_MIN, max: SEARCH_MAX });
              if ((q ?? '') !== applied) apply.current(q);
            }, SEARCH_DELAY_MS);
          }}
        />
      )}
    </FormField>
  );
}

/** A cidade inteira: filtra ao sair do campo ou no Enter (decisão 423(3)). */
function CityField({
  applied,
  onApply,
}: {
  applied: string;
  onApply: (city: string | undefined) => void;
}) {
  const { t } = useTranslation('admin');
  const [draft, setDraft] = useDraft(applied);
  function commit(event?: FormEvent) {
    event?.preventDefault();
    const city = filterText({ value: draft, min: 1, max: CITY_MAX });
    if ((city ?? '') !== applied) onApply(city);
  }
  return (
    <form onSubmit={commit}>
      <FormField label={t('referrers.filters.city')}>
        {({ id }) => (
          <Input
            id={id}
            autoComplete="off"
            maxLength={CITY_MAX}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => commit()}
          />
        )}
      </FormField>
    </form>
  );
}
