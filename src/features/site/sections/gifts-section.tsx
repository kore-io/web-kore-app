import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useAreaPaths } from '../../../app/area';
import { usePixKeyControllerReadV1 } from '../../../shared/api/generated/gifts/gifts';
import type { SiteSectionResponse } from '../../../shared/api/generated/model';
import { GiftKeyNotice } from '../../gifts/list/gift-key-notice';
import { giftKeyState } from '../../gifts/list/gift-key-state';
import type { Audience } from '../../guests/hooks/use-active-wedding';
import { SectionFrame } from './section-forms';
import { useSiteSection } from './use-site-section';

/**
 * Site › Editor › Presentes (G2 RN08; decisões 375 D5, 379, 380 e 396): o Switch "Mostrar a
 * seção no site", o título e o link para a lista, que não aparece aqui. Sem chave Pix ativa,
 * o Alert leva à Chave Pix; desligar só esconde a seção.
 */
export function GiftsSection({
  weddingId,
  section,
  audience,
}: {
  weddingId: string;
  section: SiteSectionResponse;
  audience: Audience;
}) {
  const { t } = useTranslation('site');
  const area = useAreaPaths();
  const state = useSiteSection({
    weddingId,
    section,
    fromResponse: () => ({}),
    toBody: () => ({}),
    validate: () => ({}),
  });
  // A chave só interessa com a seção ligada, como a lista do Editor (G2 RN08).
  const pixKey = usePixKeyControllerReadV1(weddingId, {
    query: { enabled: state.draft.enabled },
  });
  const keyState = state.draft.enabled ? giftKeyState({ pixKey: pixKey.data }) : 'unknown';

  return (
    <SectionFrame
      state={state}
      audience={audience}
      empty={false}
      notice={
        <>
          <GiftKeyNotice keyState={keyState} audience={audience} />
          <p className="kore-site-section__help">
            {t('section.gifts.help')}{' '}
            <Link to={area.gifts} className="kore-site-section__link">
              {t('section.gifts.link')}
            </Link>
          </p>
        </>
      }
    >
      {null}
    </SectionFrame>
  );
}
