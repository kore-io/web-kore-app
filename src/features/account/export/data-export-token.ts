const STORAGE_KEY = 'kore.dataExportToken';

/** `#t=<token>` do link do e-mail (Conta RN21); nunca vai para `?`. */
export function dataExportTokenFromHash({ hash }: { hash: string }): string | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  return new URLSearchParams(raw).get('t')?.trim() || null;
}

/**
 * O token fica no sessionStorage enquanto a aba vive, para atravessar o Entrar (inclusive o do
 * Google) sem aparecer em `?next=`. Sozinho não abre nada: o arquivo pede a sessão da conta.
 */
export function saveDataExportToken(token: string): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, token);
  } catch {
    // Sem armazenamento, o token vale só enquanto a página estiver aberta.
  }
}

export function storedDataExportToken(): string | null {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearDataExportToken(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignora falha de storage.
  }
}
