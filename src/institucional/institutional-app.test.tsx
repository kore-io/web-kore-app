import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../tests/a11y';
import { formatRulePrice } from '../shared/money';
import { InstitutionalApp } from './institutional-app';
import { calculatePublicationQuote, capStartsAtMonths, compareOptions } from './pricing/calculator';
import { DEFAULT_PUBLIC_PRICING, type PublicPricing } from './pricing/public-pricing';

describe('Site Institucional: moldura, Início, Como funciona e FAQ (decisões 372, 376, 377 e 378)', () => {
  const baseEnv: Partial<ImportMetaEnv> = {
    VITE_APP_URL: 'http://localhost:5173',
    VITE_SITE_URL: 'http://localhost:5174',
    VITE_SIMULATOR_ENABLED: 'true',
    VITE_COMPANY_NAME: 'Kore Tecnologia Ltda.',
    VITE_COMPANY_CNPJ: '00.000.000/0001-00',
    VITE_COMPANY_ADDRESS: 'Av. Paulista, 1000, sala 101, São Paulo, SP, 01310-100',
  };

  it('renderiza a Topbar, o Início completo da Pena (378) e o rodapé sem Termos nem Privacidade (376(3))', async () => {
    const { container } = render(
      <InstitutionalApp pathname="/" env={baseEnv} initialPricing={DEFAULT_PUBLIC_PRICING} />,
    );

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Seu casamento, organizado. Seus presentes, inteiros.',
      }),
    ).toBeInTheDocument();

    const skipLink = screen.getByRole('link', { name: 'Pular para o conteúdo' });
    expect(skipLink).toHaveAttribute('href', '#conteudo');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'conteudo');

    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('link', { name: 'Como funciona' })).toHaveAttribute(
      'href',
      '/como-funciona',
    );
    expect(within(banner).getByRole('link', { name: 'Preços' })).toHaveAttribute('href', '/precos');
    expect(within(banner).getByRole('link', { name: 'Para cerimonialistas' })).toHaveAttribute(
      'href',
      '/cerimonialistas',
    );
    expect(within(banner).getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '/faq');
    expect(within(banner).getByRole('link', { name: 'Entrar' })).toHaveAttribute(
      'href',
      'http://localhost:5173/entrar',
    );
    expect(within(banner).getByRole('link', { name: 'Criar nosso site' })).toHaveAttribute(
      'href',
      'http://localhost:5174/simule',
    );

    // Com o Simule ligado, os dois botões de prévia levam ao simulador (378(1)).
    const simulateLinks = screen.getAllByRole('link', { name: 'Simular nosso site' });
    expect(simulateLinks).toHaveLength(2);
    for (const link of simulateLinks) {
      expect(link).toHaveAttribute('href', 'http://localhost:5174/simule');
    }

    // Pedaços visuais sem casal fictício, 3 diferenciais, comparador, Como funciona e FAQ.
    expect(screen.getByText('Convite pelo WhatsApp')).toBeInTheDocument();
    expect(screen.getByText('96 de 142 confirmados')).toBeInTheDocument();
    expect(screen.getAllByText('0% de taxa sobre os presentes')).toHaveLength(2);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Confirmação por pessoa' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Convite pelo WhatsApp de vocês' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Com esses números, vocês economizam R$ 351 no Kore.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Calcular o valor de vocês' })).toHaveAttribute(
      'href',
      '/precos',
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Montar de graça' })).toBeInTheDocument();
    expect(screen.getByText('Quanto custa?')).toBeInTheDocument();
    expect(screen.getByText('O dinheiro dos presentes passa pelo Kore?')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Montem uma prévia com os nomes, a data e as cores de vocês. Não precisa criar conta.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Vocês publicam quando tudo estiver pronto' }),
    ).toBeInTheDocument();

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByText('Parceria')).toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'Para cerimonialistas' })).toHaveAttribute(
      'href',
      '/cerimonialistas',
    );
    expect(within(footer).getByRole('link', { name: 'contato@kore.com.br' })).toHaveAttribute(
      'href',
      'mailto:contato@kore.com.br',
    );
    expect(within(footer).getByText('© 2026 Kore. Feito no Brasil.')).toBeInTheDocument();
    expect(
      within(footer).getByText(
        'Kore Tecnologia Ltda. · CNPJ 00.000.000/0001-00 · Av. Paulista, 1000, sala 101, São Paulo, SP, 01310-100',
      ),
    ).toBeInTheDocument();
    expect(within(footer).queryByRole('link', { name: /Termos/i })).not.toBeInTheDocument();
    expect(within(footer).queryByRole('link', { name: /Privacidade/i })).not.toBeInTheDocument();

    await expectNoA11yViolations({ container });
  });

  it('os números do exemplo do Início saem do preço padrão (504(3)), com o título da 384(3)', () => {
    const { container } = render(
      <InstitutionalApp pathname="/" env={baseEnv} initialPricing={DEFAULT_PUBLIC_PRICING} />,
    );
    const pricing = DEFAULT_PUBLIC_PRICING;
    const quote = calculatePublicationQuote({ months: 12, hasReferral: false, pricing });
    const giftsCents = 2_000_000;
    const feeRateBasisPoints = 400;
    const { otherCoupleCents, verdict } = compareOptions({
      koreCents: quote.cardTotalCents,
      giftsCents,
      feeRateBasisPoints,
      feePayer: 'couple',
      paidPlanCents: 0,
    });
    if (otherCoupleCents === null || verdict?.kind !== 'kore_cheaper') {
      throw new Error('O exemplo do Início deixou de ser mais barato no Kore.');
    }
    const money = (cents: number) => formatRulePrice({ cents });

    // O título promete "com o preço máximo": só vale se 12 meses passarem do teto.
    expect(quote.capped).toBe(true);
    const section = container.querySelector<HTMLElement>('.kore-inst-compare-grid')?.parentElement;
    if (!section) throw new Error('Início sem o exemplo do comparador.');
    const texts = [...section.querySelectorAll('p, h3, .kore-inst-compare-card__meta span')].map(
      (element) => element.textContent,
    );
    expect(
      within(section).getByRole('heading', {
        level: 3,
        name: 'No Kore (12 meses, com o preço máximo)',
      }),
    ).toBeInTheDocument();
    expect(texts).toEqual(
      expect.arrayContaining([
        `Vocês pagam a ativação e ${money(pricing.monthlyCents)} por mês no ar, uma vez só, quando publicam.`,
        money(quote.cardTotalCents),
        `Preço máximo de ${money(pricing.capCents)}, a partir de ${capStartsAtMonths({ pricing })} meses. No Pix, ${pricing.pixDiscountPercent}% de desconto.`,
        `Em outro site com ${feeRateBasisPoints / 100}% de taxa (exemplo)`,
        money(otherCoupleCents),
        money(giftsCents),
        `Com esses números, vocês economizam ${money(verdict.savingsCents)} no Kore.`,
      ]),
    );
  });

  it('com o Simule desligado, os botões viram Criar nosso site e levam ao cadastro (376(4) e 378)', () => {
    render(
      <InstitutionalApp
        pathname="/"
        env={{ ...baseEnv, VITE_SIMULATOR_ENABLED: 'false' }}
        initialPricing={DEFAULT_PUBLIC_PRICING}
      />,
    );

    expect(screen.queryByRole('link', { name: 'Simular nosso site' })).not.toBeInTheDocument();
    const createLinks = screen.getAllByRole('link', { name: 'Criar nosso site' });
    expect(createLinks.length).toBeGreaterThanOrEqual(3);
    for (const link of createLinks) {
      expect(link).toHaveAttribute('href', 'http://localhost:5173/cadastro');
    }
    expect(
      screen.getByText(
        'Criem a conta, escolham as cores e as fontes e vejam a prévia do site. Montar é grátis.',
      ),
    ).toBeInTheDocument();
  });

  it('abre e fecha o menu drawer sem injetar <style>, aplica inert no fundo e fecha ao passar de 1024 px', async () => {
    const listeners: Array<(event: MediaQueryListEvent) => void> = [];
    const originalMatchMedia = window.matchMedia;
    const matchMediaMock = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.push(listener);
      },
      removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
        const index = listeners.indexOf(listener);
        if (index >= 0) listeners.splice(index, 1);
      },
    }));
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: matchMediaMock,
    });

    try {
      const user = userEvent.setup();
      const { container } = render(
        <InstitutionalApp pathname="/" env={baseEnv} initialPricing={DEFAULT_PUBLIC_PRICING} />,
      );
      const shell = container.querySelector('.kore-inst__shell');
      expect(shell).not.toBeNull();
      expect(shell).not.toHaveAttribute('inert');

      const trigger = screen.getByRole('button', { name: 'Abrir menu' });
      await user.click(trigger);

      const dialog = screen.getByRole('dialog', { name: 'Menu principal' });
      expect(document.body).toHaveClass('kore-inst-scroll-lock');
      expect(document.querySelectorAll('style')).toHaveLength(0);
      expect(shell).toHaveAttribute('inert');
      expect(within(dialog).getByRole('link', { name: 'Como funciona' })).toBeInTheDocument();
      expect(within(dialog).getByRole('link', { name: 'Preços' })).toBeInTheDocument();
      expect(
        within(dialog).getByRole('link', { name: 'Para cerimonialistas' }),
      ).toBeInTheDocument();
      expect(within(dialog).getByRole('link', { name: 'FAQ' })).toBeInTheDocument();
      expect(within(dialog).getByRole('link', { name: 'Entrar' })).toBeInTheDocument();
      expect(within(dialog).getByRole('link', { name: 'Criar nosso site' })).toBeInTheDocument();

      await expectNoA11yViolations({ container: dialog, disabledRules: ['region'] });

      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(document.body).not.toHaveClass('kore-inst-scroll-lock');
      expect(shell).not.toHaveAttribute('inert');

      // Alargar para >= 1024 px com o drawer aberto fecha o drawer e destrava a rolagem.
      await user.click(trigger);
      expect(screen.getByRole('dialog', { name: 'Menu principal' })).toBeInTheDocument();
      expect(matchMediaMock).toHaveBeenCalledWith('(min-width: 1024px)');
      act(() => {
        for (const listener of [...listeners]) {
          listener({ matches: true, media: '(min-width: 1024px)' } as MediaQueryListEvent);
        }
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(document.body).not.toHaveClass('kore-inst-scroll-lock');
      expect(shell).not.toHaveAttribute('inert');
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        configurable: true,
        value: originalMatchMedia,
      });
    }
  });

  it('renderiza /como-funciona com os 5 passos, o cartão de 12 meses (338(15), 339) e acessibilidade limpa', async () => {
    const { container } = render(
      <InstitutionalApp
        pathname="/como-funciona"
        env={baseEnv}
        initialPricing={DEFAULT_PUBLIC_PRICING}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Como funciona' })).toBeInTheDocument();
    expect(
      screen.getByText('Cinco passos, da montagem do site aos presentes por Pix.'),
    ).toBeInTheDocument();

    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('link', { name: 'Como funciona' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    const stepHeadings = [
      'Montar de graça',
      'Publicar o site',
      'Enviar pelo WhatsApp',
      'Acompanhar no dashboard',
      'Receber presentes por Pix direto',
    ];
    for (const heading of stepHeadings) {
      expect(screen.getByRole('heading', { level: 2, name: heading })).toBeInTheDocument();
    }

    expect(
      screen.getByText(
        'Escolham até quando o site fica no ar e paguem uma vez só: R$ 149 + R$ 29 por mês, no máximo R$ 449. Vocês podem desistir em até 7 dias depois de pagar.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('12 meses no ar')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Publiquem quando tudo estiver pronto' }),
    ).toBeInTheDocument();
    expect(screen.getByText('R$ 149 de ativação + 12 meses × R$ 29 = R$ 497.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Com o preço máximo, vocês pagam R$ 449, uma vez só, ao publicar. No Pix, R$ 435,53.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Calcular o valor de vocês' })).toHaveAttribute(
      'href',
      '/precos',
    );

    await expectNoA11yViolations({ container });
  });

  it('renderiza /faq com as 7 perguntas aprovadas, privacidade@kore.com.br clicável e acordeão acessível', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <InstitutionalApp pathname="/faq" env={baseEnv} initialPricing={DEFAULT_PUBLIC_PRICING} />,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Perguntas frequentes' }),
    ).toBeInTheDocument();

    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('link', { name: 'FAQ' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    const questions = [
      'Quanto custa?',
      'O dinheiro dos presentes passa pelo Kore?',
      'Como a chave Pix é protegida?',
      'O que acontece depois do casamento?',
      'Dá para parcelar?',
      'E se a gente desistir?',
      'O que o Kore faz com os dados dos convidados?',
    ];
    for (const question of questions) {
      expect(screen.getByText(question)).toBeInTheDocument();
    }

    await expectNoA11yViolations({ container });

    // Abre uma pergunta (incluindo a de privacidade) e confere o link de e-mail e a acessibilidade.
    await user.click(screen.getByText('O que o Kore faz com os dados dos convidados?'));
    const privacyLink = screen.getByRole('link', { name: 'privacidade@kore.com.br' });
    expect(privacyLink).toHaveAttribute('href', 'mailto:privacidade@kore.com.br');

    // Todas as finalidades de hoje (504(1)); o espaço final separa a resposta do link.
    const guestDataAnswer = privacyLink.parentElement;
    expect(guestDataAnswer).toHaveTextContent(
      'Os dados servem para os convites e lembretes, a confirmação de presença e as informações para o buffet. Servem também para a sugestão de música, os presentes informados e as mensagens ao casal, a mesa e a chegada no dia do evento.',
    );
    expect(guestDataAnswer).toHaveTextContent(
      'Dúvidas sobre privacidade: privacidade@kore.com.br.',
    );
    // Caminho do reembolso e prazo da chave Pix (504(1)(2)).
    expect(
      screen.getByText(/pelo app, em Cobrança e publicação › Desistir e pedir reembolso\./),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/a nova chave leva pelo menos 48 horas para valer\./),
    ).toBeInTheDocument();

    await user.click(screen.getByText('O que acontece depois do casamento?'));
    expect(
      screen.getByText(
        'O site fica no ar até a data que vocês escolheram, no máximo 12 meses depois do casamento. Depois dessa data, ele fica mais 7 dias no ar, com avisos, e então sai do ar. Dá para adiar a data por R$ 29 por mês a mais, sem passar desses 12 meses. Com o site já fora do ar, vocês têm até 6 meses para fazer isso, dentro do mesmo limite. Depois, o site e a lista são apagados.',
      ),
    ).toBeInTheDocument();

    await expectNoA11yViolations({ container });
  });

  it('atualiza valores de /como-funciona e /faq a partir do GET /v1/pricing sem credenciais (RN07; 377)', async () => {
    const customPricing: PublicPricing = {
      ...DEFAULT_PUBLIC_PRICING,
      activationCents: 12000,
      monthlyCents: 2500,
      capCents: 60000,
      pixDiscountPercent: 5,
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(customPricing), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <InstitutionalApp
        pathname="/como-funciona"
        env={{ ...baseEnv, VITE_API_URL: 'http://localhost:3000' }}
        fetchImpl={fetchMock}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByText('R$ 120 de ativação + 12 meses × R$ 25 = R$ 420.'),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText('Vocês pagam R$ 420, uma vez só, ao publicar. No Pix, R$ 399,00.'),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/v1/pricing',
      expect.objectContaining({ credentials: 'omit' }),
    );
  });

  it('redireciona no cliente em /i/{código} como fallback sem disparar GET /v1/pricing', () => {
    const onRedirect = vi.fn();
    const fetchMock = vi.fn<typeof fetch>();
    render(
      <InstitutionalApp
        pathname="/i/Juliana-Prado"
        search="?utm_source=whatsapp&evil=1"
        env={{ ...baseEnv, VITE_API_URL: 'http://localhost:3000' }}
        fetchImpl={fetchMock}
        onRedirect={onRedirect}
      />,
    );

    // Sugestão 2 do Crivo no I5: o fallback de /i/{código} não pede o GET /v1/pricing.
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onRedirect).toHaveBeenCalledWith(
      'http://localhost:5173/cadastro?indicacao=juliana-prado&utm_source=whatsapp',
    );
    const fallbackLink = screen.getAllByRole('link', { name: 'Criar nosso site' });
    expect(
      fallbackLink.some(
        (link) =>
          link.getAttribute('href') ===
          'http://localhost:5173/cadastro?indicacao=juliana-prado&utm_source=whatsapp',
      ),
    ).toBe(true);
  });

  it('renderiza a página 404 da Pena (393) para endereço desconhecido sem chamar /v1/pricing e acessível', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const { container } = render(
      <InstitutionalApp
        pathname="/nao-existe"
        env={{ ...baseEnv, VITE_API_URL: 'http://localhost:3000' }}
        fetchImpl={fetchMock}
      />,
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Não encontramos esta página' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'O endereço pode estar incompleto ou com um erro de digitação. Se procuram o site de um casal, peçam o link ao casal.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para o Início' })).toHaveAttribute('href', '/');

    // Nenhum item do cabeçalho fica marcado como página atual no 404.
    const banner = screen.getByRole('banner');
    for (const link of within(banner).getAllByRole('link')) {
      expect(link).not.toHaveAttribute('aria-current', 'page');
    }

    await expectNoA11yViolations({ container });
  });
});
