import { Button } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { Navigate, useSearchParams } from 'react-router';
import { paths } from '../../../app/paths';
import { getGoogleLoginControllerStartV1Url } from '../../../shared/api/generated/auth/auth';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import { apiUrl } from '../../../shared/api/http-client';
import { redirectTo } from '../../../shared/browser/redirect';
import { AccessLayout } from '../../access/components/access-layout';
import { isAdminPath, safeReturnPath } from '../../access/login-navigation';
import { useAdminTitle } from '../layout/use-admin-title';

/**
 * O Entrar do Backoffice (`/admin/entrar`; Backoffice - acesso RN01; Voz, Backoffice, página
 * 01): "Backoffice do Kore" / "Entre com a conta Google da empresa." / Entrar com o Google. Só o
 * Google entra (o guard exige o `hd` da empresa); a volta vem a `/admin`, ou à tela do
 * Backoffice que pediu o login (`?next=`).
 */
export function AdminSignInPage() {
  const { t } = useTranslation('admin');
  const [params] = useSearchParams();
  useAdminTitle();
  const asked = safeReturnPath({ path: params.get('next') });
  const next = asked && isAdminPath(asked) ? asked : paths.adminArea;
  // O staff que já entrou vai direto ao Backoffice (o guard confere o resto; sugestão do Crivo
  // no E22).
  const me = useMeControllerMeV1({ query: { retry: false } });
  const role = me.data?.user.platformRole;
  if (role === 'admin' || role === 'support') return <Navigate to={next} replace />;
  return (
    <AccessLayout pitch="none" showLegal={false}>
      <div className="kore-admin-access">
        <div className="kore-sign-in__heading">
          <h1 className="kore-sign-in__title">{t('signIn.title')}</h1>
          <p className="kore-sign-in__description">{t('signIn.description')}</p>
        </div>
        <Button
          size="lg"
          className="kore-sign-in__submit"
          onClick={() =>
            redirectTo({ url: apiUrl({ path: getGoogleLoginControllerStartV1Url({ next }) }) })
          }
        >
          {t('signIn.google')}
        </Button>
      </div>
    </AccessLayout>
  );
}
