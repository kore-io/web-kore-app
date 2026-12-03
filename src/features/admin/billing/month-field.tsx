import { Select } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../../shared/components/form-field';
import { monthName, monthOptions } from './payments-params';

const capitalized = (text: string) =>
  `${text.charAt(0).toLocaleUpperCase('pt-BR')}${text.slice(1)}`;

/** O Período: um mês, o corrente e os 24 anteriores (decisão 419(3) e (15)). */
export function MonthField({
  month,
  now,
  onChange,
}: {
  month: string;
  now: Date;
  onChange: (month: string) => void;
}) {
  const { t } = useTranslation('admin');
  return (
    <FormField label={t('billing.filters.period')}>
      {({ id }) => (
        <Select id={id} value={month} onChange={(event) => onChange(event.target.value)}>
          {monthOptions(now).map((option) => (
            <option key={option} value={option}>
              {capitalized(monthName(option))}
            </option>
          ))}
        </Select>
      )}
    </FormField>
  );
}
