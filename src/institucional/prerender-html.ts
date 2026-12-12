import { KORE_ORIGIN } from './links';
import type { PageMeta } from './routes';

const OG_IMAGE_PATH = '/og-kore.jpg';
const OG_IMAGE_SIZE = { width: 1200, height: 630 };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Metatags de SEO e Open Graph injetadas em cada HTML pré-renderizado (decisões 372 e 384(2)):
 * - em `production` (`indexable: true`): indexável, com `<link rel="canonical">` e `og:url`;
 * - fora de `production` (`indexable: false`): `<meta name="robots" content="noindex, nofollow" />`
 *   e sem `<link rel="canonical">`.
 */
export function buildHeadTags({
  meta,
  origin = KORE_ORIGIN,
  indexable = false,
}: {
  meta: PageMeta;
  origin?: string;
  indexable?: boolean;
}): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const canonicalUrl = `${cleanOrigin}${meta.canonicalPath}`;
  const ogImageUrl = `${cleanOrigin}${OG_IMAGE_PATH}`;
  return [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    ...(indexable
      ? [`<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`]
      : ['<meta name="robots" content="noindex, nofollow" />']),
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    '<meta property="og:type" content="website" />',
    ...(indexable ? [`<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`] : []),
    `<meta property="og:image" content="${escapeHtml(ogImageUrl)}" />`,
    `<meta property="og:image:width" content="${OG_IMAGE_SIZE.width}" />`,
    `<meta property="og:image:height" content="${OG_IMAGE_SIZE.height}" />`,
    // Prévia grande; título, descrição e imagem vêm das tags Open Graph (decisão 504(6)).
    '<meta name="twitter:card" content="summary_large_image" />',
  ].join('\n    ');
}

/**
 * Aplica o HTML pré-renderizado e os metadados ao `index.html` gerado pelo build do Vite.
 * Falha explícita se o template não tiver `#root` ou `<title>`.
 */
export function applyPrerenderHtml({
  template,
  appHtml,
  meta,
  origin = KORE_ORIGIN,
  indexable = false,
}: {
  template: string;
  appHtml: string;
  meta: PageMeta;
  origin?: string;
  indexable?: boolean;
}): string {
  if (!template.includes('<div id="root"></div>')) {
    throw new Error('Template sem <div id="root"></div> para pré-renderização.');
  }
  if (!/<title>[\s\S]*?<\/title>/.test(template)) {
    throw new Error('Template sem <title> para pré-renderização.');
  }
  const withHead = template.replace(/<title>[\s\S]*?<\/title>/, () =>
    buildHeadTags({ meta, origin, indexable }),
  );
  return withHead.replace('<div id="root"></div>', () => `<div id="root">${appHtml}</div>`);
}
