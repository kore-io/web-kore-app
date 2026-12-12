import { resolveConfiguredAppOrigin } from './referral-redirect';

/**
 * Trava do build do Site Institucional (decisão 504(5)): sem `VITE_APP_URL` válida, Entrar e
 * Cadastro cairiam no app de production, então o build para aqui em vez de usar um padrão.
 */
export function assertBuildAppUrl({ env }: { env: Record<string, string | undefined> }): void {
  if (resolveConfiguredAppOrigin({ appUrl: env.VITE_APP_URL })) return;
  throw new Error(
    '[kore-institucional] VITE_APP_URL ausente ou inválida: o build do Site Institucional precisa do endereço do app do ambiente (http ou https), como em .env.example.',
  );
}
