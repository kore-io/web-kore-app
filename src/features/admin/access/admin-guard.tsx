import { Spinner } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { Navigate, Outlet, useLocation } from 'react-router';
import { paths } from '../../../app/paths';
import { useAdminInsightsControllerAlertsV1 } from '../../../shared/api/generated/admin/admin';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { AdminLayout } from '../layout/admin-layout';

/**
 * O guard do Backoffice (Backoffice - acesso RN01): só o staff entra.
 * - Sem sessão: o Entrar do Backoffice, com a tela pedida no `?next=`.
 * - Sem papel de plataforma (`platformRole` none): o Sem acesso.
 * - Com papel, a API ainda confere o login pelo Google com o `hd` da empresa: a 1ª leitura do
 *   Backoffice (os alertas abertos, o contador da Topbar) respondendo `403 STAFF_ONLY` também
 *   leva ao Sem acesso. A tela não diz qual dos motivos.
 * - A falha por rede ou 5xx na 1ª leitura: o aviso com o Tentar de novo. Numa releitura (o
 *   contador relê a cada minuto), a tela fica como está.
 */
export function AdminGuard() {
  const { t } = useTranslation('admin');
  const location = useLocation();
  const me = useMeControllerMeV1({ query: { retry: false } });
  const staff =
    me.data !== undefined &&
    (me.data.user.platformRole === 'admin' || me.data.user.platformRole === 'support');
  const check = useAdminInsightsControllerAlertsV1(
    { status: 'open' },
    { query: { enabled: staff, retry: false } },
  );

  const signedOut = me.error instanceof ApiError && me.error.status === 401;
  if (signedOut) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`${paths.adminSignIn}?next=${encodeURIComponent(next)}`} replace />;
  }
  if (me.isError && !me.data) return <LoadErrorNotice onRetry={() => void me.refetch()} />;
  if (me.data && !staff) return <Navigate to={paths.adminNoAccess} replace />;
  if (apiErrorCode({ error: check.error }) === 'STAFF_ONLY') {
    return <Navigate to={paths.adminNoAccess} replace />;
  }
  if (check.isError && !check.data) {
    return <LoadErrorNotice onRetry={() => void check.refetch()} />;
  }
  if (!check.data || !me.data) {
    return (
      <div className="kore-admin-loading">
        <Spinner label={t('loading')} />
      </div>
    );
  }
  return (
    <AdminLayout me={me.data}>
      <Outlet />
    </AdminLayout>
  );
}
