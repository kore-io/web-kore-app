import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../tests/a11y';
import { InstitutionalApp } from '../institutional-app';
import { DEFAULT_PUBLIC_PRICING, type PublicPricing } from '../pricing/public-pricing';

const BASE_ENV: Partial<ImportMetaEnv> = {
  VITE_APP_URL: 'http://localhost:5173',
  VITE_API_URL: 'http://localhost:3000',
};

describe('Site Institucional: /cerimonialistas (decisões 28, 339(2), 371, 373, 374(2) e 378)', () => {
  it('sem o percentual da comissão (SSR ou falha de rede), exibe versão neutra sem exemplo e sem 20% fixo', async () => {
    const { container } = render(
      <InstitutionalApp
        pathname="/cerimonialistas"
        env={BASE_ENV}
        initialPricing={DEFAULT_PUBLIC_PRICING}
      />,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Todos os seus casamentos num só painel' }),
    ).toBeInTheDocument();

    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('link', { name: 'Para cerimonialistas' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    const ctaLinks = screen.getAllByRole('link', { name: 'Quero fazer parceria' });
    expect(ctaLinks).toHaveLength(2);
    for (const link of ctaLinks) {
      expect(link).toHaveAttribute('href', 'http://localhost:5173/cerimonialista/cadastro');
    }

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Ganhe uma comissão sobre o que o casal pagar pelo site, sem os juros do cartão, e sobre cada extensão.',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Seu link de indicação dá ao casal 10% de desconto na ativação (R$ 14,90).'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Você acompanha quando cada comissão fica disponível. Peça o repasse por Pix quando o saldo chegar ao valor mínimo.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'A cada casal que publicar o site, você ganha comissão no pagamento da publicação e em cada extensão, sem os juros do cartão.',
      ),
    ).toBeInTheDocument();

    expect(
      screen.getByText('Veja quanto já foi respondido em cada casamento sem abrir um por um.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Monte tudo antes do casal entrar. Depois, o casal confere, cadastra a chave Pix e publica.',
      ),
    ).toBeInTheDocument();

    // Sem exemplo em reais nem textos proibidos (decisões 339(2), 371, 373(3) e 376(3)).
    expect(screen.queryByText(/Total para você/)).not.toBeInTheDocument();
    expect(screen.queryByText(/20%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/30 dias/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/termo de parceria/i)).not.toBeInTheDocument();

    await expectNoA11yViolations({ container });
  });

  it('lê referralCommissionPercent do GET /v1/pricing sem credenciais e exibe chamada e exemplo de 20%', async () => {
    const serverPricing: PublicPricing = {
      ...DEFAULT_PUBLIC_PRICING,
      referralCommissionPercent: 20,
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(serverPricing), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const { container } = render(
      <InstitutionalApp pathname="/cerimonialistas" env={BASE_ENV} fetchImpl={fetchMock} />,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', {
          level: 2,
          name: 'Ganhe 20% do que o casal pagar pelo site, sem os juros do cartão, e de cada extensão.',
        }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByText('Um site de 12 meses com o seu link (R$ 434,10) rende R$ 86,82 para você.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Uma extensão de 3 meses (R$ 87,00)')).toBeInTheDocument();
    expect(screen.getByText('R$ 17,40')).toBeInTheDocument();
    expect(screen.getByText('Total para você')).toBeInTheDocument();
    expect(screen.getByText('R$ 104,22')).toBeInTheDocument();
    expect(
      screen.getByText(
        'A cada casal que publicar o site, você ganha 20% do pagamento da publicação e de cada extensão, sem os juros do cartão.',
      ),
    ).toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/v1/pricing',
      expect.objectContaining({ credentials: 'omit' }),
    );

    await expectNoA11yViolations({ container });
  });

  it('recalcula o exemplo com outra taxa do servidor (15%)', async () => {
    const serverPricing: PublicPricing = {
      ...DEFAULT_PUBLIC_PRICING,
      referralCommissionPercent: 15,
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(serverPricing), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<InstitutionalApp pathname="/cerimonialistas" env={BASE_ENV} fetchImpl={fetchMock} />);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', {
          level: 2,
          name: 'Ganhe 15% do que o casal pagar pelo site, sem os juros do cartão, e de cada extensão.',
        }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByText('Um site de 12 meses com o seu link (R$ 434,10) rende R$ 65,12 para você.'),
    ).toBeInTheDocument();
    expect(screen.getByText('R$ 13,05')).toBeInTheDocument();
    expect(screen.getByText('R$ 78,17')).toBeInTheDocument();
  });

  it('mantém versão neutra sem exemplo quando a comissão é 0% ou a rede falha (373(3))', async () => {
    const zeroPricing: PublicPricing = {
      ...DEFAULT_PUBLIC_PRICING,
      referralCommissionPercent: 0,
      referralDiscountPercent: 0,
    };
    const zeroFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(zeroPricing), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const { unmount } = render(
      <InstitutionalApp pathname="/cerimonialistas" env={BASE_ENV} fetchImpl={zeroFetch} />,
    );

    await waitFor(() => {
      expect(zeroFetch).toHaveBeenCalledTimes(1);
    });
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Ganhe uma comissão sobre o que o casal pagar pelo site, sem os juros do cartão, e sobre cada extensão.',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/0%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Total para você/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Seu link de indicação dá ao casal/)).not.toBeInTheDocument();

    unmount();

    const failFetch = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'));
    render(<InstitutionalApp pathname="/cerimonialistas" env={BASE_ENV} fetchImpl={failFetch} />);

    await waitFor(() => {
      expect(failFetch).toHaveBeenCalledTimes(1);
    });
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Ganhe uma comissão sobre o que o casal pagar pelo site, sem os juros do cartão, e sobre cada extensão.',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Total para você/)).not.toBeInTheDocument();

    // Sugestão 1 do Crivo no I4: acima de 100% recusa e cai na versão sem número.
    const above100Fetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ...DEFAULT_PUBLIC_PRICING, referralCommissionPercent: 150 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const { unmount: unmountAbove100 } = render(
      <InstitutionalApp pathname="/cerimonialistas" env={BASE_ENV} fetchImpl={above100Fetch} />,
    );
    await waitFor(() => {
      expect(above100Fetch).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText(/150%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Total para você/)).not.toBeInTheDocument();
    unmountAbove100();
  });
});
