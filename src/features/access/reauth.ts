import { apiErrorCode } from '../../shared/api/http-client';
import type { ProfileKind } from './api/me-active-profile';
import { safeReturnPath } from './login-navigation';

/**
 * Sessão recente (Retenção RN08; decisão 231, B5-6): as ações sensíveis (Excluir o
 * casamento, a chave Pix, as ações de dinheiro do Backoffice) pedem uma sessão autenticada
 * há no máximo 10 minutos. Fora disso, a API responde `403 REAUTH_REQUIRED`, e o app pede o
 * login e volta à mesma tela. A marca fica no aparelho porque precisa atravessar a ida e a
 * volta do Google, que só levam o `next`. Ela guarda também o perfil ativo: a sessão nova
 * nasce sem perfil, e as áreas mandariam à Seleção de perfil.
 */
export const REAUTH_STORAGE_KEY = 'kore.reauthReturn';

/** Janela de sessão recente (Retenção RN08; G1 RN05): 10 minutos. */
export const RECENT_SESSION_MS = 10 * 60_000;

/**
 * Folga da tela ao abrir o cadastro da chave Pix, o Trocar chave e o Mudar nome ou cidade
 * (decisão 411): só vale como recente o login de menos de 5 minutos, para a sessão não vencer
 * no meio da digitação. O servidor segue com os 10 minutos de `RECENT_SESSION_MS`.
 */
export const OPEN_SESSION_MS = 5 * 60_000;

/** Confere se o login atual tem menos de 10 minutos (Retenção RN08; G1 RN04), ou de `maxAgeMs`. */
export function isSessionRecent({
  authenticatedAt,
  now = new Date(),
  maxAgeMs = RECENT_SESSION_MS,
}: {
  authenticatedAt: string | null | undefined;
  now?: Date;
  maxAgeMs?: number;
}): boolean {
  if (!authenticatedAt) return true;
  const at = Date.parse(authenticatedAt);
  if (Number.isNaN(at)) return true;
  return now.getTime() - at < maxAgeMs;
}

/** A tela de volta e o perfil que estava ativo (nulo: sem perfil, ex.: o staff). */
export interface ReauthReturn {
  path: string;
  profile: ProfileKind | null;
}

export function isReauthRequired({ error }: { error: unknown }): boolean {
  return apiErrorCode({ error }) === 'REAUTH_REQUIRED';
}

export function rememberReauthReturn({ path, profile }: ReauthReturn): void {
  try {
    window.sessionStorage.setItem(REAUTH_STORAGE_KEY, JSON.stringify({ path, profile }));
  } catch {
    // Sem armazenamento, o login segue o caminho de sempre.
  }
}

function isProfile(value: unknown): value is ProfileKind | null {
  return value === null || value === 'couple' || value === 'planner' || value === 'seller';
}

/**
 * Se este login é a reentrada para a tela `returnPath`, apaga a marca e devolve a volta:
 * vale uma vez, só para o mesmo caminho e só para um caminho do próprio app.
 */
export function consumeReauthReturn({
  returnPath,
}: {
  returnPath: string | undefined;
}): ReauthReturn | undefined {
  try {
    const stored = window.sessionStorage.getItem(REAUTH_STORAGE_KEY);
    if (stored === null) return undefined;
    window.sessionStorage.removeItem(REAUTH_STORAGE_KEY);
    const parsed = JSON.parse(stored) as Partial<ReauthReturn>;
    if (returnPath === undefined || safeReturnPath({ path: parsed.path }) !== returnPath) {
      return undefined;
    }
    return isProfile(parsed.profile) ? { path: returnPath, profile: parsed.profile } : undefined;
  } catch {
    return undefined;
  }
}
