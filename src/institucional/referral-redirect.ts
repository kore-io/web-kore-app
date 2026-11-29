/**
 * Redirect de indicação `kore.com.br/i/{código}` (Cadastro RN08 e RN09; decisões 165(1) e
 * 372(4)): valida/normaliza `{código}`, preserva só UTMs permitidas e redireciona com 302
 * para `${APP_URL}/cadastro?indicacao={código}`, sem open-redirect e com cabeçalhos seguros.
 */
export const REFERRAL_CODE_PATTERN = /^[a-z0-9-]{1,100}$/;

export const ALLOWED_UTM_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign'] as const;

export const DEFAULT_APP_ORIGIN = 'https://app.kore.com.br';

const MAX_UTM_LENGTH = 200;

export const REFERRAL_REDIRECT_HEADERS = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
} as const;

export interface ReferralRedirectEnv {
  APP_URL?: string | undefined;
  VITE_APP_URL?: string | undefined;
}

/** Confere se o caminho pertence ao prefixo reservado `/i` ou `/i/...`. */
export function isReferralPath({ pathname }: { pathname: string }): boolean {
  return /^\/i(?:\/|$)/i.test(pathname);
}

/**
 * Extrai o único segmento após `/i/` (ex.: `/i/Juliana-Prado/` → `"Juliana-Prado"`).
 * Caminhos vazios (`/i`, `/i/`) ou com segmentos extras (`/i/a/b`) devolvem `null`.
 */
export function extractRawReferralSegment({ pathname }: { pathname: string }): string | null {
  const match = /^\/i\/([^/]+)\/?$/i.exec(pathname);
  return match?.[1] ?? null;
}

/**
 * Decodifica e normaliza o código de indicação (`a-z`, `0-9`, `-`, 1 a 100 caracteres).
 * Qualquer tentativa de open-redirect, barra, caractere fora da regra ou encoding inválido
 * devolve `null`.
 */
export function normalizeReferralCode({
  rawCode,
}: {
  rawCode: string | null | undefined;
}): string | null {
  if (!rawCode) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawCode);
  } catch {
    return null;
  }
  const normalized = decoded.trim().toLowerCase();
  return REFERRAL_CODE_PATTERN.test(normalized) ? normalized : null;
}

/** Garante origem `http:`/`https:` limpa para o app (impede open-redirect por env torta). */
export function sanitizeAppOrigin({ appUrl }: { appUrl?: string | undefined }): string {
  const trimmed = appUrl?.trim();
  if (!trimmed) return DEFAULT_APP_ORIGIN;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_APP_ORIGIN;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_APP_ORIGIN;
  }
}

function sanitizeUtmValue({ value }: { value: string }): string | null {
  const cleaned = value.replace(/[\r\n]/g, '').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, MAX_UTM_LENGTH);
}

/**
 * Monta o destino final do redirect `/i/{código}`:
 * - código válido → `${origin}/cadastro?indicacao={código}` (+ UTMs permitidas);
 * - código vazio ou inválido → `${origin}/cadastro` (+ UTMs permitidas, sem `indicacao`).
 */
export function buildReferralRedirectUrl({
  rawCode,
  searchParams,
  appUrl,
}: {
  rawCode?: string | null | undefined;
  searchParams?: URLSearchParams | string | undefined;
  appUrl?: string | undefined;
}): string {
  const origin = sanitizeAppOrigin({ appUrl });
  const target = new URL('/cadastro', `${origin}/`);
  const code = normalizeReferralCode({ rawCode });
  if (code) {
    target.searchParams.set('indicacao', code);
  }

  if (searchParams) {
    const params =
      typeof searchParams === 'string' ? new URLSearchParams(searchParams) : searchParams;
    for (const key of ALLOWED_UTM_PARAMS) {
      const rawValue = params.get(key);
      if (rawValue === null) continue;
      const sanitized = sanitizeUtmValue({ value: rawValue });
      if (sanitized) {
        target.searchParams.set(key, sanitized);
      }
    }
  }

  return target.toString();
}

/** Handler compartilhado pela Cloudflare Pages Function de `/i` e `/i/{código}`. */
export function handleReferralRedirect({
  request,
  env,
}: {
  request: Request;
  env?: ReferralRedirectEnv | undefined;
}): Response {
  const url = new URL(request.url);
  const rawCode = extractRawReferralSegment({ pathname: url.pathname });
  const location = buildReferralRedirectUrl({
    rawCode,
    searchParams: url.searchParams,
    appUrl: env?.APP_URL ?? env?.VITE_APP_URL,
  });

  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      ...REFERRAL_REDIRECT_HEADERS,
    },
  });
}
