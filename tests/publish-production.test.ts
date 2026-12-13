// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

/** O comando do PO (decisões 522(1) e 525), com o GitHub, a Cloudflare e a rede simulados. */
describe('publish-production.sh', () => {
  const script = 'scripts/deploy/publish-production.sh';
  let base: string;
  let repo: string;
  let version: string;

  const write = (name: string, content: string) => writeFileSync(join(base, name), content);
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t.test', ...args], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: base },
    }).trim();
  const tool = (name: string, body: string) => {
    write(`bin/${name}`, `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(base, 'bin', name), 0o755);
  };
  /** Um commit novo na production, com o pacote dele. Devolve o sha. */
  const release = ({
    message,
    files = {},
  }: {
    message: string;
    files?: Record<string, string>;
  }) => {
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(join(repo, name, '..'), { recursive: true });
      writeFileSync(join(repo, name), content);
    }
    git('add', '.');
    git('commit', '-q', '--allow-empty', '-m', message);
    git('push', '-q', join(base, 'origin.git'), 'HEAD:refs/heads/production');
    const sha = git('rev-parse', 'HEAD');
    write(
      'tips',
      `${sha}\n${existsSync(join(base, 'tips')) ? readFileSync(join(base, 'tips')) : ''}`,
    );
    makePackage({ environment: 'production', version: sha, missingCompanyData: [] });
    return sha;
  };
  function makePackage(content: object) {
    const folder = mkdtempSync(join(base, 'package-'));
    for (const target of ['app', 'site']) {
      mkdirSync(join(folder, target));
      writeFileSync(join(folder, target, 'index.html'), target);
    }
    writeFileSync(join(folder, 'release.json'), `${JSON.stringify(content)}\n`);
    const zip = 'import shutil,sys; shutil.make_archive(sys.argv[1], "zip", sys.argv[2])';
    execFileSync('python3', ['-c', zip, join(base, 'artifact'), folder]);
    const bytes = readFileSync(join(base, 'artifact.zip'));
    write('digest', createHash('sha256').update(bytes).digest('hex'));
  }

  const run = (command: string, args: string[], input: string) => {
    const result = spawnSync(command, args, {
      encoding: 'utf8',
      input,
      env: {
        PATH: `${join(base, 'bin')}:${process.env.PATH}`,
        HOME: base,
        KORE_PUBLISH_ORIGIN: join(base, 'origin.git'),
        CLOUDFLARE_API_TOKEN: 'herdado',
        KORE_LIVE_ATTEMPTS: '2',
        KORE_LIVE_SECONDS: '0',
      },
    });
    const sent = existsSync(join(base, 'sent')) ? readFileSync(join(base, 'sent'), 'utf8') : '';
    return { status: result.status, output: result.stdout + result.stderr, sent };
  };
  const publish = (args: string[], input = 'production\nconta\nsegredo\n') =>
    run(join(base, '.local/share/kore-web/publish'), args, input);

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
    execFileSync('git', ['init', '-q', '--bare', '-b', 'production', join(base, 'origin.git')]);
    version = release({ message: 'versão' });
    write('run', '77');
    write('live', version);
    // As consultas usadas pelo comando; qualquer outra não devolve nada.
    tool(
      'gh',
      `case "$*" in
        *'/activity?ref=refs/heads/production&'*) cat ${base}/tips ;;
        *'workflows/ci.yml/runs?head_sha='*'&branch=production&event=push&status=success'*) cat ${base}/run ;;
        */runs/77/artifacts*) echo "5 sha256:$(cat ${base}/digest)" ;;
        */artifacts/5/zip*) cat ${base}/artifact.zip ;;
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
[[ -f ${base}/stuck ]] || printf %s "\${@: -2:1}" > ${base}/live
W
      chmod +x "$2/node_modules/.bin/wrangler"`,
    );
    expect(run(join(repo, script), ['--install'], '').status).toBe(0);
  });

  it('publica o app e depois o site, com a versão conferida no ar', () => {
    const next = release({ message: 'nova' });
    const { status, output, sent } = publish([next]);
    expect(output).toContain(`site: ${next} no ar`);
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
    expect(publish([version], 'sim\nconta\nsegredo\n')).toMatchObject({ status: 1, sent: '' });
  });

  it.each([
    [
      'commit do meio de um PR, mesmo com uma tag chamada production',
      () => {
        write('tips', 'outra');
        git('tag', 'production', version);
        git('push', '-q', join(base, 'origin.git'), 'refs/tags/production');
      },
      'nunca foi a ponta',
    ],
    ['CI que não está verde', () => write('run', ''), 'não está verde'],
    ['corrida sem pacote', () => write('run', '78'), 'não há pacote'],
    ['pacote trocado', () => write('digest', '0'.repeat(64)), 'não confere'],
    [
      'pacote de homologação',
      () => makePackage({ environment: 'homolog', version, missingCompanyData: [] }),
      'não é de produção',
    ],
  ])('recusa %s', (_, change, message) => {
    change();
    const { status, output, sent } = publish([version]);
    expect(output).toContain(message);
    expect({ status, sent }).toEqual({ status: 1, sent: '' });
  });

  it('uma corrida sem pacote (tag production num commit bom) não esconde a que tem', () => {
    write('run', '78\n77\n79');
    expect(publish([version]).status).toBe(0);
  });

  it('decisão 525(1): lista todos os commits e destaca o que mexe na publicação', () => {
    release({ message: 'primeira\u001b[2K' });
    const next = release({ message: 'segunda', files: { 'deploy/production.env': 'x' } });
    const { output } = publish([next, 'app'], 'não\n');
    expect(output).toMatch(/\+ .* t: segunda\n.*\+ .* t: primeira/);
    expect(output).toMatch(/ATENÇÃO: muda como se publica[^]*deploy\/production\.env/);
    expect(output).not.toContain('VOLTA DE VERSÃO');
    expect(output).not.toContain('\u001b');
  });

  it('decisão 525(1): destaca a volta de versão, com o que sai do ar', () => {
    write('live', release({ message: 'a que sai' }));
    makePackage({ environment: 'production', version, missingCompanyData: [] });
    const { status, output } = publish([version, 'app']);
    expect(output).toMatch(/VOLTA DE VERSÃO[^]*- .* t: a que sai/);
    expect(status).toBe(0);
  });

  it('decisão 525(1): avisa quando não sabe o que está no ar', () => {
    write('live', '');
    expect(publish([version, 'app'], 'não\n').output).toContain('não sei que versão está no ar');
  });

  it('decisão 525(2): mostra a diferença do comando e só troca a cópia com o sim', () => {
    const changed = `${readFileSync(resolve(script), 'utf8')}# linha nova\n`;
    const next = release({ message: 'muda o comando', files: { [script]: changed } });
    const copy = join(base, '.local/share/kore-web/tool', script);

    const kept = publish([next, 'app'], '\nnão\n');
    expect(kept.output).toContain('+# linha nova');
    expect(kept.sent).toBe('');
    expect(readFileSync(copy, 'utf8')).not.toContain('# linha nova');

    const updated = publish([next, 'app'], 'atualizar\nproduction\nconta\nsegredo\n');
    expect(updated).toMatchObject({ status: 0, sent: '' });
    expect(readFileSync(copy, 'utf8')).toBe(changed);
    expect(publish([next, 'app']).output).not.toContain('é diferente da sua cópia');
  });

  it('decisão 525(2): de dentro do repositório, só instala', () => {
    const { status, output, sent } = run(join(repo, script), [version], 'production\nc\ns\n');
    expect(output).toContain('rode a cópia instalada');
    expect({ status, sent }).toEqual({ status: 1, sent: '' });
  });

  it('decisão 504(8): sem os dados da empresa, recusa o site e deixa o app', () => {
    makePackage({ environment: 'production', version, missingCompanyData: ['VITE_COMPANY_CNPJ'] });
    expect(publish([version])).toMatchObject({ status: 1, sent: '' });
    expect(publish([version, 'app']).status).toBe(0);
  });

  it('acusa a recusa da Cloudflare e para antes do site', () => {
    write('refuse', '');
    const { status, output, sent } = publish([version]);
    expect(output).toContain('app: a Cloudflare recusou');
    expect(status).toBe(1);
    expect(sent.trim().split('\n')).toHaveLength(1);
  });

  it('acusa a versão enviada que não apareceu no endereço', () => {
    write('stuck', '');
    const { status, output } = publish([release({ message: 'nova' }), 'app']);
    expect(output).toContain('ainda responde');
    expect(status).toBe(1);
  });
});
