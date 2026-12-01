import { useEffect, useRef } from 'react';

/**
 * Renderiza um QR code em SVG vindo da API via `Blob` URL em `<img />` (decisão 396(5)):
 * - sem `dangerouslySetInnerHTML` (evita injeção de script no SVG);
 * - compatível com a CSP `img-src 'self' blob:` (não usa `data:`);
 * - cria e revoga o `ObjectURL` no mesmo efeito direto no `<img>`, seguro sob React StrictMode.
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
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (!img || !svg) return undefined;
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.src = url;
    return () => {
      img.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [svg]);

  if (!svg) return null;
  return <img ref={imgRef} alt={alt} className={className} />;
}
