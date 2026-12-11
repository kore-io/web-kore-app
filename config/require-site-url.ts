import { loadEnv } from 'vite';

/**
 * Exige `VITE_SITE_URL` válida no build do app (Check-in RN05; decisões 459(4) e 480(4)):
 * o leitor de QR valida o host exato do site dos convidados no aparelho; sem a variável, o
 * build falha em vez de cair silenciosamente em `window.location.origin`.
 */
export function requireBuildSiteUrl({
  command,
  mode,
  envDir = process.cwd(),
  processEnv = process.env,
}: {
  command: 'serve' | 'build';
  mode: string;
  envDir?: string;
  processEnv?: Record<string, string | undefined>;
}): string | undefined {
  if (command !== 'build') return undefined;
  const fileEnv = loadEnv(mode, envDir, 'VITE_');
  const raw = (processEnv.VITE_SITE_URL ?? fileEnv.VITE_SITE_URL ?? '').trim();
  if (!raw) {
    throw new Error(
      'VITE_SITE_URL é obrigatório no build do app (Check-in RN05; decisões 459(4) e 480(4)).',
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(
      `VITE_SITE_URL inválido no build do app: "${raw}" (informe uma URL http:// ou https://).`,
    );
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`VITE_SITE_URL inválido no build do app: "${raw}" (use http:// ou https://).`);
  }
  return raw;
}
