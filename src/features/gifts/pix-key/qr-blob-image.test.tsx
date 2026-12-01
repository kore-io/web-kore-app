import { render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QrBlobImage } from './qr-blob-image';

describe('QrBlobImage (G1 RN04; decisão 396(5))', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mantém um Blob URL vivo sob React StrictMode e revoga no unmount', () => {
    let seq = 0;
    const revoked: string[] = [];
    vi.spyOn(globalThis.URL, 'createObjectURL').mockImplementation(() => `blob:qr-${++seq}`);
    vi.spyOn(globalThis.URL, 'revokeObjectURL').mockImplementation((url) => {
      revoked.push(url);
    });

    const { unmount } = render(
      <StrictMode>
        <QrBlobImage svg="<svg></svg>" alt="QR code de teste do Pix, sem valor" />
      </StrictMode>,
    );

    const img = screen.getByRole('img', { name: 'QR code de teste do Pix, sem valor' });
    const liveUrl = img.getAttribute('src');
    // StrictMode monta, limpa (revogando o 1º) e remonta com um URL novo e ativo.
    expect(liveUrl).toBe('blob:qr-2');
    expect(revoked).toEqual(['blob:qr-1']);
    expect(revoked).not.toContain(liveUrl);

    unmount();
    expect(revoked).toEqual(['blob:qr-1', 'blob:qr-2']);
  });
});
