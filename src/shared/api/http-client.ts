/** Endereço da API (ex.: http://localhost:3000); vem do VITE_API_URL. */
const API_URL = import.meta.env.VITE_API_URL;

/** Endereço completo de um caminho da API (ex.: o início do login com Google). */
export function apiUrl({ path }: { path: string }) {
  return `${API_URL}${path}`;
}

/** Resposta de erro da API: o status e o corpo (`error` é o código, ex.: TOO_SOON). */
export class ApiError<TBody = unknown> extends Error {
  readonly status: number;
  readonly body: TBody;

  constructor({ status, body }: { status: number; body: TBody }) {
    super(`API respondeu ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

/** Tipo do erro dos hooks gerados pelo Orval: o ApiError com o corpo de erro da rota. */
export type ErrorType<TBody> = ApiError<TBody>;

type Listener = () => void;
const weddingBlockedListeners = new Set<Listener>();

/**
 * Avisa quando uma resposta da API traz o `403 WEDDING_BLOCKED` (Bloqueado RN07) ou o `409
 * WEDDING_DELETION_SCHEDULED` (Retenção RN05), venha ela de um hook ou de uma chamada direta.
 * Devolve a função que desliga o aviso.
 */
export function onWeddingBlocked(listener: Listener): () => void {
  weddingBlockedListeners.add(listener);
  return () => {
    weddingBlockedListeners.delete(listener);
  };
}

/** Por que a sessão de suporte acabou sozinha (Backoffice - acesso RN08). */
export type SupportEndReason = 'idle' | 'max_duration';

const supportEndedListeners = new Set<(reason: SupportEndReason) => void>();

/**
 * Avisa quando uma resposta da API traz o `403 SUPPORT_SESSION_ENDED`, que vem uma vez, no
 * pedido que encontrou o Ver como o casal vencido. Devolve a função que desliga o aviso.
 */
export function onSupportSessionEnded(listener: (reason: SupportEndReason) => void): () => void {
  supportEndedListeners.add(listener);
  return () => {
    supportEndedListeners.delete(listener);
  };
}

/** Código do erro no corpo da API (`error`), quando houver. */
export function apiErrorCode({ error }: { error: unknown }): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const body: unknown = error.body;
  if (typeof body === 'object' && body !== null && 'error' in body) {
    return typeof body.error === 'string' ? body.error : undefined;
  }
  return undefined;
}

async function readBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function throwApiError({ status, body }: { status: number; body: unknown }): never {
  const error = new ApiError({ status, body });
  const code = apiErrorCode({ error });
  if (code === 'WEDDING_BLOCKED' || code === 'WEDDING_DELETION_SCHEDULED') {
    weddingBlockedListeners.forEach((listener) => listener());
  }
  if (code === 'SUPPORT_SESSION_ENDED') {
    const reason = (body as { reason?: unknown }).reason === 'idle' ? 'idle' : 'max_duration';
    supportEndedListeners.forEach((listener) => listener(reason));
  }
  throw error;
}

/**
 * Mutator do Orval: fetch com o cookie de sessão (`credentials: 'include'`; o app e a API
 * ficam em subdomínios do mesmo site, SameSite=Lax) e erro tipado em ApiError.
 */
export async function httpClient<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(apiUrl({ path }), {
    ...init,
    credentials: 'include',
    headers: { Accept: 'application/json', ...init.headers },
  });
  const body = await readBody(response);
  if (!response.ok) {
    throwApiError({ status: response.status, body });
  }
  return body as T;
}

export type HttpClientEtagResult<T> =
  { status: 304; etag: string | null } | { status: 200; data: T; etag: string | null };

/**
 * Irmã do `httpClient` para GET condicional com `If-None-Match` (`ETag`) e `304 Not Modified`
 * (CI RN10; decisões 406(11) e 407(3)): preserva os ouvintes globais (`onSupportSessionEnded`
 * e `onWeddingBlocked`) em qualquer resposta de erro.
 */
export async function httpClientWithEtag<T>({
  path,
  etag,
  signal,
}: {
  path: string;
  etag?: string | null;
  signal?: AbortSignal;
}): Promise<HttpClientEtagResult<T>> {
  const response = await fetch(apiUrl({ path }), {
    method: 'GET',
    credentials: 'include',
    ...(signal && { signal }),
    headers: {
      Accept: 'application/json',
      ...(etag ? { 'If-None-Match': etag } : {}),
    },
  });
  if (response.status === 304) {
    return { status: 304, etag: response.headers.get('etag') ?? etag ?? null };
  }
  const body = await readBody(response);
  if (!response.ok) {
    throwApiError({ status: response.status, body });
  }
  return { status: 200, data: body as T, etag: response.headers.get('etag') };
}
