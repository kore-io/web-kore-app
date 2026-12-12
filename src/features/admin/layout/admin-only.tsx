import { EmptyState, PageHeader } from '@kore-io/design';
import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import { useAdminTitle } from './use-admin-title';

/** As telas que só o Admin abre (RN02). */
export type AdminOnlyScreen = 'billing' | 'payouts' | 'dataRequests' | 'settings';

/**
 * Uma tela só do Admin (Backoffice - acesso RN02; Voz, Backoffice; decisões 69, 369 e 370):
 * o suporte que chega pela URL vê o título e o Empty State "Só o admin acessa…", sem botão. A
 * Sidebar dele não tem o item, e quem decide o acesso é a API.
 */
export function AdminOnly({ screen, children }: { screen: AdminOnlyScreen; children: ReactNode }) {
  const me = useMeControllerMeV1();
  if (me.data?.user.platformRole === 'admin') return children;
  return <NoRoleAccess screen={screen} />;
}

function NoRoleAccess({ screen }: { screen: AdminOnlyScreen }) {
  const { t } = useTranslation('admin');
  const title = screen === 'payouts' ? t('adminOnly.payoutsTitle') : t(`nav.${screen}`);
  useAdminTitle(title);
  return (
    <div className="kore-admin-page">
      <PageHeader title={title} />
      <EmptyState icon={<TriangleAlert />} title={t(`adminOnly.${screen}`)} />
    </div>
  );
}
