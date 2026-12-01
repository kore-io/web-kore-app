const PENDING_CONFIRM_STORAGE_KEY = 'kore.pixKeyConfirm';

/** O link vale 30 minutos (G1 RN06): o guardado passa disso, não vale mais. */
export const PENDING_CONFIRM_TTL_MS = 30 * 60_000;

export interface PixKeyConfirmLinkParams {
  weddingId: string;
  token: string;
}

export interface PixKeyCancelLinkParams {
  token: string | null;
  mode: 'first' | 'change';
}

/**
 * Lê `#w=<weddingId>&t=<token>` do fragmento do link de confirmação (G1 RN07; 382(3)).
 * Função pura (não limpa a barra nem o sessionStorage), segura sob React StrictMode.
 */
export function parseConfirmLinkFragment({
  hash,
}: {
  hash: string;
}): PixKeyConfirmLinkParams | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  const weddingId = params.get('w')?.trim() ?? '';
  const token = params.get('t')?.trim() ?? '';
  if (!weddingId || !token) return null;
  return { weddingId, token };
}

/**
 * Lê `#t=<token>` (troca) ou `#t=<token>&p=cadastro` (1ª chave) do link público de
 * cancelamento (G1 RN10; decisões 381(11), 382(3) e 383(1)).
 */
export function parseCancelLinkFragment({ hash }: { hash: string }): PixKeyCancelLinkParams {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return { token: null, mode: 'change' };
  const params = new URLSearchParams(raw);
  const token = params.get('t')?.trim() || null;
  const mode = params.get('p') === 'cadastro' ? 'first' : 'change';
  return { token, mode };
}

/**
 * Remove o `#fragmento` da barra de endereços assim que a página lê o token, para que o
 * segredo não fique visível nem passe a históricos ou extensões (G1 RN10; 382(3)).
 */
export function scrubCurrentUrlFragment(): void {
  if (typeof window === 'undefined' || !window.location.hash) return;
  try {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  } catch {
    // Ambientes sem suporte a replaceState (ex.: sandbox restrita) seguem normalmente.
  }
}

/**
 * Guarda `{ weddingId, token }` em sessionStorage só durante a passagem pelo Entrar,
 * evitando que o token vaze em `?next=`, logs ou redirecionamento do Google.
 */
export function savePendingPixKeyConfirm(params: PixKeyConfirmLinkParams): void {
  try {
    window.sessionStorage.setItem(
      PENDING_CONFIRM_STORAGE_KEY,
      JSON.stringify({ ...params, savedAt: Date.now() }),
    );
  } catch {
    // Ignora falha de quota/modo privado.
  }
}

/** Lê sem remover (seguro para inicializador de estado sob StrictMode). */
export function peekPendingPixKeyConfirm(): PixKeyConfirmLinkParams | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_CONFIRM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { weddingId?: unknown; token?: unknown; savedAt?: unknown };
    // Sem a hora, ou com mais de 30 minutos: o link já venceu, e o token sai do aparelho.
    if (
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt >= PENDING_CONFIRM_TTL_MS
    ) {
      clearPendingPixKeyConfirm();
      return null;
    }
    if (typeof parsed.weddingId === 'string' && typeof parsed.token === 'string') {
      const weddingId = parsed.weddingId.trim();
      const token = parsed.token.trim();
      if (weddingId && token) return { weddingId, token };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearPendingPixKeyConfirm(): void {
  try {
    window.sessionStorage.removeItem(PENDING_CONFIRM_STORAGE_KEY);
  } catch {
    // Ignora falha de storage.
  }
}
