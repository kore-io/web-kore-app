import { Alert, Button } from '@kore-io/design';
import { Camera, CameraOff, Flashlight, QrCode } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Audience } from '../../guests/hooks/use-active-wedding';
import { createQrFrameDecoder, type QrFrameDecoder } from './qr-decoder';

export type QrScannerStatus =
  'idle' | 'starting' | 'active' | 'denied' | 'no_camera' | 'invalid_qr';

const DECODE_INTERVAL_MS = 200;

interface TorchTrackCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
}

interface TorchConstraintSet extends MediaTrackConstraintSet {
  torch?: boolean;
}

function classifyCameraError(error: unknown): 'denied' | 'no_camera' {
  if (
    error instanceof DOMException ||
    (typeof error === 'object' && error !== null && 'name' in error)
  ) {
    const name = String((error as { name?: unknown }).name ?? '');
    if (
      name === 'NotAllowedError' ||
      name === 'PermissionDeniedError' ||
      name === 'SecurityError'
    ) {
      return 'denied';
    }
  }
  return 'no_camera';
}

/**
 * Leitor de QR na rota do Check-in (CI RN05 e RN07; Pena 59–64 e 84; decisões 408(4) e 459(2)):
 * - nunca pede a câmera automaticamente ao montar;
 * - só usa câmera traseira (`environment`), com lanterna quando `torch` é suportado;
 * - desliga todas as tracks imediatamente ao ler um QR, abrir grupo, trocar subaba, ocultar
 *   a aba (`visibilitychange`) ou desmontar;
 * - nunca navega nem registra o conteúdo lido.
 */
