import { Alert, Button } from '@kore-io/design';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { QrBlobImage } from '../../../shared/components/qr-blob-image';

/**
 * Estado "Teste o QR no seu banco" (G1 RN04; decisões 115, 123 D2, 375 T4 e 380):
 * fica na própria tela (sem Dialog), exibe o QR real sem valor em fundo claro, o nome completo
 * digitado e as ações "Deu certo" (grava o pedido) e "O nome está errado" (volta ao formulário).
 */
export function QrTestPanel({
  qrSvg,
  holderName,
  submitting,
  error,
  onConfirm,
  onWrongName,
}: {
  qrSvg: string;
  holderName: string;
  submitting: boolean;
  error: string | null;
  onConfirm: () => void;
  onWrongName: () => void;
}) {
  const { t } = useTranslation('gifts');
  const titleId = useId();

  return (
    <section className="kore-pix-key__card kore-pix-key__test" aria-labelledby={titleId}>
      <h2 id={titleId} className="kore-pix-key__title">
        {t('pixKey.qrTest.title')}
      </h2>
      <p className="kore-pix-key__value">{t('pixKey.qrTest.body')}</p>
      <p className="kore-pix-key__hint">{t('pixKey.qrTest.legend')}</p>

      <div className="kore-pix-key__qr-frame">
        <QrBlobImage
          svg={qrSvg}
          alt={t('pixKey.qrTest.qrAlt')}
          className="kore-pix-key__qr-image"
        />
      </div>

      <p className="kore-pix-key__typed-name">
        {t('pixKey.qrTest.typedName', { holder: holderName })}
      </p>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="kore-pix-key__actions">
        <Button
          type="button"
          disabled={submitting}
          aria-busy={submitting || undefined}
          onClick={onConfirm}
        >
          {t('pixKey.qrTest.confirm')}
        </Button>
        <Button type="button" variant="secondary" disabled={submitting} onClick={onWrongName}>
          {t('pixKey.qrTest.wrongName')}
        </Button>
      </div>
    </section>
  );
}
