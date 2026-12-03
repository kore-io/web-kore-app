// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../../features/site/appearance';

/*
 * O contraste dos controles do Confirmar presença nas três Aparências. O jsdom não calcula
 * estilo, então o teste resolve as cores do rsvp.css (os seletores simples que ele usa) com
 * os tokens do DS.
 */
const require = createRequire(import.meta.url);
const read = (path: string) => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const css = read(new URL('./rsvp.css', import.meta.url).pathname);
const tokens = read(require.resolve('@kore-io/design/tokens.css'));

const BACKGROUNDS = ['claro', 'creme', 'escuro'] as const;
type Background = (typeof BACKGROUNDS)[number];

function block(selector: string): Record<string, string> {
  const start = tokens.indexOf(`${selector} {`);
  const body = tokens.slice(tokens.indexOf('{', start) + 1, tokens.indexOf('}', start));
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2]?.trim()]),
  );
}

function palette(background: Background): Record<string, string> {
  const site = block(`[data-site-background='${background}']`);
  const danger = /--kore-danger-text:\s*([^;]+);/.exec(tokens)?.[1] ?? '';
  return {
    white: '#FFFFFF',
    'danger-text': danger,
    'site-background': site['--site-background'] ?? '',
    'site-surface': site['--site-surface'] ?? '',
    'site-foreground': site['--site-foreground'] ?? '',
    'site-muted-foreground': site['--site-muted-foreground'] ?? '',
    // A primária e o texto dela vêm da Aparência, conferidos lá (RN04).
    'site-primary': 'primary',
    'site-primary-foreground': 'primary-foreground',
  };
}

const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((match) =>
  (match[1] ?? '')
    .split(',')
    .map((selector) => selector.trim())
    .map((selector) => ({
      selector,
      utilities: [...(match[2] ?? '').matchAll(/@apply ([^;]+);/g)].flatMap((apply) =>
        (apply[1] ?? '').split(/\s+/),
      ),
    })),
);

const SIMPLE =
  /^(?:\[data-site-background='(\w+)'\] )?\.([\w-]+)((?:\[data-checked='true'\]|:not\(\[data-checked='true'\]\))?)$/;

/** O fundo, o texto e o placeholder de um controle, pela especificidade e pela ordem. */
function colors({
  name,
  background,
  checked = false,
}: {
  name: string;
  background: Background;
  checked?: boolean;
}) {
  const found = rules
    .map((rule, order) => ({ ...rule, order, match: SIMPLE.exec(rule.selector) }))
    .filter(({ match }) => {
      if (!match || match[2] !== name) return false;
      if (match[1] && match[1] !== background) return false;
      if (match[3] === "[data-checked='true']") return checked;
      return match[3] ? !checked : true;
    })
    .map((rule) => ({ ...rule, weight: (rule.match?.[1] ? 1 : 0) + (rule.match?.[3] ? 1 : 0) }))
    .sort((a, b) => a.weight - b.weight || a.order - b.order);
  const values = palette(background);
  const result: { bg?: string; text?: string; placeholder?: string } = {};
  for (const utility of found.flatMap((rule) => rule.utilities)) {
    const [, placeholder, kind, color] = /^(placeholder:)?(bg|text)-([\w-]+)$/.exec(utility) ?? [];
    const value = color && values[color];
    if (!value) continue;
    const key = placeholder ? 'placeholder' : kind === 'bg' ? 'bg' : 'text';
    result[key] = value;
  }
  return result;
}

const ratio = (a: string | undefined, b: string | undefined) => contrastRatio(a ?? '', b ?? '');

describe.each(BACKGROUNDS)('Confirmar presença › contraste na Aparência %s', (background) => {
  const page = palette(background);

  it.each(['kore-site-rsvp__option', 'kore-site-rsvp__input', 'kore-site-rsvp__notice'])(
    '%s: o texto sobre o próprio fundo passa de 4,5:1',
    (name) => {
      const { bg, text } = colors({ name, background });
      expect(ratio(text, bg)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('o placeholder do campo passa de 4,5:1', () => {
    const { bg, placeholder } = colors({ name: 'kore-site-rsvp__input', background });
    expect(ratio(placeholder, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('o erro passa de 4,5:1 no cartão e no fundo da página', () => {
    const { text } = colors({ name: 'kore-site-rsvp__error', background });
    expect(ratio(text, page['site-surface'])).toBeGreaterThanOrEqual(4.5);
    expect(ratio(text, page['site-background'])).toBeGreaterThanOrEqual(4.5);
  });

  it('a opção marcada fica na cor primária', () => {
    expect(colors({ name: 'kore-site-rsvp__option', background, checked: true })).toMatchObject({
      bg: 'primary',
      text: 'primary-foreground',
    });
  });
});

describe('Confirmar presença › o claro e o creme', () => {
  it.each(['claro', 'creme'] as const)(
    '%s: opção, campo e aviso seguem brancos, e o erro, vermelho',
    (background) => {
      for (const name of ['option', 'input', 'notice']) {
        expect(colors({ name: `kore-site-rsvp__${name}`, background }).bg).toBe('#FFFFFF');
      }
      expect(colors({ name: 'kore-site-rsvp__error', background }).text).toBe(
        palette(background)['danger-text'],
      );
    },
  );
});
