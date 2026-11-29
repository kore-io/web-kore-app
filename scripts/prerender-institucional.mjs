// Pré-renderização estática e artefatos por ambiente do Site Institucional (decisões 372, 384 e 393).
// Compila `src/institucional/entry-server.tsx` em SSR via Vite, gera o HTML de cada rota
// como arquivo plano em `dist-institucional/<rota>.html` (para a Cloudflare Pages responder
// 200 direto em `/<rota>` sem redirecionar 308 para `/<rota>/`), escreve `_headers`,
// `robots.txt` e (só em production) `sitemap.xml`, e remove o diretório temporário `.ssr`.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import react from '@vitejs/plugin-react';
import { build, loadEnv } from 'vite';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const outDir = resolve(projectRoot, 'dist-institucional');
const ssrOutDir = resolve(outDir, '.ssr');
const templatePath = resolve(outDir, 'index.html');
const template = readFileSync(templatePath, 'utf8');
const env = { ...loadEnv('production', projectRoot, ''), ...process.env };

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
  const {
    buildHeadersFile,
    buildRobotsTxt,
    buildSitemapXml,
    isProductionBuild,
    prerenderRoutes,
    renderInstitutionalPage,
  } = serverModule;

  const production = isProductionBuild({ env });

  for (const pathname of prerenderRoutes) {
    const html = renderInstitutionalPage({ template, pathname, indexable: production });
    const targetPath =
      pathname === '/' ? templatePath : resolve(outDir, `${pathname.replace(/^\/+/, '')}.html`);
    mkdirSync(dirname(targetPath), { recursive: true });
    writeFileSync(targetPath, html, 'utf8');
  }

  // Decisão 393(2): `404.html` servido pela Cloudflare Pages para endereços inexistentes
  // (sempre noindex e fora do sitemap.xml).
  writeFileSync(
    resolve(outDir, '404.html'),
    renderInstitutionalPage({ template, pathname: '/404', indexable: false }),
    'utf8',
  );

  writeFileSync(
    resolve(outDir, '_headers'),
    buildHeadersFile({ apiUrl: env.VITE_API_URL, production }),
    'utf8',
  );
  writeFileSync(resolve(outDir, 'robots.txt'), buildRobotsTxt({ production }), 'utf8');
  if (production) {
    writeFileSync(
      resolve(outDir, 'sitemap.xml'),
      buildSitemapXml({ routes: prerenderRoutes }),
      'utf8',
    );
  } else {
    rmSync(resolve(outDir, 'sitemap.xml'), { force: true });
  }

  console.log(
    `Pré-renderização concluída (${production ? 'production/indexável' : 'noindex'}): ${prerenderRoutes.join(', ')} + 404.html`,
  );
} finally {
  rmSync(ssrOutDir, { recursive: true, force: true });
}
