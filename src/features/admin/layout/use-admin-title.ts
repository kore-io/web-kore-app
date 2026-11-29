import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * O título da aba no Backoffice (decisões 369 e 370): "<tela> · Backoffice do Kore"; sem a
 * tela (o Entrar e o Sem acesso), só "Backoffice do Kore". Ao sair, volta a "Kore".
 */
export function useAdminTitle(screen?: string) {
  const { t } = useTranslation('admin');
  const { t: tCommon } = useTranslation('common');
  const title = screen === undefined ? t('signIn.title') : t('tabTitle', { screen });
  const appName = tCommon('appName');

  useEffect(() => {
    document.title = title;
    return () => {
      document.title = appName;
    };
  }, [title, appName]);
}
