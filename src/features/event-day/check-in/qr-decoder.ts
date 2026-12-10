export interface QrFrameDecoder {
  decode: (video: HTMLVideoElement) => Promise<string | null>;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<{ rawValue?: string }[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

async function createNativeDecoder(): Promise<QrFrameDecoder | null> {
  const globalWithDetector = globalThis as typeof globalThis & {
    BarcodeDetector?: BarcodeDetectorConstructor;
  };
  const Detector = globalWithDetector.BarcodeDetector;
  if (typeof Detector !== 'function') return null;

  try {
    if (typeof Detector.getSupportedFormats === 'function') {
      const formats = await Detector.getSupportedFormats();
      if (!formats.includes('qr_code')) return null;
    }
    const detector = new Detector({ formats: ['qr_code'] });
    return {
      decode: async (video) => {
        if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return null;
        const codes = await detector.detect(video);
        const value = codes.find(
          (item) => typeof item.rawValue === 'string' && item.rawValue,
        )?.rawValue;
        return value ?? null;
      },
    };
  } catch {
    return null;
  }
}

async function createJsQrDecoder(): Promise<QrFrameDecoder> {
  // Carregada sob demanda apenas quando o BarcodeDetector nativo não existe (408(4), 459(2)).
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });

  return {
    decode: async (video) => {
      if (!context || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        return null;
      }
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert',
      });
      return decoded?.data ?? null;
    },
  };
}

/**
 * Cria o leitor de quadros de QR sob demanda (CI RN05; decisões 408(4) e 459(2)):
 * `BarcodeDetector` nativo quando disponível; `jsqr` como único reserva, sem WASM nem `eval`.
 */
export async function createQrFrameDecoder(): Promise<QrFrameDecoder> {
  const native = await createNativeDecoder();
  if (native) return native;
  return createJsQrDecoder();
}
