import { companyLine } from '../site/links';

/** Origem canônica do Site Institucional (SEO e Open Graph). */
export const KORE_ORIGIN = 'https://kore.com.br';

/** Contato institucional exibido no rodapé (Navegação do Site Institucional). */
export const CONTACT_EMAIL = 'contato@kore.com.br';

/** Contato de privacidade exibido no FAQ (Segurança & Privacidade; Pena, decisão 378). */
export const PRIVACY_EMAIL = 'privacidade@kore.com.br';

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

/** Endereço base do app (entrar, cadastro do casal e cadastro da cerimonialista). */
export function appOrigin(env: Partial<ImportMetaEnv> = import.meta.env): string {
  const configured = env.VITE_APP_URL?.trim();
  return stripTrailingSlash(configured || 'https://app.kore.com.br');
}

export function signInHref(env: Partial<ImportMetaEnv> = import.meta.env): string {
  return `${appOrigin(env)}/entrar`;
}

export function coupleSignUpHref(env: Partial<ImportMetaEnv> = import.meta.env): string {
  return `${appOrigin(env)}/cadastro`;
}

export function plannerSignUpHref(env: Partial<ImportMetaEnv> = import.meta.env): string {
  return `${appOrigin(env)}/cerimonialista/cadastro`;
}

/** O Simule está ligado neste build (Simule RN01; decisão 376(4) e 378)? */
export function isSimulatorEnabled(env: Partial<ImportMetaEnv> = import.meta.env): boolean {
  return env.VITE_SIMULATOR_ENABLED === 'true';
}

/**
 * Destino de "Criar nosso site" e "Simular nosso site" (Navegação; Simule RN01; decisão 376(4)):
 * - com `VITE_SIMULATOR_ENABLED=true`, abre `/simule` (na origem `VITE_SITE_URL` no local, ou
 *   no mesmo domínio em produção);
 * - com o Simule desligado, leva ao cadastro do casal no app (`${VITE_APP_URL}/cadastro`).
 */
export function startSiteHref(env: Partial<ImportMetaEnv> = import.meta.env): string {
  if (!isSimulatorEnabled(env)) {
    return coupleSignUpHref(env);
  }
  const siteOrigin = env.VITE_SITE_URL?.trim();
  return siteOrigin ? `${stripTrailingSlash(siteOrigin)}/simule` : '/simule';
}

export { companyLine };
