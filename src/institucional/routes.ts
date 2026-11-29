/**
 * Rotas do Site Institucional (Navegação do Site Institucional; decisão 372).
 * Todo primeiro segmento precisa constar no `ReservedSlugs` da API (Dados básicos RN07),
 * conferido em `src/app/reserved-slugs.test.ts`.
 */
export const institutionalPaths = {
  home: '/',
  howItWorks: '/como-funciona',
  pricing: '/precos',
  compare: '/comparar',
  planners: '/cerimonialistas',
  faq: '/faq',
} as const;

/** Primeiros segmentos reservados em `kore.com.br` pelo Institucional (inclui `/i/{código}`). */
export const INSTITUTIONAL_RESERVED_ROOTS = [
  'como-funciona',
  'precos',
  'comparar',
  'cerimonialistas',
  'faq',
  'i',
] as const;

export type InstitutionalRouteKind = keyof typeof institutionalPaths | 'notFound';

/** Rotas pré-renderizadas em HTML no build (decisão 372). */
export const PRERENDER_ROUTES: readonly string[] = [
  institutionalPaths.home,
  institutionalPaths.howItWorks,
  institutionalPaths.pricing,
  institutionalPaths.compare,
  institutionalPaths.planners,
  institutionalPaths.faq,
];

/** Normaliza o caminho (sem barra final fora da raiz, sensível a maiúsculas como a Pages) e devolve a rota ou `notFound`. */
export function parseInstitutionalRoute({
  pathname,
}: {
  pathname: string;
}): InstitutionalRouteKind {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  switch (normalized) {
    case institutionalPaths.home:
      return 'home';
    case institutionalPaths.howItWorks:
      return 'howItWorks';
    case institutionalPaths.pricing:
      return 'pricing';
    case institutionalPaths.compare:
      return 'compare';
    case institutionalPaths.planners:
      return 'planners';
    case institutionalPaths.faq:
      return 'faq';
    default:
      return 'notFound';
  }
}

export interface PageMeta {
  title: string;
  description: string;
  canonicalPath: string;
}

/**
 * Metadados de SEO por rota (Pena, `.prs/docs/2026-11-29-pena-institucional.md`; decisão 378).
 * Usados no HTML pré-renderizado e ao trocar de página.
 */
export function pageMeta({ route }: { route: InstitutionalRouteKind }): PageMeta {
  switch (route) {
    case 'howItWorks':
      return {
        title: 'Como funciona · Kore',
        description:
          'Cinco passos: montar de graça, publicar o site, convidar pelo WhatsApp, acompanhar as respostas e receber presentes por Pix.',
        canonicalPath: institutionalPaths.howItWorks,
      };
    case 'pricing':
      return {
        title: 'Preços do site de casamento · Kore',
        description:
          'R$\u00a0149 de ativação + R$\u00a029 por mês no ar, no máximo R$\u00a0449, pagos uma vez só. Calculem o valor de vocês.',
        canonicalPath: institutionalPaths.pricing,
      };
    case 'compare':
      return {
        title: 'Quanto custa cada opção? · Kore',
        description:
          'Comparem o Kore com outro site de casamento usando os números de vocês. A conta mostra quando a outra opção sai mais barata.',
        canonicalPath: institutionalPaths.compare,
      };
    case 'planners':
      return {
        title: 'Para cerimonialistas · Kore',
        description:
          'Use o Kore de graça: monte o site dos seus clientes, acompanhe cada casamento e ganhe comissão pelos casais que trouxer.',
        canonicalPath: institutionalPaths.planners,
      };
    case 'faq':
      return {
        title: 'Perguntas frequentes · Kore',
        description:
          'Preço, parcelamento, desistência, presentes por Pix, chave Pix e dados dos convidados: respostas sobre o Kore.',
        canonicalPath: institutionalPaths.faq,
      };
    case 'home':
      return {
        title: 'Kore · Site de casamento e lista de convidados',
        description:
          'Montem o site do casamento, convidem pelo WhatsApp e acompanhem quem confirmou. Presentes por Pix direto, com 0% de taxa do Kore.',
        canonicalPath: institutionalPaths.home,
      };
    case 'notFound':
      return {
        title: 'Página não encontrada · Kore',
        description:
          'O endereço pode estar incompleto ou com um erro de digitação. Se procuram o site de um casal, peçam o link ao casal.',
        canonicalPath: '/404',
      };
  }
}
