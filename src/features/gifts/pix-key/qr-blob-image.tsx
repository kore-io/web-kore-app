import { useEffect, useMemo } from 'react';

/**
 * Renderiza um QR code em SVG vindo da API via `Blob` URL em `<img />` (decisão 396(5)):
 * - sem `dangerouslySetInnerHTML` (evita injeção de script no SVG);
 * - compatível com a CSP `img-src 'self' blob:` (não usa `data:`);
 * - revoga o `ObjectURL` quando o SVG muda ou o componente desmonta.
 */
export function QrBlobImage({
  svg,
  alt,
  className,
}: {
  svg: string;
  alt: string;
  className?: string;
}) {
  const url = useMemo(() => {
    if (!svg) return null;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    return URL.createObjectURL(blob);
  }, [svg]);

  useEffect(() => {
    if (!url) return undefined;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [url]);

  if (!url) return null;
  return <img src={url} alt={alt} className={className} />;
}
