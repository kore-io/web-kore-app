import * as RadixDialog from '@radix-ui/react-dialog';
import { Divider, Logo } from '@kore-io/design';
import { Menu, X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { companyLine, CONTACT_EMAIL, signInHref, startSiteHref } from '../links';
import { institutionalPaths, type InstitutionalRouteKind } from '../routes';

interface NavEntry {
  key: 'howItWorks' | 'pricing' | 'planners' | 'faq';
  href: string;
  route: InstitutionalRouteKind;
}

const NAV_ITEMS: readonly NavEntry[] = [
  { key: 'howItWorks', href: institutionalPaths.howItWorks, route: 'howItWorks' },
  { key: 'pricing', href: institutionalPaths.pricing, route: 'pricing' },
  { key: 'planners', href: institutionalPaths.planners, route: 'planners' },
  { key: 'faq', href: institutionalPaths.faq, route: 'faq' },
];

export interface InstitutionalLayoutProps {
  currentRoute: InstitutionalRouteKind;
  children: ReactNode;
  /** Permite sobrescrever variáveis de ambiente nos testes sem alterar `import.meta.env`. */
  env?: Partial<ImportMetaEnv> | undefined;
}

/**
 * Moldura comum do Site Institucional (Navegação; Brand Kit; decisões 28, 123 D9, 372 e 376):
 * Topbar com Logo, links, Entrar e Criar nosso site; drawer acessível abaixo de 1024 px;
 * rodapé em Vinho Escuro com a coluna Parceria, Contato e a linha da empresa (sem Termos e
 * Privacidade enquanto os textos jurídicos não entram, 376(3)).
 */
export function InstitutionalLayout({ currentRoute, children, env }: InstitutionalLayoutProps) {
  const { t } = useTranslation('institutional');
  const [menuOpen, setMenuOpen] = useState(false);
  const drawerId = useId();
  const signInUrl = signInHref(env);
  const createUrl = startSiteHref(env);
  const company = companyLine(env);

  return (
    <div className="kore-inst">
      <a className="kore-inst__skip" href="#conteudo">
        {t('skipToContent')}
      </a>

      <header className="kore-inst__header">
        <div className="kore-inst__topbar">
          <a
            className="kore-inst__logo-link"
            href={institutionalPaths.home}
            aria-current={currentRoute === 'home' ? 'page' : undefined}
          >
            <Logo variant="wine" label={t('brand')} />
          </a>

          <nav className="kore-inst__nav" aria-label={t('nav.label')}>
            <ul className="kore-inst__nav-list">
              {NAV_ITEMS.map((item) => {
                const active = currentRoute === item.route;
                return (
                  <li key={item.key}>
                    <a
                      className={
                        active
                          ? 'kore-inst__nav-link kore-inst__nav-link--current'
                          : 'kore-inst__nav-link'
                      }
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                    >
                      {t(`nav.${item.key}`)}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="kore-inst__actions">
            <a className="kore-inst__sign-in" href={signInUrl}>
              {t('nav.signIn')}
            </a>
            <a className="kore-inst__cta" href={createUrl}>
              {t('nav.createSite')}
            </a>
          </div>

          <RadixDialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
            <RadixDialog.Trigger asChild>
              <button
                type="button"
                className="kore-inst__menu-trigger"
                aria-label={t('nav.openMenu')}
                aria-expanded={menuOpen}
                aria-controls={drawerId}
              >
                <Menu aria-hidden="true" strokeWidth={1.75} />
              </button>
            </RadixDialog.Trigger>

            <RadixDialog.Portal>
              <RadixDialog.Overlay className="kore-inst-drawer__overlay" />
              <RadixDialog.Content id={drawerId} className="kore-inst-drawer__content">
                <RadixDialog.Title className="kore-inst__skip">{t('nav.label')}</RadixDialog.Title>
                <div className="kore-inst-drawer__header">
                  <a
                    className="kore-inst__logo-link"
                    href={institutionalPaths.home}
                    onClick={() => setMenuOpen(false)}
                  >
                    <Logo variant="wine" label={t('brand')} />
                  </a>
                  <RadixDialog.Close asChild>
                    <button
                      type="button"
                      className="kore-inst-drawer__close"
                      aria-label={t('nav.closeMenu')}
                    >
                      <X aria-hidden="true" strokeWidth={1.75} />
                    </button>
                  </RadixDialog.Close>
                </div>

                <div className="kore-inst-drawer__body">
                  <nav aria-label={t('nav.label')}>
                    <ul className="kore-inst-drawer__list">
                      {NAV_ITEMS.map((item) => {
                        const active = currentRoute === item.route;
                        return (
                          <li key={item.key}>
                            <a
                              className={
                                active
                                  ? 'kore-inst-drawer__link kore-inst-drawer__link--current'
                                  : 'kore-inst-drawer__link'
                              }
                              href={item.href}
                              aria-current={active ? 'page' : undefined}
                              onClick={() => setMenuOpen(false)}
                            >
                              {t(`nav.${item.key}`)}
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  </nav>

                  <Divider />

                  <div className="kore-inst-drawer__actions">
                    <a
                      className="kore-inst-drawer__sign-in"
                      href={signInUrl}
                      onClick={() => setMenuOpen(false)}
                    >
                      {t('nav.signIn')}
                    </a>
                    <a
                      className="kore-inst-drawer__cta"
                      href={createUrl}
                      onClick={() => setMenuOpen(false)}
                    >
                      {t('nav.createSite')}
                    </a>
                  </div>
                </div>
              </RadixDialog.Content>
            </RadixDialog.Portal>
          </RadixDialog.Root>
        </div>
      </header>

      <main id="conteudo" className="kore-inst__main" tabIndex={-1}>
        {children}
      </main>

      <footer className="kore-inst__footer">
        <div className="kore-inst__footer-inner">
          <div className="kore-inst__footer-grid">
            <div className="kore-inst__footer-brand">
              <Logo variant="white" label={t('brand')} />
            </div>

            <div className="kore-inst__footer-col">
              <p className="kore-inst__footer-heading">{t('footer.koreTitle')}</p>
              <ul className="kore-inst__footer-list">
                <li>
                  <a className="kore-inst__footer-link" href={institutionalPaths.howItWorks}>
                    {t('nav.howItWorks')}
                  </a>
                </li>
                <li>
                  <a className="kore-inst__footer-link" href={institutionalPaths.pricing}>
                    {t('nav.pricing')}
                  </a>
                </li>
                <li>
                  <a className="kore-inst__footer-link" href={institutionalPaths.compare}>
                    {t('footer.compare')}
                  </a>
                </li>
                <li>
                  <a className="kore-inst__footer-link" href={institutionalPaths.faq}>
                    {t('nav.faq')}
                  </a>
                </li>
              </ul>
            </div>

            <div className="kore-inst__footer-col">
              <p className="kore-inst__footer-heading">{t('footer.partnershipTitle')}</p>
              <ul className="kore-inst__footer-list">
                <li>
                  <a className="kore-inst__footer-link" href={institutionalPaths.planners}>
                    {t('nav.planners')}
                  </a>
                </li>
              </ul>
            </div>

            <div className="kore-inst__footer-col">
              <p className="kore-inst__footer-heading">{t('footer.contactTitle')}</p>
              <ul className="kore-inst__footer-list">
                <li>
                  <a className="kore-inst__footer-link" href={`mailto:${CONTACT_EMAIL}`}>
                    {CONTACT_EMAIL}
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="kore-inst__footer-bottom">
            <p className="kore-inst__footer-legal">{t('footer.copyright')}</p>
            {company && <p className="kore-inst__footer-legal">{company}</p>}
          </div>
        </div>
      </footer>
    </div>
  );
}
