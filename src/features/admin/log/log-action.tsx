import { useTranslation } from 'react-i18next';

/**
 * O rótulo de uma ação do Log, pela tabela fechada (RN11; decisões 318(28), 338(18) e 340).
 * Uma ação fora da lista mostra o código técnico, sem quebrar a linha (340(8)).
 */
export function LogAction({ action }: { action: string }) {
  const { t, i18n } = useTranslation('admin');
  const key = `logActions.${action}`;
  if (!i18n.exists(key, { ns: 'admin' })) {
    return (
      <code className="kore-admin-log__code" title={action}>
        {action}
      </code>
    );
  }
  // A chave é dinâmica: a existência dela foi conferida acima.
  return <>{t(key as 'logActions.wedding.blocked')}</>;
}
