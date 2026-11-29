import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../../tests/a11y';
import { InstitutionalApp } from '../institutional-app';
import { DEFAULT_PUBLIC_PRICING } from '../pricing/public-pricing';

const BASE_ENV: Partial<ImportMetaEnv> = {
  VITE_APP_URL: 'http://localhost:5173',
  VITE_SITE_URL: 'http://localhost:5174',
  VITE_SIMULATOR_ENABLED: 'true',
};

const FIXED_TODAY = '2026-09-26';

describe('Site Institucional: /precos e /comparar (RN01 a RN03, RN07, RN08; decisões 127, 376 e 378)', () => {
  it('renderiza o Plano único completo, arrependimento de 7 dias e estado inicial do comparador em /precos', async () => {
    const { container } = render(
      <InstitutionalApp
        pathname="/precos"
        env={BASE_ENV}
        initialPricing={DEFAULT_PUBLIC_PRICING}
        today={FIXED_TODAY}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Preços' })).toBeInTheDocument();
    expect(
      screen.getAllByText('Montar é grátis; vocês só pagam quando publicarem.').length,
    ).toBeGreaterThanOrEqual(1);

    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('link', { name: 'Preços' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // Cartão do Plano único (RN08, Pena 378 e decisão 127)
    expect(
      screen.getByText('Quanto fica: 6 meses R$ 323 · 9 meses R$ 410 · 12 meses R$ 449'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Preço máximo de R$ 449, a partir de 11 meses. No Pix, 3% de desconto.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Pix à vista, com 3% de desconto, ou cartão em até 12x. Até 6x, sem juros. De 7x a 12x, vocês veem os juros antes de pagar.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Dia do evento')).toBeInTheDocument();
    expect(screen.queryByText(/Mural|galeria/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'Vocês podem desistir em até 7 dias depois de pagar e recebem tudo de volta, inclusive os juros do cartão.',
      ),
    ).toBeInTheDocument();

    // Estado inicial da calculadora e do comparador
    expect(
      screen.getByText(
        'R$ 149 de ativação + 12 meses × R$ 29 = R$ 497. Com o preço máximo, vocês pagam R$ 449, uma vez só, ao publicar. No Pix, R$ 435,53.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Valores de referência. O valor final aparece antes de pagar.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Com link de indicação, a ativação sai por R$ 134,10.'),
    ).toBeInTheDocument();

    // Campo da taxa começa vazio e sem placeholder numérico (decisão 03/10/2026)
    const feeInput = screen.getByLabelText('Taxa do outro site (%)');
    expect(feeInput).toHaveValue('');
    expect(feeInput).not.toHaveAttribute('placeholder');
    expect(screen.getByText('Confiram no site que vocês estão avaliando')).toBeInTheDocument();

    expect(
      screen.getByText('Preencham quanto esperam receber em presentes e a taxa do outro site.'),
    ).toBeInTheDocument();

    await expectNoA11yViolations({ container });
  });

  it('calcula 7 meses abaixo do teto, 12 meses com teto, link de indicação e erros de data', async () => {
    const user = userEvent.setup();
    render(
      <InstitutionalApp
        pathname="/precos"
        env={BASE_ENV}
        initialPricing={DEFAULT_PUBLIC_PRICING}
        today={FIXED_TODAY}
      />,
    );

    const referralCheckbox = screen.getByRole('checkbox', {
      name: 'Vocês têm link de indicação de quem faz o cerimonial?',
    });
    const eventInput = screen.getByLabelText(/Data do casamento/);
    const endInput = screen.getByLabelText('Até quando o site fica no ar');

    // 12 meses com teto e link de indicação (Pena row 53)
    await user.click(referralCheckbox);
    expect(
      screen.getByText(
        'R$ 149 de ativação + 12 meses × R$ 29 = R$ 497. Com o preço máximo e o link de indicação, vocês pagam R$ 434,10, uma vez só, ao publicar. No Pix, R$ 421,08.',
      ),
    ).toBeInTheDocument();

    // 7 meses abaixo do teto (hoje 2026-09-26 → 2027-03-31 = 7 meses), com e sem link
    fireEvent.change(eventInput, { target: { value: '2026-11-14' } });
    fireEvent.change(endInput, { target: { value: '2027-03-31' } });
    expect(
      screen.getByText(
        'R$ 149 de ativação + 7 meses × R$ 29 = R$ 352. Com o link de indicação, vocês pagam R$ 337,10, uma vez só, ao publicar. No Pix, R$ 326,99.',
      ),
    ).toBeInTheDocument();

    await user.click(referralCheckbox);
    expect(
      screen.getByText(
        'R$ 149 de ativação + 7 meses × R$ 29 = R$ 352, pagos uma vez só, ao publicar. No Pix, R$ 341,44.',
      ),
    ).toBeInTheDocument();

    // Data de saída igual ao casamento → erro da Pena (row 54), "—" no Kore e veredito some
    fireEvent.change(endInput, { target: { value: '2026-11-14' } });
    expect(
      screen.getByText('Escolham uma data de 15 de nov. de 2026 até 14 de nov. de 2027.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Preencham quanto esperam receber em presentes e a taxa do outro site.'),
    ).not.toBeInTheDocument();

    // Data do casamento há mais de 12 meses → erro da Pena (nota 6, decisão 378)
    fireEvent.change(eventInput, { target: { value: '2025-09-26' } });
    expect(
      screen.getByText('Esta data tem mais de 12 meses. Confiram a data do casamento.'),
    ).toBeInTheDocument();

    // Sem data do casamento e data de saída igual a hoje (decisão 376(5c)) → "—" sem erro, sem veredito
    fireEvent.change(eventInput, { target: { value: '' } });
    fireEvent.change(endInput, { target: { value: FIXED_TODAY } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.queryByText('Preencham quanto esperam receber em presentes e a taxa do outro site.'),
    ).not.toBeInTheDocument();
  });

  it('mostra todos os vereditos do comparador honesto e renderiza /comparar com acessibilidade limpa', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <InstitutionalApp
        pathname="/comparar"
        env={BASE_ENV}
        initialPricing={DEFAULT_PUBLIC_PRICING}
        today={FIXED_TODAY}
      />,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Quanto custa cada opção?' }),
    ).toBeInTheDocument();

    const giftsInput = screen.getByLabelText('Quanto esperam receber em presentes em dinheiro');
    const feeInput = screen.getByLabelText('Taxa do outro site (%)');
    const paidPlanInput = screen.getByLabelText(/Plano pago no outro site/);
    const guestsRadio = screen.getByRole('radio', { name: 'Os convidados' });
    const coupleRadio = screen.getByRole('radio', { name: 'O casal' });

    // Kore mais barato (R$ 20.000 a 4% = R$ 800 vs R$ 449 → economia R$ 351)
    await user.type(giftsInput, '20000');
    await user.type(feeInput, '4');
    expect(
      screen.getByText('Com esses números, vocês economizam R$ 351 no Kore.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('O Kore passa a valer a pena a partir de R$ 11.225 em presentes.'),
    ).toBeInTheDocument();
    expect(screen.getByText('O Pix tem 3% de desconto.')).toBeInTheDocument();

    // Outra opção mais barata (R$ 5.000 a 4% = R$ 200 vs R$ 449 → R$ 249 mais barata)
    await user.clear(giftsInput);
    await user.type(giftsInput, '5000');
    expect(
      screen.getByText('Com esses números, a outra opção sai R$ 249 mais barata para vocês.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Se preferirem o Kore mesmo assim: a confirmação é por pessoa, o convite sai pelo WhatsApp de vocês e o Pix vai direto para vocês, sem taxa do Kore.',
      ),
    ).toBeInTheDocument();

    // Empate (R$ 11.225 a 4% = R$ 449)
    await user.clear(giftsInput);
    await user.type(giftsInput, '11225');
    expect(screen.getByText('Os dois custam praticamente o mesmo para vocês.')).toBeInTheDocument();

    // Taxa paga pelos convidados (R$ 20.000 a 4%)
    await user.clear(giftsInput);
    await user.type(giftsInput, '20000');
    await user.click(guestsRadio);
    expect(
      screen.getByText(
        'Com esses números, a outra opção sai R$ 449 mais barata para vocês. Seus convidados pagariam R$ 800 a mais para dar os mesmos presentes, ou dariam presentes menores.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Se preferirem o Kore mesmo assim: a confirmação é por pessoa, o convite sai pelo WhatsApp de vocês e o Pix vai direto para vocês, sem taxa do Kore.',
      ),
    ).toBeInTheDocument();

    // Taxa 0% sem plano pago → outra opção sempre mais barata
    await user.click(coupleRadio);
    await user.clear(feeInput);
    await user.type(feeInput, '0');
    expect(
      screen.getByText(
        'Com taxa de 0% e sem plano pago, a outra opção sai sempre mais barata para vocês, seja qual for o valor dos presentes.',
      ),
    ).toBeInTheDocument();

    // Plano pago maior que o Kore → Kore sempre mais barato
    await user.type(paidPlanInput, '500');
    expect(
      screen.getByText(
        'Com esse plano, o Kore sai sempre mais barato para vocês, seja qual for o valor dos presentes.',
      ),
    ).toBeInTheDocument();

    // Plano pago igual ao Kore com taxa 0% → empate sem frase com "sempre" (decisão 390)
    await user.clear(paidPlanInput);
    await user.type(paidPlanInput, '449');
    expect(screen.getByText('Os dois custam praticamente o mesmo para vocês.')).toBeInTheDocument();
    expect(
      screen.queryByText(
        'Com esse plano, o Kore sai sempre mais barato para vocês, seja qual for o valor dos presentes.',
      ),
    ).not.toBeInTheDocument();

    // Conta aberta com plano pago (casal paga e convidados pagam — Pena I3 #5 e #6b)
    await user.clear(feeInput);
    await user.type(feeInput, '4');
    await user.clear(paidPlanInput);
    await user.type(paidPlanInput, '100');
    expect(
      screen.getByText('R$ 800 de taxa (4% sobre R$ 20.000) + R$ 100 do plano pago = R$ 900.'),
    ).toBeInTheDocument();

    await user.click(guestsRadio);
    expect(
      screen.getByText(
        'Para vocês: R$ 100 do plano pago. Taxa paga pelos convidados (4% sobre R$ 20.000): R$ 800.',
      ),
    ).toBeInTheDocument();

    // Textos atualizados de "Como calculamos" (Pena I3 #9 e #10)
    expect(
      screen.getByText(
        'No Kore: R$ 149 de ativação + R$ 29 por mês no ar, no máximo R$ 449. O mês incompleto conta como mês inteiro. Com o link de indicação, a ativação sai por R$ 134,10, e o desconto vale também no preço máximo. O Pix tem 3% de desconto.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Em outro site: taxa informada × presentes em dinheiro + plano pago (se houver). Quando os convidados pagam a taxa, ela não entra no custo de vocês.',
      ),
    ).toBeInTheDocument();

    // Entradas inválidas mostram erro no campo em vez de esvaziar (decisão 390; Pena I3 nota 2)
    await user.clear(giftsInput);
    await user.type(giftsInput, 'abc');
    expect(screen.getByText('Informem um valor em reais, como 20.000.')).toBeInTheDocument();
    expect(
      screen.queryByText('Preencham quanto esperam receber em presentes e a taxa do outro site.'),
    ).not.toBeInTheDocument();

    await user.clear(feeInput);
    await user.type(feeInput, '101');
    expect(screen.getByText('Informem uma taxa de 0 a 100, como 4 ou 3,89.')).toBeInTheDocument();

    await user.clear(paidPlanInput);
    await user.type(paidPlanInput, '-50');
    expect(screen.getByText('Informem um valor em reais, como 100.')).toBeInTheDocument();

    await expectNoA11yViolations({ container });
  });
});