export function QrScanner({
  audience,
  status,
  onStatusChange,
  onDecoded,
  forceStop,
  startSignal,
  decoderFactory = createQrFrameDecoder,
}: {
  audience: Audience;
  status: QrScannerStatus;
  onStatusChange: (status: QrScannerStatus) => void;
  onDecoded: (rawText: string) => void;
  forceStop: boolean;
  startSignal: number;
  decoderFactory?: () => Promise<QrFrameDecoder>;
}) {
  const { t } = useTranslation('eventDay');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const decodingRef = useRef(false);
  const mountedRef = useRef(true);
  const startGenRef = useRef(0);
  const lastSignalRef = useRef(startSignal);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const stopTracks = useCallback(() => {
    startGenRef.current += 1;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    decodingRef.current = false;
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchAvailable(false);
    setTorchOn(false);
  }, []);

  const stopCamera = useCallback(
    (nextStatus: QrScannerStatus = 'idle') => {
      stopTracks();
      onStatusChange(nextStatus);
    },
    [stopTracks, onStatusChange],
  );

  const startCamera = useCallback(async () => {
    stopTracks();
    const generation = startGenRef.current;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      onStatusChange('no_camera');
      return;
    }

    onStatusChange('starting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
    } catch (error) {
      if (!mountedRef.current || startGenRef.current !== generation) return;
      onStatusChange(classifyCameraError(error));
      return;
    }

    if (!mountedRef.current || startGenRef.current !== generation) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    streamRef.current = stream;
    const track = stream.getVideoTracks()[0];
    const capabilities =
      track && typeof track.getCapabilities === 'function'
        ? (track.getCapabilities() as TorchTrackCapabilities)
        : undefined;
    setTorchAvailable(Boolean(capabilities?.torch));
    setTorchOn(false);
    onStatusChange('active');

    let decoder: QrFrameDecoder;
    try {
      decoder = await decoderFactory();
    } catch {
      if (mountedRef.current && startGenRef.current === generation) {
        stopCamera('no_camera');
      }
      return;
    }

    if (!mountedRef.current || startGenRef.current !== generation) {
      return;
    }

    timerRef.current = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || decodingRef.current) return;
      decodingRef.current = true;
      void decoder
        .decode(video)
        .then((raw) => {
          decodingRef.current = false;
          if (!raw || !mountedRef.current || startGenRef.current !== generation) return;
          stopTracks();
          onDecoded(raw);
        })
        .catch(() => {
          decodingRef.current = false;
        });
    }, DECODE_INTERVAL_MS);
  }, [decoderFactory, onDecoded, onStatusChange, stopCamera, stopTracks]);

  // Liga o stream ao elemento <video> assim que ele monta no estado `active`.
  useEffect(() => {
    if (status !== 'active') return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    const playPromise = video.play?.();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Ignora erro de autoplay em ambiente de teste sem mídia real.
      });
    }
  }, [status]);

  // Desliga a câmera imediatamente quando o pai abre um grupo ou troca de aba.
  useEffect(() => {
    if (!forceStop) return;
    if (streamRef.current || status === 'active' || status === 'starting') {
      stopTracks();
      if (status === 'active' || status === 'starting') {
        onStatusChange('idle');
      }
    }
  }, [forceStop, onStatusChange, status, stopTracks]);

  // Desliga a câmera ao ocultar a aba do navegador (CI RN05).
  useEffect(() => {
    function handleVisibilityChange() {
      if (document.hidden && (streamRef.current || status === 'active' || status === 'starting')) {
        stopCamera('idle');
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [status, stopCamera]);

  // Permite ao pai religar o leitor ao tocar em "Ler o próximo QR" ou "Ler outro QR".
  useEffect(() => {
    if (startSignal === lastSignalRef.current) return;
    lastSignalRef.current = startSignal;
    if (forceStop) return;
    const timer = window.setTimeout(() => {
      void startCamera();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [forceStop, startCamera, startSignal]);

  // Garante liberação das tracks ao desmontar o componente.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopTracks();
    };
  }, [stopTracks]);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || typeof track.applyConstraints !== 'function') return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as TorchConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Alguns aparelhos reportam torch mas recusam a constraint em runtime.
    }
  }

  if (status === 'active' || status === 'starting') {
    return (
      <section className="kore-check-in__scanner" aria-label={t('checkIn.scanner.idleTitle')}>
        <div className="kore-check-in__viewfinder">
          <video
            ref={videoRef}
            className="kore-check-in__video"
            playsInline
            muted
            autoPlay
            aria-label={t('checkIn.scanner.viewfinderAria')}
          />
        </div>
        <div className="kore-check-in__scanner-controls">
          {torchAvailable && (
            <Button
              type="button"
              variant="secondary"
              className="kore-check-in__touch-btn"
              onClick={() => void toggleTorch()}
            >
              <Flashlight aria-hidden="true" strokeWidth={1.75} />
              {torchOn ? t('checkIn.scanner.torchOff') : t('checkIn.scanner.torchOn')}
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            className="kore-check-in__touch-btn"
            onClick={() => stopCamera('idle')}
          >
            <CameraOff aria-hidden="true" strokeWidth={1.75} />
            {t('checkIn.scanner.stopCamera')}
          </Button>
        </div>
        <p className="kore-check-in__orientation">{t(`checkIn.scanner.orientation.${audience}`)}</p>
      </section>
    );
  }

  if (status === 'denied') {
    return (
      <section className="kore-check-in__scanner-card">
        <Alert tone="warning" title={t('checkIn.scanner.deniedTitle')}>
          <div className="kore-check-in__alert-body">
            <p className="kore-check-in__alert-text">
              {t(`checkIn.scanner.deniedDescription.${audience}`)}
            </p>
            <div className="kore-check-in__alert-actions">
              <Button
                type="button"
                variant="secondary"
                className="kore-check-in__touch-btn"
                onClick={() => void startCamera()}
              >
                {t('checkIn.scanner.retry')}
              </Button>
            </div>
          </div>
        </Alert>
      </section>
    );
  }

  if (status === 'no_camera') {
    return (
      <section className="kore-check-in__scanner-card">
        <Alert tone="info" title={t('checkIn.scanner.noCameraTitle')}>
          {t(`checkIn.scanner.noCameraDescription.${audience}`)}
        </Alert>
      </section>
    );
  }

  if (status === 'invalid_qr') {
    return (
      <section className="kore-check-in__scanner-card">
        <Alert tone="warning" title={t('checkIn.scanner.invalidTitle')}>
          <div className="kore-check-in__alert-body">
            <p className="kore-check-in__alert-text">
              {t(`checkIn.scanner.invalidDescription.${audience}`)}
            </p>
            <div className="kore-check-in__alert-actions">
              <Button
                type="button"
                variant="ghost"
                className="kore-check-in__touch-btn"
                onClick={() => void startCamera()}
              >
                {t('checkIn.scanner.scanAnother')}
              </Button>
            </div>
          </div>
        </Alert>
      </section>
    );
  }

  return (
    <section className="kore-check-in__scanner-card">
      <div className="kore-check-in__idle-head">
        <span className="kore-check-in__idle-icon" aria-hidden="true">
          <QrCode strokeWidth={1.75} />
        </span>
        <div className="kore-check-in__idle-copy">
          <h2 className="kore-check-in__idle-title">{t('checkIn.scanner.idleTitle')}</h2>
          <p className="kore-check-in__idle-desc">{t('checkIn.scanner.idleDescription')}</p>
        </div>
      </div>
      <div className="kore-check-in__idle-actions">
        <Button
          type="button"
          size="lg"
          className="kore-check-in__primary-touch"
          onClick={() => {
            void startCamera();
          }}
        >
          <Camera aria-hidden="true" strokeWidth={1.75} />
          {t('checkIn.scanner.startCamera')}
        </Button>
      </div>
    </section>
  );
}
