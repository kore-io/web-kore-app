import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../tests/a11y';
import { InstitutionalApp } from './institutional-app';

describe('Site Institucional: moldura e Início (decisões 372, 376 e 378)', () => {
  const baseEnv: Partial<ImportMetaEnv> = {
    VITE_APP_URL: 'http://localhost:5173',
    VITE_SITE_URL: 'http://localhost:5174',
    VITE_SIMULATOR_ENABLED: 'true',
    VITE_COMPANY_NAME: 'Kore Tecnologia Ltda.',
    VITE_COMPANY_CNPJ: '00.000.000/0001-00',
    VITE_COMPANY_ADDRESS: 'Av. Paulista, 1000, sala 101, São Paulo, SP, 01310-100',
  };

  it('renderiza a Topbar, o Início completo da Pena (378) e o rodapé sem Termos nem Privacidade (376(3))', async () => {
    const { container } = render(<InstitutionalApp pathname="/" env={baseEnv} />);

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

  it('com o Simule desligado, os botões viram Criar nosso site e levam ao cadastro (376(4) e 378)', () => {
    render(<InstitutionalApp pathname="/" env={{ ...baseEnv, VITE_SIMULATOR_ENABLED: 'false' }} />);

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

  it('abre e fecha o menu drawer acessível no celular e tablet sem injetar <style>', async () => {
    const user = userEvent.setup();
    render(<InstitutionalApp pathname="/" env={baseEnv} />);

    const trigger = screen.getByRole('button', { name: 'Abrir menu' });
    await user.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Menu principal' });
    expect(document.body).toHaveClass('kore-inst-scroll-lock');
    expect(document.querySelectorAll('style')).toHaveLength(0);
    expect(within(dialog).getByRole('link', { name: 'Como funciona' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Preços' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Para cerimonialistas' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'FAQ' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Entrar' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Criar nosso site' })).toBeInTheDocument();

    await expectNoA11yViolations({ container: dialog, disabledRules: ['region'] });

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body).not.toHaveClass('kore-inst-scroll-lock');
  });
});
