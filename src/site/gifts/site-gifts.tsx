import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DefaultGiftImage } from '../../features/gifts/list/default-gift-image';
import { giftValueText } from '../../features/gifts/list/gift-draft';
import type { PublicGiftResponse, PublicSiteResponse } from '../../shared/api/generated/model';
import { useIdempotencyKeys } from '../../shared/idempotency';
import { GiftDialog } from './gift-dialog';
import { usePublicGifts } from './use-public-gifts';

/**
 * A seção Presentes do site (Presentes no site RN02 a RN04 e RN11; decisão 421): a lista, ou
 * o aviso de quando o casal ainda não tem chave Pix. Na prévia, o Dar presente fica
 * desabilitado, com o motivo uma vez acima da grade.
 */
export function SiteGifts({ site }: { site: PublicSiteResponse }) {
  const { t } = useTranslation('publicSite');
  const { list, loading, gone, error, retry } = usePublicGifts({ slug: site.slug });
  const [open, setOpen] = useState<PublicGiftResponse | null>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const reasonId = useId();
  // Fica na seção: fechar o modal depois de uma falha não troca a chave do mesmo envio.
  const keys = useIdempotencyKeys();
  const preview = site.viewer.kind === 'preview';

  function close() {
    setOpen(null);
    origin.current?.focus();
  }

  // Com o modal aberto, reler a lista (depois de avisar ou de desfazer) não o desmonta.
  if (loading && !open) {
    return (
      <ul className="kore-site-gifts" aria-busy="true">
        {[0, 1, 2].map((index) => (
          <li key={index} className="kore-site-gifts__skeleton" aria-hidden="true" />
        ))}
      </ul>
    );
  }
  if (error && !open) {
    return (
      <div className="kore-site-gifts__error">
        <p className="kore-site-rsvp__notice" role="alert">
          {t(`gifts.errors.${error}`)}
        </p>
        <button type="button" className="kore-site-rsvp__secondary" onClick={retry}>
          {t('gifts.retry')}
        </button>
      </div>
    );
  }
  // Com o modal aberto, a lista que sumiu não o leva junto: o aviso fica nele (RN10).
  if (!list || (gone && !open)) return null;
  if (list.state === 'no_key' && !open) {
    return <p className="kore-site-section__text">{t('gifts.noKey')}</p>;
  }

  return (
    <>
      <p className="kore-site-section__text">{t('gifts.intro')}</p>
      {preview && (
        <p id={reasonId} className="kore-site-rsvp__help">
          {t('gifts.preview')}
        </p>
      )}
      <ul className="kore-site-gifts">
        {list.items.map((gift) => (
          <li key={gift.id} className="kore-site-gift">
            {gift.image ? (
              <img
                className="kore-site-gift__image"
                src={gift.image.url}
                alt=""
                loading="lazy"
                width={gift.image.width}
                height={gift.image.height}
              />
            ) : (
              <DefaultGiftImage className="kore-site-gift__image" />
            )}
            <div className="kore-site-gift__body">
              <h3 className="kore-site-gift__title">{gift.title}</h3>
              {gift.description && (
                <p className="kore-site-gift__description">{gift.description}</p>
              )}
              <p className="kore-site-gift__value">
                {giftValueText({ gift, other: t('gifts.otherValue') })}
              </p>
              <button
                type="button"
                className="kore-site-rsvp__submit"
                aria-label={t('gifts.giveLabel', { title: gift.title })}
                disabled={preview}
                {...(preview && { 'aria-describedby': reasonId })}
                onClick={(event) => {
                  origin.current = event.currentTarget;
                  setOpen(gift);
                }}
              >
                {t('gifts.give')}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {open && (
        <GiftDialog
          slug={site.slug}
          gift={list.items.find((gift) => gift.id === open.id) ?? open}
          visitor={site.viewer.kind === 'visitor'}
          signers={site.viewer.kind === 'party' ? list.signers : null}
          timezone={site.timezone}
          keys={keys}
          onClose={close}
        />
      )}
    </>
  );
}
