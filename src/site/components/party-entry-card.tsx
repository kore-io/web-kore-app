import { Alert } from '@kore-io/design';
import { QrCode } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PublicSiteResponse } from '../../shared/api/generated/model';
import { QrBlobImage } from '../../shared/components/qr-blob-image';

/**
 * Cartão "Sua mesa" / "Mesas do grupo" / "Entrada na festa" do grupo identificado no site
 * (MQ RN01–RN11; Pena 23–30; decisões 406(10), 410(1) e 459(9)):
 * - visitante nunca vê (`viewer.party === null`);
 * - nome da mesa sempre escapado como texto puro;
 * - QR sempre em `<QrBlobImage />` (`Blob` URL compatível com CSP `img-src 'self' blob:`)
 *   sobre fundo branco puro dentro de `<dialog>` nativo em tela cheia;
 * - prévia como grupo exibe nota de mesa oculta (Pena 29) e aviso do QR sem token (Pena 30).
 */
export function PartyEntryCard({ site }: { site: PublicSiteResponse }) {
  const { t } = useTranslation('publicSite');
  const [qrOpen, setQrOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const party = site.viewer.party;
  if (!party) return null;

  const togetherTable = party.table?.together?.trim() || null;
  const seatedGuests = party.table?.guests ?? [];
  const hasTogether = togetherTable !== null;
  const hasGuests = !hasTogether && seatedGuests.length > 0;
  const hasTable = hasTogether || hasGuests;

  const entryQrSvg = party.entryQr?.svg ?? null;
  const hasQr = entryQrSvg !== null && entryQrSvg.length > 0;
  const isPreview = site.viewer.kind === 'preview';
  const hasQrPreview = isPreview && party.entryQrPreview && !hasQr;

  if (!hasTable && !hasQr && !hasQrPreview) return null;

  const previewHiddenNote =
    isPreview && hasTable && party.tableHiddenReason
      ? t(`entryCard.previewHidden.${party.tableHiddenReason}`)
      : null;

  function handleCloseQr() {
    setQrOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <section
      className="kore-site-entry"
      aria-label={
        hasTogether
          ? t('entryCard.yourTableAria', { table: togetherTable })
          : hasGuests
            ? t('entryCard.groupTables')
            : t('entryCard.qrOnlyTitle')
      }
    >
      <div className="kore-site-entry__inner">
        {previewHiddenNote && <Alert tone="info">{previewHiddenNote}</Alert>}

        <div className="kore-site-entry__card">
          {hasTogether && (
            <div className="kore-site-entry__together">
              <p className="kore-site-entry__label">{t('entryCard.yourTable')}</p>
              <p className="kore-site-entry__table-name">{togetherTable}</p>
            </div>
          )}

          {hasGuests && (
            <div className="kore-site-entry__divided">
              <h2 className="kore-site-entry__title">{t('entryCard.groupTables')}</h2>
              <ul className="kore-site-entry__guest-list">
                {seatedGuests.map((guest, index) => (
                  <li key={`${guest.name}-${index}`} className="kore-site-entry__guest-item">
                    {t('entryCard.guestRow', { name: guest.name, table: guest.table })}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!hasTable && (
            <div className="kore-site-entry__qr-only">
              <h2 className="kore-site-entry__title">{t('entryCard.qrOnlyTitle')}</h2>
              {hasQr && <p className="kore-site-entry__help">{t('entryCard.qrOnlyHelp')}</p>}
            </div>
          )}

          {hasQr && (
            <div className="kore-site-entry__actions">
              <button
                ref={triggerRef}
                type="button"
                className="kore-site-entry__qr-btn"
                onClick={() => setQrOpen(true)}
              >
                <QrCode aria-hidden="true" strokeWidth={1.75} />
                {t('entryCard.showQrButton')}
              </button>
            </div>
          )}

          {hasQrPreview && (
            <p className="kore-site-entry__qr-preview">{t('entryCard.previewQrPlaceholder')}</p>
          )}
        </div>
      </div>

      {hasQr && entryQrSvg && (
        <EntryQrDialog
          open={qrOpen}
          partyName={party.name}
          svg={entryQrSvg}
          onClose={handleCloseQr}
        />
      )}
    </section>
  );
}

/**
 * Dialog nativo em tela cheia do QR de entrada (MQ RN06; Pena 27 e 28; molde PhotoViewer):
 * QR sempre preto sobre branco com margem branca, fora das cores/tema do casal, >= 200 px.
 */
function EntryQrDialog({
  open,
  partyName,
  svg,
  onClose,
}: {
  open: boolean;
  partyName: string;
  svg: string;
  onClose: () => void;
}) {
  const { t } = useTranslation('publicSite');
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (open && !element.open) {
      if (typeof element.showModal === 'function') {
        element.showModal();
      } else {
        element.setAttribute('open', '');
      }
    }
    if (!open && element.open) {
      if (typeof element.close === 'function') {
        element.close();
      } else {
        element.removeAttribute('open');
      }
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="kore-site-qr-dialog"
      aria-label={t('entryCard.dialogLabel')}
      onClose={onClose}
    >
      {open && (
        <div className="kore-site-qr-dialog__frame">
          <p className="kore-site-qr-dialog__party">{partyName}</p>
          <p className="kore-site-qr-dialog__instruction">{t('entryCard.dialogInstruction')}</p>
          <div className="kore-site-qr-dialog__canvas">
            <QrBlobImage
              svg={svg}
              alt={t('entryCard.qrAlt', { name: partyName })}
              className="kore-site-qr-dialog__image"
            />
          </div>
          <p className="kore-site-qr-dialog__tip">{t('entryCard.dialogTip')}</p>
          <button type="button" className="kore-site-qr-dialog__close" onClick={onClose}>
            {t('entryCard.dialogClose')}
          </button>
        </div>
      )}
    </dialog>
  );
}
