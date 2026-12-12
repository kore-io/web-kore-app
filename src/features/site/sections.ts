import type { SiteSectionResponse } from '../../shared/api/generated/model';

export type SectionKey =
  | 'basics'
  | 'appearance'
  | 'story'
  | 'countdown'
  | 'ceremony'
  | 'lodging'
  | 'dress_code'
  | 'faq'
  | 'gifts'
  | 'song_question'
  | 'thankYou';

/**
 * As seções do Editor na ordem da F2 (Dados básicos RN01) e o caminho de cada uma (214); a
 * Pergunta de música entra depois da FAQ na F4 (Música RN01), e o Agradecimento, no fim
 * (Agradecimento RN06).
 */
export const EDITOR_SECTIONS: readonly { key: SectionKey; slug: string }[] = [
  { key: 'basics', slug: 'dados-basicos' },
  { key: 'appearance', slug: 'aparencia' },
  { key: 'story', slug: 'nossa-historia' },
  { key: 'countdown', slug: 'contagem-regressiva' },
  { key: 'ceremony', slug: 'cerimonia-e-recepcao' },
  { key: 'lodging', slug: 'hospedagem-e-transporte' },
  { key: 'dress_code', slug: 'dress-code' },
  { key: 'faq', slug: 'faq' },
  { key: 'gifts', slug: 'presentes' },
  { key: 'song_question', slug: 'pergunta-de-musica' },
  { key: 'thankYou', slug: 'agradecimento' },
];

/** A Pergunta de música no Editor (Música RN01 e RN03: o /app/musicas desligado leva aqui). */
export const SONG_QUESTION_SLUG = 'pergunta-de-musica';

export const FIRST_SECTION_SLUG = 'dados-basicos';

export function sectionBySlug(slug: string | undefined) {
  return EDITOR_SECTIONS.find((section) => section.slug === slug);
}

export type SectionState = 'on' | 'off' | 'empty' | 'noKey';

/**
 * O estado na lista (Penpot 1.1): Dados básicos e Aparência estão sempre "ligada"; as
 * outras, "desligada" com o Switch desligado e "vazia" ligadas sem conteúdo (Seções RN03).
 * A Pergunta de música segue o próprio Switch (Música RN01).
 */
export function sectionState({
  key,
  sections,
  songQuestionEnabled,
  hasActiveKey,
}: {
  key: SectionKey;
  sections: readonly SiteSectionResponse[];
  songQuestionEnabled: boolean;
  /** A chave Pix em vigor, para os Presentes (nulo enquanto não se sabe; G2 RN08). */
  hasActiveKey?: boolean | undefined;
}): SectionState {
  if (key === 'song_question') return songQuestionEnabled ? 'on' : 'off';
  const section = sections.find((item) => item.type === key);
  if (!section) return 'on';
  if (!section.enabled) return 'off';
  // Os Presentes ligados sem chave: o site mostra o aviso (G2 RN08).
  if (key === 'gifts' && hasActiveKey === false) return 'noKey';
  return section.empty ? 'empty' : 'on';
}
