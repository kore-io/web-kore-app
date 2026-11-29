import { useTranslation } from 'react-i18next';
import { institutionalPaths } from '../routes';

/**
 * Página 404 do Site Institucional (decisão 393; textos da Pena em
 * `.prs/docs/2026-11-29-pena-404.md`): servida como `404.html` pela Cloudflare Pages.
 */
export function NotFoundPage() {
  const { t } = useTranslation('institutional');

  return (
    <section className="kore-inst-band kore-inst-band--paper kore-inst-not-found">
      <div className="kore-inst-band__inner kore-inst-band__inner--center">
        <div className="kore-inst-not-found__content">
          <h1 className="kore-inst-hero__title">{t('notFound.title')}</h1>
          <p className="kore-inst-hero__subtitle">{t('notFound.support')}</p>
          <a className="kore-inst__cta kore-inst__cta--lg" href={institutionalPaths.home}>
            {t('notFound.cta')}
          </a>
        </div>
      </div>
    </section>
  );
}
