import { Badge } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import type { AdminPaymentRowResponseStatus } from '../../../shared/api/generated/model';
import { PAYMENT_STATUS_TONES } from '../../../shared/payment-tones';

/** O Selo de pagamento do Backoffice: "Falhou" é o "Não aprovado" do casal (RN03). */
export function PaymentStatusBadge({ status }: { status: AdminPaymentRowResponseStatus }) {
  const { t } = useTranslation('admin');
  return <Badge tone={PAYMENT_STATUS_TONES[status]}>{t(`billing.status.${status}`)}</Badge>;
}
