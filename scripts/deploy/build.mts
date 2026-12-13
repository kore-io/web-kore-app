// Monta o que a Cloudflare Pages publica num ambiente: deploy-out/app e deploy-out/site (o
// Institucional e o site do casal no mesmo host, decisão 384). Não publica nada.
// Uso: node scripts/deploy/build.mts <homolog|production>
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const COMPANY = ['VITE_COMPANY_NAME', 'VITE_COMPANY_CNPJ', 'VITE_COMPANY_ADDRESS'];

/** Junta `from` em `to`. Arquivo de mesmo nome só passa se for igual: um não cobre o outro. */
export function mergeInto({ from, to, skip }: { from: string; to: string; skip: string[] }) {
  for (const entry of readdirSync(from, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const source = join(entry.parentPath, entry.name);
    const path = source.slice(from.length + 1);
    if (skip.includes(path)) continue;
    const target = join(to, path);
    if (existsSync(target) && !readFileSync(target).equals(readFileSync(source))) {
      throw new Error(`os dois sites têm um ${path} diferente`);
    }
    cpSync(source, target);
  }
}

/** O que não passa pelo worker: as páginas do Institucional e os arquivos. */
export function buildRoutes({ files }: { files: string[] }) {
  const exclude = new Set(['/', '/assets/*']);
  for (const file of files) {
    // O /404 fica com o worker: pode ser o endereço de um casal.
    if (file.startsWith('_') || ['index.html', '404.html'].includes(file)) continue;
    if (file.endsWith('.html')) {
      const page = `/${file.slice(0, -'.html'.length)}`;
      exclude.add(page).add(`${page}/`);
    } else exclude.add(`/${file}`);
  }
  return { version: 1, include: ['/*'], exclude: [...exclude].sort() };
}

/** Uma pasta com o Institucional na raiz e o HTML do site do casal em `/_site`. */
export function assembleSite({
  institutional,
  couple,
  out,
}: {
  institutional: string;
  couple: string;
  out: string;
}) {
  cpSync(institutional, out, { recursive: true });
  // O _headers do site do casal não vale na pasta junta: o worker manda os dele na resposta.
  mergeInto({ from: couple, to: out, skip: ['index.html', '_headers'] });
  cpSync(join(couple, 'index.html'), join(out, '_site.html'));
}

/** O app de homologação fora dos buscadores (decisão 523). */
export function hideFromSearch({ headers }: { headers: string }): string {
  // Dentro do bloco que já existe: na Pages, um segundo `/*` substitui o primeiro.
  if (headers.split(/^\/\*$/m).length !== 2) throw new Error('o _headers precisa de um bloco /*');
  return headers.replace(/^\/\*$/m, '/*\n  X-Robots-Tag: noindex, nofollow');
}

async function main() {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const environment = process.argv[2] ?? '';
  if (!['homolog', 'production'].includes(environment)) {
    throw new Error('uso: node scripts/deploy/build.mts <homolog|production>');
  }
  // Um `.env` da máquina entraria no pacote sem ninguém ver.
  const local = readdirSync(root).filter((name) => /^\.env(\..+)?$/.test(name));
  if (local.some((name) => name !== '.env.example')) {
    throw new Error(`tire daqui antes: ${local.filter((n) => n !== '.env.example').join(', ')}`);
  }
  const values = parseEnv(readFileSync(resolve(root, `deploy/${environment}.env`), 'utf8'));
  const missing = ['VITE_API_URL', 'VITE_APP_URL', 'VITE_SITE_URL', 'IMAGES_ORIGIN'].filter(
    (name) => !values[name],
  );
  if (missing.length) throw new Error(`faltam em deploy/${environment}.env: ${missing.join(', ')}`);
  // O arquivo do ambiente vence qualquer VITE_* de quem roda.
  const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith('VITE_'));
  const env = { ...Object.fromEntries(inherited), ...values } as NodeJS.ProcessEnv;
  const version = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  }).trim();

  for (const script of ['build', 'build:site', 'build:institucional']) {
    execFileSync('pnpm', ['run', script], { cwd: root, env, stdio: 'inherit' });
  }

  const out = resolve(root, 'deploy-out');
  const app = join(out, 'app');
  const site = join(out, 'site');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);
  cpSync(resolve(root, 'dist'), app, { recursive: true });
  if (environment !== 'production') {
    const headers = readFileSync(join(app, '_headers'), 'utf8');
    writeFileSync(join(app, '_headers'), hideFromSearch({ headers }));
  }
  assembleSite({
    institutional: resolve(root, 'dist-institucional'),
    couple: resolve(root, 'dist-site'),
    out: site,
  });

  const { build } = await import('vite');
  await build({
    configFile: false,
    envDir: false,
    root,
    logLevel: 'warn',
    publicDir: false,
    define: {
      KORE_EDGE: JSON.stringify({
        APP_URL: values.VITE_APP_URL,
        API_URL: values.VITE_API_URL,
        IMAGES_ORIGIN: values.IMAGES_ORIGIN,
      }),
    },
    build: {
      ssr: resolve(root, 'site/worker.ts'),
      outDir: join(out, 'worker'),
      rollupOptions: { output: { entryFileNames: '_worker.js', format: 'es' } },
    },
  });
  renameSync(join(out, 'worker/_worker.js'), join(site, '_worker.js'));
  rmSync(join(out, 'worker'), { recursive: true });

  // A publicação confere no ar se a versão é esta.
  for (const folder of [app, site]) {
    writeFileSync(join(folder, 'version.json'), `${JSON.stringify({ environment, version })}\n`);
  }
  const files = readdirSync(site, { withFileTypes: true }).filter((entry) => entry.isFile());
  const routes = buildRoutes({ files: files.map((entry) => entry.name) });
  writeFileSync(join(site, '_routes.json'), `${JSON.stringify(routes, null, 2)}\n`);
  const missingCompanyData = COMPANY.filter((name) => !values[name]?.trim());
  writeFileSync(
    join(out, 'release.json'),
    `${JSON.stringify({ environment, version, missingCompanyData })}\n`,
  );
  console.log(`pacote de ${environment}, versão ${version}: deploy-out/`);
}

if (import.meta.main) await main();
