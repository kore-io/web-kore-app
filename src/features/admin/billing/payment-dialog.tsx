import { Button, Dialog, Spinner } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams } from 'react-router';
import { paths } from '../../../app/paths';
import { useAdminPaymentsControllerDetailV1 } from '../../../shared/api/generated/admin/admin';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useRefetchFailureToast } from '../layout/use-refetch-failure-toast';
import { PaymentRows } from './payment-rows';

/**
 * O detalhe do pagamento, só de leitura, por cima da lista e no endereço próprio
 * (`/admin/cobranca/:id`; Cobrança RN04; decisões 316(2) e 419(8)). Fechar volta à lista com
 * os filtros.
 */
export function PaymentDialog() {
  const { t } = useTranslation('admin');
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { search } = useLocation();
  const detail = useAdminPaymentsControllerDetailV1(id);
  useRefetchFailureToast(detail);
  const close = () => void navigate({ pathname: `${paths.adminArea}/cobranca`, search });
  // Um endereço mexido à mão (não é um uuid) responde 400: o mesmo aviso do que não existe.
  const status = detail.error?.status;
  const missing = status === 404 || status === 400;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      role="dialog"
      size="lg"
      className="kore-admin-billing__dialog"
      title={
        detail.data
          ? t('billing.detail.title', { code: detail.data.code })
          : t('billing.detail.untitled')
      }
      actions={
        <Button type="button" variant="secondary" onClick={close}>
          {t('billing.detail.close')}
        </Button>
      }
    >
      {detail.data ? (
        <PaymentRows payment={detail.data} />
      ) : missing ? (
        <p>{t('billing.detail.notFound')}</p>
      ) : detail.isError ? (
        <LoadErrorNotice onRetry={() => void detail.refetch()} />
      ) : (
        <div className="kore-admin-billing__loading">
          <Spinner label={t('billing.detail.loading')} />
        </div>
      )}
    </Dialog>
  );
}
