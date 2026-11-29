import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import institutional from '../shared/i18n/locales/pt-BR/institutional.json';

/** "e-mail" sem quebra no hífen (decisão 161); local para não puxar os catálogos do app. */
function withNonBreakingEmail(text: string): string {
  return text.replace(/\b([eE])-mail/g, '$1-\u2060mail');
}

function prepareCatalog<T>(node: T): T {
  if (typeof node === 'string') return withNonBreakingEmail(node) as T;
  if (node && typeof node === 'object') {
    return Object.fromEntries(
      Object.entries(node).map(([key, value]) => [key, prepareCatalog(value)]),
    ) as T;
  }
  return node;
}

/**
 * Instância de i18n própria do Site Institucional (no molde de `src/site/i18n.ts`):
 * carrega só o namespace `institutional` para manter o bundle leve (decisão 372),
 * aplicando a regra do hífen de "e-mail" (decisão 161).
 */
export const institutionalI18n = i18n.createInstance();

void institutionalI18n.use(initReactI18next).init({
  lng: 'pt-BR',
  fallbackLng: 'pt-BR',
  resources: { 'pt-BR': { institutional: prepareCatalog(institutional) } },
  defaultNS: 'institutional',
  ns: ['institutional'],
  interpolation: { escapeValue: false },
  returnNull: false,
});
