import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requireBuildSiteUrl } from '../config/require-site-url';
import viteConfig from '../vite.config';

describe('requireBuildSiteUrl (Check-in RN05; decisões 459(4) e 480(4))', () => {
  // O `loadEnv` do Vite também lê o `process.env`, onde o Vitest põe o `.env` de quem roda.
  beforeEach(() => {
    vi.stubEnv('VITE_SITE_URL', undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('falha no build quando VITE_SITE_URL está ausente, vazia ou inválida', () => {
    const emptyDir = mkdtempSync(join(tmpdir(), 'kore-site-url-'));
    try {
      expect(() =>
        requireBuildSiteUrl({
          command: 'build',
          mode: 'production',
          envDir: emptyDir,
          processEnv: {},
        }),
      ).toThrow(/VITE_SITE_URL é obrigatório/);

      expect(() =>
        requireBuildSiteUrl({
          command: 'build',
          mode: 'production',
          envDir: emptyDir,
          processEnv: { VITE_SITE_URL: '   ' },
        }),
      ).toThrow(/VITE_SITE_URL é obrigatório/);

      expect(() =>
        requireBuildSiteUrl({
          command: 'build',
          mode: 'production',
          envDir: emptyDir,
          processEnv: { VITE_SITE_URL: 'nao-e-url' },
        }),
      ).toThrow(/VITE_SITE_URL inválido/);

      expect(() =>
        requireBuildSiteUrl({
          command: 'build',
          mode: 'production',
          envDir: emptyDir,
          processEnv: { VITE_SITE_URL: 'javascript:alert(1)' },
        }),
      ).toThrow(/VITE_SITE_URL inválido/);
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it('aceita VITE_SITE_URL válida via processo ou .env no build e não bloqueia o serve', () => {
    const dirWithEnv = mkdtempSync(join(tmpdir(), 'kore-site-url-env-'));
    try {
      writeFileSync(join(dirWithEnv, '.env'), 'VITE_SITE_URL=http://localhost:5174\n');
      expect(
        requireBuildSiteUrl({
          command: 'build',
          mode: 'production',
          envDir: dirWithEnv,
          processEnv: {},
        }),
      ).toBe('http://localhost:5174');

      expect(
        requireBuildSiteUrl({
          command: 'build',
          mode: 'production',
          envDir: dirWithEnv,
          processEnv: { VITE_SITE_URL: 'https://kore.com.br' },
        }),
      ).toBe('https://kore.com.br');

      expect(
        requireBuildSiteUrl({
          command: 'serve',
          mode: 'development',
          envDir: dirWithEnv,
          processEnv: {},
        }),
      ).toBeUndefined();
    } finally {
      rmSync(dirWithEnv, { recursive: true, force: true });
    }
  });
});

describe('vite.config do app (decisão 480(4))', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('chama a trava no build, e não no servidor de desenvolvimento', () => {
    vi.stubEnv('VITE_SITE_URL', '');
    expect(() => viteConfig({ command: 'build', mode: 'production' })).toThrow(
      /VITE_SITE_URL é obrigatório/,
    );
    expect(() => viteConfig({ command: 'serve', mode: 'development' })).not.toThrow();
  });
});

/**
 * Resolve os imports estáticos relativos a partir de um arquivo TS/TSX, ignorando `import type`
 * e imports dinâmicos `import(...)`, para provar que `jsqr` nunca entra no chunk inicial do app.
 */
function collectStaticGraph(entryFile: string): { files: Set<string>; packages: Set<string> } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = [resolve(entryFile)];
  const staticImportRe =
    /(?:^|\n)\s*(?:import|export)\s+(?!type\b)[\s\S]*?\bfrom\s+['"]([^'"]+)['"]/g;
  const sideEffectImportRe = /(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g;
  const exts = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

  while (queue.length > 0) {
    const current = queue.pop();
    if (!current || files.has(current)) continue;
    let source: string;
    try {
      source = readFileSync(current, 'utf8');
    } catch {
      continue;
    }
    files.add(current);
    const specs: string[] = [];
    for (const re of [staticImportRe, sideEffectImportRe]) {
      re.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = re.exec(source)) !== null) {
        if (match[1]) specs.push(match[1]);
      }
    }
    for (const spec of specs) {
      if (!spec.startsWith('.')) {
        packages.add(spec);
        continue;
      }
      const base = resolve(dirname(current), spec);
      for (const ext of exts) {
        const candidate = `${base}${ext}`;
        if (files.has(candidate)) break;
        try {
          readFileSync(candidate, 'utf8');
          queue.push(candidate);
          break;
        } catch {
          // tenta a próxima extensão
        }
      }
    }
  }
  return { files, packages };
}

describe('jsqr fora do chunk inicial do app (Check-in RN05; decisão 459(2))', () => {
  it('não importa jsqr nem check-in-page estaticamente a partir do entry src/main.tsx', () => {
    const root = resolve(process.cwd());
    const graph = collectStaticGraph(join(root, 'src/main.tsx'));
    expect(graph.packages.has('jsqr')).toBe(false);
    expect(
      [...graph.files].some(
        (file) => file.endsWith('/check-in-page.tsx') || file.endsWith('/qr-decoder.ts'),
      ),
    ).toBe(false);

    const decoderSource = readFileSync(
      join(root, 'src/features/event-day/check-in/qr-decoder.ts'),
      'utf8',
    );
    expect(decoderSource).toContain("import('jsqr')");
    expect(decoderSource).not.toMatch(/^\s*import\s+.*from\s+['"]jsqr['"]/m);
  });
});
