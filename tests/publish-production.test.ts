// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

/** O comando do PO (decisão 522(1)), com o GitHub, a Cloudflare e a rede simulados. */
describe('publish-production.sh', () => {
  let base: string;
  let repo: string;
  let version: string;
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t.test', ...args], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: base },
    }).trim();
  const tool = (name: string, body: string) => {
    writeFileSync(join(base, 'bin', name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(base, 'bin', name), 0o755);
  };

  function makePackage({ release }: { release: object }) {
    const folder = mkdtempSync(join(base, 'package-'));
    for (const target of ['app', 'site']) {
      mkdirSync(join(folder, target));
      writeFileSync(join(folder, target, 'index.html'), target);
    }
    writeFileSync(join(folder, 'release.json'), `${JSON.stringify(release)}\n`);
    const script = 'import shutil,sys; shutil.make_archive(sys.argv[1], "zip", sys.argv[2])';
    execFileSync('python3', ['-c', script, join(base, 'artifact'), folder]);
    const zip = readFileSync(join(base, 'artifact.zip'));
    writeFileSync(join(base, 'digest'), createHash('sha256').update(zip).digest('hex'));
  }

  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), 'kore-publish-'));
    repo = join(base, 'repo');
    mkdirSync(join(base, 'bin'));
    mkdirSync(join(repo, 'scripts'), { recursive: true });
    cpSync(resolve('scripts/deploy'), join(repo, 'scripts/deploy'), {
      recursive: true,
      filter: (path) => !path.includes('node_modules'),
    });
    git('init', '-q', '-b', 'production');
    git('add', '.');
    git('commit', '-qm', 'versão');
    execFileSync('git', ['clone', '-q', '--bare', repo, join(base, 'origin.git')]);
    git('remote', 'add', 'origin', join(base, 'origin.git'));
    version = git('rev-parse', 'HEAD');
    makePackage({ release: { environment: 'production', version, missingCompanyData: [] } });
    writeFileSync(join(base, 'run'), '77');
    writeFileSync(join(base, 'live'), '');
    tool(
      'gh',
      `case "$2" in
        *workflows/ci.yml/runs*head_sha=${version}*branch=production*event=push*status=success*) cat ${base}/run ;;
        */runs/77/artifacts*) echo "5 sha256:$(cat ${base}/digest)" ;;
        */artifacts/5/zip) cat ${base}/artifact.zip ;;
      esac`,
    );
    tool('curl', `printf '{"environment":"production","version":"%s"}' "$(cat ${base}/live)"`);
    // O "pnpm install" deixa no lugar um Wrangler que anota como foi chamado.
    tool(
      'pnpm',
      `[[ -z "\${CLOUDFLARE_API_TOKEN:-}" ]] || exit 9
      mkdir -p "$2/node_modules/.bin"
      cat > "$2/node_modules/.bin/wrangler" <<'W'
#!/usr/bin/env bash
echo "$* token=$CLOUDFLARE_API_TOKEN conta=$CLOUDFLARE_ACCOUNT_ID" >> ${base}/sent
[[ ! -f ${base}/refuse ]] || exit 1
[[ -f ${base}/stuck ]] || printf %s ${'"${@: -2:1}"'} > ${base}/live
W
      chmod +x "$2/node_modules/.bin/wrangler"`,
    );
  });

  const publish = (args: string[], input = 'production\nconta\nsegredo\n') => {
    const result = spawnSync(join(repo, 'scripts/deploy/publish-production.sh'), args, {
      encoding: 'utf8',
      input,
      env: {
        PATH: `${join(base, 'bin')}:${process.env.PATH}`,
        HOME: base,
        CLOUDFLARE_API_TOKEN: 'herdado',
        KORE_LIVE_ATTEMPTS: '2',
        KORE_LIVE_SECONDS: '0',
      },
    });
    const sent = existsSync(join(base, 'sent')) ? readFileSync(join(base, 'sent'), 'utf8') : '';
    return { status: result.status, output: result.stdout + result.stderr, sent };
  };

  it('publica o app e depois o site, com a versão conferida no ar', () => {
    const { status, output, sent } = publish([version]);
    expect(output).toContain(`site: ${version} no ar`);
    expect(status).toBe(0);
    const [app, site] = sent.trim().split('\n');
    expect(app).toContain(
      'pages deploy app --project-name kore-app-production --branch production',
    );
    expect(site).toContain('pages deploy site --project-name kore-site-production');
    expect(app).toContain('token=segredo conta=conta');
    expect(output).not.toContain('segredo');
  });

  it('sem a confirmação, nada é enviado', () => {
    expect(publish([version], 'sim\n')).toMatchObject({ status: 1, sent: '' });
  });

  it.each([
    [
      'commit fora da production',
      () => git('commit', '-q', '--allow-empty', '-m', 'x'),
      'não está',
    ],
    ['CI que não está verde', () => writeFileSync(join(base, 'run'), ''), 'não está verde'],
    ['pacote trocado', () => writeFileSync(join(base, 'digest'), '0'.repeat(64)), 'não confere'],
    [
      'pacote de homologação',
      () => makePackage({ release: { environment: 'homolog', version, missingCompanyData: [] } }),
      'não é de produção',
    ],
    [
      'script diferente do da production',
      () => writeFileSync(join(repo, 'scripts/deploy/build.mts'), 'x'),
      'diferente',
    ],
  ])('recusa %s', (name, change, message) => {
    change();
    const sha = name.startsWith('commit') ? git('rev-parse', 'HEAD') : version;
    const { status, output, sent } = publish([sha]);
    expect(output).toContain(message);
    expect({ status, sent }).toEqual({ status: 1, sent: '' });
  });

  it('decisão 504(8): sem os dados da empresa, recusa o site e deixa o app', () => {
    makePackage({
      release: { environment: 'production', version, missingCompanyData: ['VITE_COMPANY_CNPJ'] },
    });
    expect(publish([version])).toMatchObject({ status: 1, sent: '' });
    expect(publish([version, 'app']).status).toBe(0);
  });

  it('acusa a recusa da Cloudflare e para antes do site', () => {
    writeFileSync(join(base, 'refuse'), '');
    const { status, output, sent } = publish([version]);
    expect(output).toContain('app: a Cloudflare recusou');
    expect(status).toBe(1);
    expect(sent.trim().split('\n')).toHaveLength(1);
  });

  it('acusa a versão enviada que não apareceu no endereço', () => {
    writeFileSync(join(base, 'stuck'), '');
    const { status, output } = publish([version, 'app']);
    expect(output).toContain('ainda responde');
    expect(status).toBe(1);
  });
});
