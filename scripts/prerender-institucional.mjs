// Pré-renderização estática do Site Institucional no build (decisão 372; ADR-10).
// Compila `src/institucional/entry-server.tsx` em SSR via Vite, gera o HTML de cada rota
// em `dist-institucional/<rota>/index.html` e remove o diretório temporário `.ssr`.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const outDir = resolve(projectRoot, 'dist-institucional');
const ssrOutDir = resolve(outDir, '.ssr');
const templatePath = resolve(outDir, 'index.html');
const template = readFileSync(templatePath, 'utf8');

try {
  await build({
    configFile: false,
    root: projectRoot,
    envDir: projectRoot,
    logLevel: 'silent',
    plugins: [react()],
    build: {
      ssr: resolve(projectRoot, 'src/institucional/entry-server.tsx'),
      outDir: ssrOutDir,
      emptyOutDir: true,
      rollupOptions: {
        output: { entryFileNames: 'entry-server.mjs', format: 'es' },
      },
    },
  });

  const serverModule = await import(pathToFileURL(resolve(ssrOutDir, 'entry-server.mjs')).href);
  const { prerenderRoutes, renderInstitutionalPage } = serverModule;

  for (const pathname of prerenderRoutes) {
    const html = renderInstitutionalPage({ template, pathname });
    const targetPath =
      pathname === '/' ? templatePath : resolve(outDir, pathname.replace(/^\/+/, ''), 'index.html');
    mkdirSync(dirname(targetPath), { recursive: true });
    writeFileSync(targetPath, html, 'utf8');
  }

  console.log(`Pré-renderização concluída: ${prerenderRoutes.join(', ')}`);
} finally {
  rmSync(ssrOutDir, { recursive: true, force: true });
}
