import { Select } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../../shared/components/form-field';
import { MonthField } from './month-field';
import { KIND_OPTIONS, METHOD_OPTIONS, STATUS_OPTIONS, type PaymentsView } from './payments-params';

/** Os filtros da Cobrança (RN03; Voz, página 15): Status, Tipo, Forma e Período. */
export function PaymentsFilters({
  view,
  now,
  onChange,
}: {
  view: PaymentsView;
  now: Date;
  /** O filtro mudado; a lista volta à 1ª página. */
  onChange: (patch: Partial<PaymentsView>) => void;
}) {
  const { t } = useTranslation('admin');
  return (
    <div className="kore-admin-billing__filters">
      <FormField label={t('billing.filters.status')}>
        {({ id }) => (
          <Select
            id={id}
            value={view.status ?? ''}
            onChange={(event) =>
              onChange({ status: STATUS_OPTIONS.find((item) => item === event.target.value) })
            }
          >
            <option value="">{t('billing.filters.all')}</option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {t(`billing.status.${status}`)}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <FormField label={t('billing.filters.kind')}>
        {({ id }) => (
          <Select
            id={id}
            value={view.kind ?? ''}
            onChange={(event) =>
              onChange({ kind: KIND_OPTIONS.find((item) => item === event.target.value) })
            }
          >
            <option value="">{t('billing.filters.all')}</option>
            {KIND_OPTIONS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`billing.kind.${kind}`)}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <FormField label={t('billing.filters.method')}>
        {({ id }) => (
          <Select
            id={id}
            value={view.method ?? ''}
            onChange={(event) =>
              onChange({ method: METHOD_OPTIONS.find((item) => item === event.target.value) })
            }
          >
            <option value="">{t('billing.filters.allMethods')}</option>
            {METHOD_OPTIONS.map((method) => (
              <option key={method} value={method}>
                {t(`billing.method.${method}`)}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <MonthField month={view.month} now={now} onChange={(month) => onChange({ month })} />
    </div>
  );
}
