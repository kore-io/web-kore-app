import { Divider, Logo } from '@kore-io/design';
import { Menu, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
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

const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

const SCROLL_LOCK_CLASS = 'kore-inst-scroll-lock';

export interface InstitutionalLayoutProps {
  currentRoute: InstitutionalRouteKind;
  children: ReactNode;
  /** Permite sobrescrever variáveis de ambiente nos testes sem alterar `import.meta.env`. */
  env?: Partial<ImportMetaEnv> | undefined;
}

/**
 * Moldura comum do Site Institucional (Navegação; Brand Kit; decisões 28, 123 D9, 372, 376 e 384):
 * Topbar com Logo, links, Entrar e Criar nosso site; drawer acessível abaixo de 1024 px sem
 * injetar `<style>` (respeita `style-src 'self'` da CSP); rodapé em Vinho Escuro com a coluna
 * Parceria, Contato e a linha da empresa (sem Termos e Privacidade enquanto os textos jurídicos
 * não entram, 376(3)).
 */
export function InstitutionalLayout({ currentRoute, children, env }: InstitutionalLayoutProps) {
  const { t } = useTranslation('institutional');
  const [menuOpen, setMenuOpen] = useState(false);
  const drawerId = useId();
  const drawerTitleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const signInUrl = signInHref(env);
  const createUrl = startSiteHref(env);
  const company = companyLine(env);

  function closeMenu({ restoreFocus }: { restoreFocus: boolean }) {
    setMenuOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }

  // Trava a rolagem por classe CSS (sem injetar `<style>`, CSP `style-src 'self'`), move o
  // foco ao abrir e fecha no Esc devolvendo o foco ao botão ☰.
  useEffect(() => {
    if (!menuOpen) return undefined;
    document.documentElement.classList.add(SCROLL_LOCK_CLASS);
    document.body.classList.add(SCROLL_LOCK_CLASS);
    closeButtonRef.current?.focus();

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMenuOpen(false);
        requestAnimationFrame(() => triggerRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.documentElement.classList.remove(SCROLL_LOCK_CLASS);
      document.body.classList.remove(SCROLL_LOCK_CLASS);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  // Fecha o drawer automaticamente ao alargar para computador (>= 1024 px, sugestão 2 do Crivo).
  useEffect(() => {
    if (!menuOpen || typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia('(min-width: 1024px)');
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMenuOpen(false);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [menuOpen]);

  function handleDrawerKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab' || !drawerRef.current) return;
    const focusables = [...drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)];
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return (
    <div className="kore-inst">
      <div className="kore-inst__shell" inert={menuOpen || undefined}>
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

            <button
              ref={triggerRef}
              type="button"
              className="kore-inst__menu-trigger"
              aria-label={t('nav.openMenu')}
              aria-expanded={menuOpen}
              aria-controls={drawerId}
              aria-haspopup="dialog"
              onClick={() => setMenuOpen(true)}
            >
              <Menu aria-hidden="true" strokeWidth={1.75} />
            </button>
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

      {menuOpen && (
        <div className="kore-inst-drawer">
          <div
            className="kore-inst-drawer__overlay"
            aria-hidden="true"
            onClick={() => closeMenu({ restoreFocus: true })}
          />
          <div
            ref={drawerRef}
            id={drawerId}
            role="dialog"
            aria-modal="true"
            aria-labelledby={drawerTitleId}
            className="kore-inst-drawer__content"
            onKeyDown={handleDrawerKeyDown}
          >
            <h2 id={drawerTitleId} className="kore-inst__skip">
              {t('nav.label')}
            </h2>
            <div className="kore-inst-drawer__header">
              <a
                className="kore-inst__logo-link"
                href={institutionalPaths.home}
                onClick={() => closeMenu({ restoreFocus: false })}
              >
                <Logo variant="wine" label={t('brand')} />
              </a>
              <button
                ref={closeButtonRef}
                type="button"
                className="kore-inst-drawer__close"
                aria-label={t('nav.closeMenu')}
                onClick={() => closeMenu({ restoreFocus: true })}
              >
                <X aria-hidden="true" strokeWidth={1.75} />
              </button>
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
                          onClick={() => closeMenu({ restoreFocus: false })}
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
                  onClick={() => closeMenu({ restoreFocus: false })}
                >
                  {t('nav.signIn')}
                </a>
                <a
                  className="kore-inst-drawer__cta"
                  href={createUrl}
                  onClick={() => closeMenu({ restoreFocus: false })}
                >
                  {t('nav.createSite')}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
