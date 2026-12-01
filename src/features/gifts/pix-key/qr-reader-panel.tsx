import { Alert, Button, Input, Spinner } from '@kore-io/design';
import { QrCode, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { getPixKeyControllerReadQrV1Url } from '../../../shared/api/generated/gifts/gifts';
import type { ReadPixQrResponse } from '../../../shared/api/generated/model';
import { httpClient } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { useErrorMessage } from '../../billing/lifecycle/blocked';
import { mapQrReadError, QR_ALLOWED_MIME_TYPES, validateQrImageFile } from './pix-key-validation';

/**
 * Leitor de QR / copia e cola da chave Pix do casal (G1 RN03; decisões 375 D6, 379, 381(9) e 383):
 * envia a imagem (multipart `file`, JPG/PNG/WebP até 4 MB) ou o texto (`{ copyPaste }`) para o
 * servidor ler e preencher os campos sem gravar nada.
 */
export function QrReaderPanel({
  weddingId,
  disabled = false,
  onFilled,
}: {
  weddingId: string;
  disabled?: boolean;
  onFilled: (data: ReadPixQrResponse) => void;
}) {
  const { t } = useTranslation('gifts');
  const errorMessage = useErrorMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'idle' | 'paste'>('idle');
  const [copyPaste, setCopyPaste] = useState('');
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function readFromFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Limpa o input para permitir reenviar o mesmo arquivo após correção.
    event.target.value = '';
    if (!file) return;

    const clientError = validateQrImageFile({ file, t });
    if (clientError) {
      setError(clientError);
      return;
    }

    setError(null);
    setReading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const data = await httpClient<ReadPixQrResponse>(getPixKeyControllerReadQrV1Url(weddingId), {
        method: 'POST',
        body: formData,
      });
      onFilled(data);
    } catch (failure) {
      setError(mapQrReadError({ error: failure, source: 'image', t }) ?? errorMessage(failure));
    } finally {
      setReading(false);
    }
  }

  async function readFromCopyPaste() {
    const trimmed = copyPaste.trim();
    if (!trimmed) {
      setError(t('pixKey.qrReader.invalid'));
      return;
    }

    setError(null);
    setReading(true);
    try {
      const data = await httpClient<ReadPixQrResponse>(getPixKeyControllerReadQrV1Url(weddingId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ copyPaste: trimmed }),
      });
      onFilled(data);
      setCopyPaste('');
      setMode('idle');
    } catch (failure) {
      setError(mapQrReadError({ error: failure, source: 'copyPaste', t }) ?? errorMessage(failure));
    } finally {
      setReading(false);
    }
  }

  return (
    <div className="kore-pix-key__qr-reader">
      <div className="kore-pix-key__qr-buttons">
        <input
          ref={fileInputRef}
          type="file"
          accept={QR_ALLOWED_MIME_TYPES.join(',')}
          className="kore-pix-key__file-input"
          tabIndex={-1}
          aria-hidden="true"
          disabled={disabled || reading}
          onChange={(event) => void readFromFile(event)}
        />
        <Button
          type="button"
          variant="secondary"
          className="kore-pix-key__icon-button"
          disabled={disabled || reading}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={16} aria-hidden="true" />
          {t('pixKey.qrReader.uploadImage')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="kore-pix-key__icon-button"
          disabled={disabled || reading}
          aria-expanded={mode === 'paste'}
          onClick={() => {
            setMode((prev) => (prev === 'paste' ? 'idle' : 'paste'));
            setError(null);
          }}
        >
          <QrCode size={16} aria-hidden="true" />
          {t('pixKey.qrReader.pasteCode')}
        </Button>
      </div>
      <p className="kore-pix-key__hint">{t('pixKey.qrReader.uploadHint')}</p>

      {mode === 'paste' && (
        <div className="kore-pix-key__paste-box">
          <FormField label={t('pixKey.qrReader.copyPasteLabel')}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                invalid={invalid}
                value={copyPaste}
                maxLength={1000}
                disabled={disabled || reading}
                autoComplete="off"
                onChange={(event) => {
                  setCopyPaste(event.target.value);
                  if (error) setError(null);
                }}
              />
            )}
          </FormField>
          <Button
            type="button"
            variant="secondary"
            disabled={disabled || reading}
            onClick={() => void readFromCopyPaste()}
          >
            {t('pixKey.qrReader.readCode')}
          </Button>
        </div>
      )}

      {reading && (
        <div className="kore-pix-key__qr-reading">
          <Spinner label={t('pixKey.qrReader.reading')} />
        </div>
      )}

      {error && <Alert tone="danger">{error}</Alert>}
    </div>
  );
}
