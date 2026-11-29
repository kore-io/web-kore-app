import { DateField, Select } from '@kore-io/design';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../../shared/components/form-field';
import { ReferrerFilter, type ChosenReferrer } from './referrer-filter';
import { isDay, RSVP_OPTIONS, STATUS_OPTIONS, type WeddingsView } from './weddings-params';

/**
 * Os filtros de Casamentos (Backoffice - acesso RN05; Voz, página 05; decisões 251 e 388):
 * Status, Data do evento, RSVP e Indicador.
 */
export function WeddingsFilters({
  view,
  referrer,
  onChange,
}: {
  view: WeddingsView;
  /** O indicador do filtro, com o nome. */
  referrer: ChosenReferrer | undefined;
  /** O filtro mudado (e o indicador escolhido, quando é ele); a lista volta à 1ª página. */
  onChange: (patch: Partial<WeddingsView>, referrer?: ChosenReferrer) => void;
}) {
  const { t } = useTranslation('admin');
  return (
    <div className="kore-admin-weddings__filters">
      <FormField label={t('weddings.filters.status')}>
        {({ id }) => (
          <Select
            id={id}
            value={view.status ?? ''}
            onChange={(event) =>
              onChange({ status: STATUS_OPTIONS.find((item) => item === event.target.value) })
            }
          >
            <option value="">{t('weddings.filters.all')}</option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {t(`weddings.status.${status}`)}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <EventDateFilter
        applied={view.eventDate ?? ''}
        onApply={(eventDate) => onChange({ eventDate: eventDate || undefined })}
      />
      <FormField label={t('weddings.filters.rsvp')}>
        {({ id }) => (
          <Select
            id={id}
            value={view.rsvp ?? ''}
            onChange={(event) =>
              onChange({ rsvp: RSVP_OPTIONS.find((item) => item === event.target.value) })
            }
          >
            <option value="">{t('weddings.filters.all')}</option>
            {RSVP_OPTIONS.map((rsvp) => (
              <option key={rsvp} value={rsvp}>
                {t(`weddings.filters.${rsvp}`)}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <ReferrerFilter
        selected={referrer}
        onSelect={(chosen) => onChange({ referrerId: chosen?.id }, chosen)}
      />
    </div>
  );
}

/**
 * A data do evento: o campo guarda o que se digita, e só um dia inteiro (ou o campo vazio)
 * filtra a lista.
 */
function EventDateFilter({
  applied,
  onApply,
}: {
  applied: string;
  onApply: (day: string) => void;
}) {
  const { t } = useTranslation('admin');
  const [draft, setDraft] = useState(applied);
  const [seen, setSeen] = useState(applied);
  // O filtro mudou por fora (o Limpar filtros, o Voltar do navegador): o campo acompanha.
  if (seen !== applied) {
    setSeen(applied);
    setDraft(applied);
  }
  return (
    <FormField label={t('weddings.filters.eventDate')}>
      {({ id }) => (
        <DateField
          id={id}
          value={draft}
          onChange={(event) => {
            const value = event.target.value;
            setDraft(value);
            if (value === '' || isDay(value)) onApply(value);
          }}
        />
      )}
    </FormField>
  );
}
