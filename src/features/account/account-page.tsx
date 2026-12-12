import { PageHeader } from '@kore-io/design';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation } from 'react-router';
import { eventStaffWeddingPath, paths } from '../../app/paths';
import { useMeControllerMeV1 } from '../../shared/api/generated/me/me';
import { ApiError } from '../../shared/api/http-client';
import { LoadError } from '../../shared/components/load-error';
import { AccessLayout } from '../access/components/access-layout';
import { AccountDeletionBanner } from './deletion/account-deletion-banner';
import { DeletionSection } from './deletion/deletion-section';
import { EmailChangeSection } from './email-change-section';
import { ExportSection } from './export/export-section';
import { ReferrerBalanceSection } from './referrer-balance-section';

/**
 * Minha conta (`/conta`; Conta RN01): a conta de quem não tem Configurações › Acesso
 * (vendedor, equipe do evento, conta sem perfil, Backoffice). Casal e cerimonialista chegam
 * às mesmas seções por Configurações › Acesso.
 */
export function AccountPage() {
  const { t } = useTranslation('account');
  const me = useMeControllerMeV1();
  // O casamento de onde a equipe do evento saiu; sem essa origem, a Seleção de perfil (502(2)).
  const from = (useLocation().state as { staffWeddingId?: string } | null)?.staffWeddingId;
  const staffWedding = me.data?.eventStaffAccesses?.find((access) => access.weddingId === from);
  const backTo = staffWedding
    ? eventStaffWeddingPath({ weddingId: staffWedding.weddingId })
    : paths.profiles;
  if (me.error instanceof ApiError && me.error.status === 401) {
    return <Navigate to={`${paths.signIn}?next=${encodeURIComponent(paths.account)}`} replace />;
  }
  return (
    <AccessLayout showLegal={false} pitch="none" banner={<AccountDeletionBanner />}>
      {me.isError ? (
        <LoadError onRetry={() => void me.refetch()} />
      ) : me.data ? (
        <div className="kore-account">
          <Link className="kore-account__back" to={backTo}>
            <ArrowLeft aria-hidden="true" />
            {t('back')}
          </Link>
          <PageHeader title={t('title')} description={t('subtitle')} />
          <EmailChangeSection user={me.data.user} />
          <ExportSection user={me.data.user} />
          <ReferrerBalanceSection referrer={me.data.referrer} />
          <DeletionSection user={me.data.user} />
        </div>
      ) : null}
    </AccessLayout>
  );
}
