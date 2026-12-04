import { useTranslation } from 'react-i18next';
import { NO_DATA } from '../wedding/wedding-texts';

/**
 * Comprovante ou motivo de um repasse terminado (424(1)): o Ver comprovante, em outra aba; no
 * recusado, o motivo; sem nenhum, o traço.
 */
export function PayoutOutcome({
  payout,
}: {
  payout: { receiptUrl: string | null; rejectReason: string | null };
}) {
  const { t } = useTranslation('admin');
  if (payout.receiptUrl) {
    return (
      <a
        className="kore-admin-payouts__link"
        href={payout.receiptUrl}
        target="_blank"
        rel="noreferrer"
      >
        {t('payoutQueue.receipt')}
      </a>
    );
  }
  return payout.rejectReason ?? NO_DATA;
}
