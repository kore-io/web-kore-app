import { useTranslation } from 'react-i18next';
import type { CurrentValuesResponse } from '../../../shared/api/generated/model';
import { Panel } from '../../../shared/components/panel';
import { ValueList, ValueRow } from '../../../shared/components/value-list';
import { formatRulePrice } from '../../../shared/money';

/** "3,99%" a partir dos pontos-base. */
const PERCENT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/**
 * Os Valores vigentes, só leitura (Backoffice - cobrança RN10; decisão 425(1) e (2)): todos os
 * números vêm de `current`, e os centavos só aparecem quando não são zero.
 */
export function CurrentValues({ values }: { values: CurrentValuesResponse }) {
  const { t } = useTranslation('admin');
  const price = (cents: number) => formatRulePrice({ cents });
  const rows: [string, string][] = [
    [t('settings.current.activation'), price(values.activationCents)],
    [t('settings.current.monthly'), price(values.monthlyCents)],
    [t('settings.current.cap'), price(values.capCents)],
    [t('settings.current.pixDiscount'), `${values.pixDiscountPercent}%`],
    [
      t('settings.current.installments'),
      t('settings.current.interestFree', { count: values.interestFreeUpTo }),
    ],
    [
      t('settings.current.withInterest', {
        from: values.interestFreeUpTo + 1,
        to: values.maxInstallments,
      }),
      t('settings.current.interest', {
        percent: PERCENT.format(values.interestBasisPoints / 100),
        fixed: price(values.interestFixedCents),
      }),
    ],
    [t('settings.current.minInstallment'), price(values.minInstallmentCents)],
    [
      t('settings.current.endDate'),
      t('settings.current.endDateValue', { count: values.endDateMaxMonthsAfterEvent }),
    ],
    [
      t('settings.current.retention'),
      t('settings.current.retentionValue', { count: values.retentionMonthsAfterExpired }),
    ],
    [
      t('settings.current.payoutInterval'),
      t('settings.current.payoutIntervalValue', { count: values.payoutRequestIntervalDays }),
    ],
    [t('settings.current.priceVersion'), values.priceVersion],
  ];
  return (
    <Panel title={t('settings.current.title')} gap="md">
      <p className="kore-admin-settings__support">{t('settings.current.description')}</p>
      <ValueList>
        {rows.map(([label, value]) => (
          <ValueRow key={label} label={label} value={value} />
        ))}
      </ValueList>
    </Panel>
  );
}
