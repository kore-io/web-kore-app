import { I18nextProvider } from 'react-i18next';
import { institutionalI18n } from './i18n';
import { InstitutionalLayout } from './layout/institutional-layout';
import { HomePage } from './pages/home-page';
import { parseInstitutionalRoute } from './routes';

export interface InstitutionalAppProps {
  /** Caminho atual (no SSR e nos testes vem por prop; no navegador lê `window.location`). */
  pathname?: string | undefined;
  env?: Partial<ImportMetaEnv> | undefined;
}

/**
 * Entrada React do Site Institucional (decisão 372). No I1 renderiza a moldura e o Início;
 * as demais páginas entram nos PRs I2, I3 e I4.
 */
export function InstitutionalApp({ pathname, env }: InstitutionalAppProps = {}) {
  const resolvedPath = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  const route = parseInstitutionalRoute({ pathname: resolvedPath });

  return (
    <I18nextProvider i18n={institutionalI18n}>
      <InstitutionalLayout currentRoute={route} env={env}>
        <HomePage env={env} />
      </InstitutionalLayout>
    </I18nextProvider>
  );
}
