import { Alert, Button } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { paths } from '../../../app/paths';
import { AccessLayout } from '../../access/components/access-layout';
import { useSignOut } from '../../access/hooks/use-sign-out';

/**
 * Sem acesso (`/admin/sem-acesso`; Backoffice - acesso RN01; Voz, página 01): a conta fora do
 * domínio da empresa, entrada sem o Google ou sem papel de plataforma. A tela não diz qual dos
 * motivos. "Entrar com outra conta" sai desta sessão e volta ao Entrar do Backoffice.
 */
export function AdminNoAccessPage() {
  const { t } = useTranslation('admin');
  const signOut = useSignOut({ to: paths.adminSignIn });
  return (
    <AccessLayout pitch="none" showLegal={false}>
      <div className="kore-admin-access">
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
