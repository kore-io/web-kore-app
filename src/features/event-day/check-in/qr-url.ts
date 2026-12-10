const QR_PATH_PATTERN = /^\/([a-z0-9-]+)\/grupo\/([A-Za-z0-9_-]{22})$/;

function isLocalDevHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

/**
 * Resolve o endereço-base esperado do site dos convidados para validar o QR no aparelho
 * (CI RN05; decisão 459(4)).
 */
export function defaultCheckInSiteUrl(): string {
  const configured = import.meta.env.VITE_SITE_URL?.trim();
  if (configured) return configured;
  if (typeof window !== 'undefined' && window.location?.origin) return window.location.origin;
  return '';
}

/**
 * Valida estritamente no aparelho o conteúdo de um QR lido pela câmera e extrai o token
 * do grupo (CI RN05; decisões 405, 407(3) e 459(4)):
 * - nunca navega nem registra o token;
 * - exige `https:` (ou o esquema exato de `localhost`/`127.0.0.1` no ambiente local);
 * - exige host exato igual ao `siteUrl` (sem `www.`, sem credenciais, sem outra porta);
 * - recusa qualquer query (`?`) ou fragmento (`#`), inclusive vazios;
 * - exige caminho `^/<slug>/grupo/[A-Za-z0-9_-]{22}$`;
 * - quando `expectedSlug` é informado (do `GET …/check-in`), exige o mesmo `<slug>`,
 *   barrando QR de outro casamento antes de chamar o servidor.
 */
export function parseCheckInQrToken({
  raw,
  siteUrl = defaultCheckInSiteUrl(),
  expectedSlug,
}: {
  raw: string;
  siteUrl?: string;
  expectedSlug?: string | null;
}): string | null {
  const trimmed = raw.trim();
  if (!trimmed || !siteUrl.trim()) return null;
  if (trimmed.includes('?') || trimmed.includes('#')) return null;

  let expected: URL;
  let parsed: URL;
  try {
    expected = new URL(siteUrl.trim());
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.username !== '' || parsed.password !== '') return null;
  if (parsed.search !== '' || parsed.hash !== '') return null;

  const localDev = isLocalDevHost(expected.hostname);
  if (localDev) {
    if (parsed.protocol !== expected.protocol) return null;
  } else {
    if (expected.protocol !== 'https:' || parsed.protocol !== 'https:') return null;
  }

  if (parsed.host !== expected.host) return null;

  const match = QR_PATH_PATTERN.exec(parsed.pathname);
  if (!match) return null;

  const [, slug, token] = match;
  if (!slug || !token) return null;
  if (expectedSlug !== undefined && slug !== expectedSlug) return null;

  return token;
}
