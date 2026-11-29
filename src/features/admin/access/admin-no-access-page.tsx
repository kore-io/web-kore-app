import { Alert, Button } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { paths } from '../../../app/paths';
import { AccessLayout } from '../../access/components/access-layout';
import { useSignOut } from '../../access/hooks/use-sign-out';
import { useAdminTitle } from '../layout/use-admin-title';

/**
 * Sem acesso (`/admin/sem-acesso`; Backoffice - acesso RN01; Voz, página 01): a conta fora do
 * domínio da empresa, entrada sem o Google ou sem papel de plataforma. A tela não diz qual dos
 * motivos. "Entrar com outra conta" sai desta sessão e volta ao Entrar do Backoffice.
 */
export function AdminNoAccessPage() {
  const { t } = useTranslation('admin');
  const signOut = useSignOut({ to: paths.adminSignIn });
  useAdminTitle();
  return (
    <AccessLayout pitch="none" showLegal={false}>
      <div className="kore-admin-access">
        {/* O título da tela, o mesmo do Entrar (sugestão do Crivo no E22: a página tinha só o
            Alert, sem h1). */}
        <h1 className="kore-sign-in__title">{t('signIn.title')}</h1>
        <Alert tone="danger" title={t('noAccess.title')}>
          {t('noAccess.description')}
        </Alert>
        <Button variant="secondary" size="lg" className="kore-sign-in__submit" onClick={signOut}>
          {t('noAccess.otherAccount')}
        </Button>
      </div>
    </AccessLayout>
  );
}
