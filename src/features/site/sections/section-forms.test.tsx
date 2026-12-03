import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { profileUnderTest } from '../../../../tests/profile';
import { apiError, renderAreaScreen, renderRoute } from '../../../../tests/render-route';
import { mockSite, siteWith, withSection } from './section-test-fixtures';

vi.mock('../site-fonts', () => ({ loadEditorFonts: vi.fn(async () => undefined) }));
vi.mock('../../site-images/compress-image', async (original) => ({
  ...(await original<typeof import('../../site-images/compress-image')>()),
  compressImage: vi.fn(async () => new Blob(['x'], { type: 'image/jpeg' })),
}));
vi.mock('../../site-images/put-file', () => ({ putFile: vi.fn(async () => undefined) }));

const save = () => screen.getByRole('button', { name: 'Salvar' });

describe('Site › Seções de conteúdo (S3)', () => {
  it('Hospedagem: o Switch, o título e o texto com o contador do Penpot; liga, escreve e salva (RN08, RN11, RN13)', async () => {
    const user = userEvent.setup();
    const calls = mockSite();
    renderRoute({ url: '/app/site/hospedagem-e-transporte' });
    const show = await screen.findByRole('switch', { name: 'Mostrar a seção no site' });
    expect(show).not.toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Título da seção' })).toHaveValue(
      'Hospedagem e transporte',
    );
    const text = screen.getByRole('textbox', { name: 'Texto' });
    expect(text).toHaveAttribute(
      'placeholder',
      'Ex.: hotéis perto da festa, como chegar, se haverá van',
    );
    expect(text).toHaveAttribute('maxlength', '5000');
    expect(text).toHaveAccessibleDescription('0/5.000');
    // Desligada não mostra o aviso de vazia; ligada e sem texto, mostra (RN03).
    expect(screen.queryByText(/ainda não tem conteúdo/)).not.toBeInTheDocument();
    await user.click(show);
    expect(
      screen.getByText(
        'Esta seção está ligada, mas ainda não tem conteúdo, então não aparece no site. Ela aparece quando for preenchida.',
      ),
    ).toBeInTheDocument();
    await user.type(text, 'Hotel Vitória, a 2 km.');
    expect(screen.queryByText(/ainda não tem conteúdo/)).not.toBeInTheDocument();
    expect(text).toHaveAccessibleDescription('22/5.000');
    await user.click(save());
    expect(await screen.findByText('Alterações salvas.')).toBeInTheDocument();
    expect(calls).toEqual([
      {
        method: 'PUT',
        path: '/v1/weddings/w1/site/sections/lodging',
        body: {
          enabled: true,
          title: 'Hospedagem e transporte',
          content: { text: 'Hotel Vitória, a 2 km.' },
        },
      },
    ]);
  });

  it('título vazio: "Deem um título à seção." e nada é gravado (RN12)', async () => {
    const user = userEvent.setup();
    const calls = mockSite();
    renderRoute({ url: '/app/site/hospedagem-e-transporte' });
    const title = await screen.findByRole('textbox', { name: 'Título da seção' });
    await user.clear(title);
    await user.click(save());
    expect(title).toHaveAccessibleDescription('Deem um título à seção.');
    expect(title).toBeInvalid();
    expect(calls).toHaveLength(0);
  });

  it('desligar só esconde: o texto fica (RN11)', async () => {
    const user = userEvent.setup();
    const calls = mockSite({
      site: siteWith({
        sections: withSection({
          type: 'lodging',
          title: 'Hospedagem e transporte',
          content: { text: 'Hotel Vitória.' },
          enabled: true,
          empty: false,
        }),
      }),
    });
    renderRoute({ url: '/app/site/hospedagem-e-transporte' });
    await user.click(await screen.findByRole('switch', { name: 'Mostrar a seção no site' }));
    await user.click(save());
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({
      enabled: false,
      title: 'Hospedagem e transporte',
      content: { text: 'Hotel Vitória.' },
    });
  });

  it('Contagem: só o Switch com o apoio; com data, liga e desliga (RN06)', async () => {
    const user = userEvent.setup();
    const calls = mockSite();
    renderRoute({ url: '/app/site/contagem-regressiva' });
    const show = await screen.findByRole('switch', { name: 'Mostrar a contagem no site' });
    expect(show).toBeChecked();
    expect(show).toHaveAccessibleDescription(
      'O site mostra quantos dias faltam, como “Faltam 3 dias”. No dia, mostra “É hoje”. Depois do casamento, a contagem some.',
    );
    expect(screen.queryByRole('textbox', { name: 'Título da seção' })).not.toBeInTheDocument();
    await user.click(show);
    await user.click(save());
    await waitFor(() =>
      expect(calls[0]?.body).toEqual({ enabled: false, title: null, content: {} }),
    );
  });

  it('Contagem sem data: o Switch desabilitado, o motivo e o link Ir para Dados básicos (RN06)', async () => {
    const user = userEvent.setup();
    mockSite({ site: siteWith({ eventDate: null }) });
    renderRoute({ url: '/app/site/contagem-regressiva' });
    expect(
      await screen.findByRole('switch', { name: 'Mostrar a contagem no site' }),
    ).toBeDisabled();
    expect(
      screen.getByText(/Informem a data do casamento em Dados básicos para mostrar a contagem\./),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Ir para Dados básicos' }));
    expect(await screen.findByRole('heading', { name: 'Dados básicos' })).toBeInTheDocument();
  });

  it('Contagem sem data, cerimonialista: o texto dela e sem o link (RN06)', async () => {
    profileUnderTest.current = 'planner';
    mockSite({
      site: siteWith({
        eventDate: null,
        editable: { names: false, eventDate: false, state: false, slug: false },
      }),
    });
    renderAreaScreen({ url: '/app/site/contagem-regressiva' });
    expect(
      await screen.findByText('A contagem aparece quando o casal informar a data do casamento.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ir para Dados básicos' })).not.toBeInTheDocument();
  });

  it('Dress code: texto até 2.000 e a foto de referência; remover a foto manda o imageId nulo (RN09)', async () => {
    const user = userEvent.setup();
    const calls = mockSite({
      site: siteWith({
        sections: withSection({
          type: 'dress_code',
          title: 'Dress code',
          content: {
            text: 'Passeio completo.',
            image: {
              id: 'img1',
              url: 'https://cdn/x.jpg',
              thumbUrl: 'https://cdn/x-t.jpg',
              width: 1,
              height: 1,
            },
          },
          enabled: true,
          empty: false,
        }),
      }),
    });
    renderRoute({ url: '/app/site/dress-code' });
    const text = await screen.findByRole('textbox', { name: 'Texto' });
    expect(text).toHaveAttribute('maxlength', '2000');
    const photo = screen.getByRole('group', { name: 'Foto de referência (opcional)' });
    await user.click(within(photo).getByRole('button', { name: 'Remover foto' }));
    await user.click(save());
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({
      enabled: true,
      title: 'Dress code',
      content: { text: 'Passeio completo.', imageId: null },
    });
  });

  it('FAQ: adicionar, preencher, subir e remover, com os rótulos para o leitor de tela (RN10)', async () => {
    const user = userEvent.setup();
    const calls = mockSite({
      site: siteWith({
        sections: withSection({
          type: 'faq',
          title: 'Perguntas frequentes',
          content: {
            items: [
              { question: 'E se chover?', answer: 'Há área coberta.' },
              { question: 'Qual é o traje?', answer: 'Passeio completo.' },
            ],
          },
          enabled: true,
          empty: false,
        }),
      }),
    });
    renderRoute({ url: '/app/site/faq' });
    expect(await screen.findByRole('button', { name: 'Subir pergunta 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Descer pergunta 2' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Subir pergunta 2' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar pergunta' }));
    const questions = screen.getAllByRole('textbox', { name: 'Pergunta' });
    const answers = screen.getAllByRole('textbox', { name: 'Resposta' });
    expect(questions).toHaveLength(3);
    await user.type(questions[2] as HTMLElement, 'Tem estacionamento?');
    await user.type(answers[2] as HTMLElement, 'Sim, com manobrista.');
    await user.click(screen.getByRole('button', { name: 'Remover pergunta 2' }));
    await user.click(save());
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({
      enabled: true,
      title: 'Perguntas frequentes',
      content: {
        items: [
          { question: 'Qual é o traje?', answer: 'Passeio completo.' },
          { question: 'Tem estacionamento?', answer: 'Sim, com manobrista.' },
        ],
      },
    });
  });

  it('FAQ: pergunta sem resposta mostra "Preencham este campo." e nada é gravado (RN12)', async () => {
    const user = userEvent.setup();
    const calls = mockSite();
    renderRoute({ url: '/app/site/faq' });
    await user.click(await screen.findByRole('button', { name: 'Adicionar pergunta' }));
    await user.type(screen.getByRole('textbox', { name: 'Pergunta' }), 'E se chover?');
    await user.click(save());
    expect(screen.getByRole('textbox', { name: 'Resposta' })).toHaveAccessibleDescription(
      'Preencham este campo.',
    );
    expect(calls).toHaveLength(0);
  });

  it('FAQ com 30 perguntas: Adicionar desabilitado com o limite, no texto de cada perfil (RN10)', async () => {
    const items = Array.from({ length: 30 }, (_, index) => ({
      question: `Pergunta ${index + 1}?`,
      answer: 'Sim.',
    }));
    const faq = withSection({
      type: 'faq',
      title: 'Perguntas frequentes',
      content: { items },
      enabled: true,
      empty: false,
    });
    mockSite({ site: siteWith({ sections: faq }) });
    const { unmount } = renderRoute({ url: '/app/site/faq' });
    const add = await screen.findByRole('button', { name: 'Adicionar pergunta' });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription(
      'Vocês já têm 30 perguntas, o limite do site. Removam uma para adicionar outra.',
    );
    unmount();
    profileUnderTest.current = 'planner';
    mockSite({ site: siteWith({ sections: faq }) });
    renderAreaScreen({ url: '/app/site/faq' });
    expect(
      await screen.findByRole('button', { name: 'Adicionar pergunta' }),
    ).toHaveAccessibleDescription(
      'Este site já tem 30 perguntas, o limite. Remova uma para adicionar outra.',
    );
  });

  it('o 400 do servidor volta ao campo pelo caminho (RN12)', async () => {
    const user = userEvent.setup();
    mockSite({
      site: siteWith({
        sections: withSection({
          type: 'faq',
          title: 'Perguntas frequentes',
          content: { items: [{ question: 'E se chover?', answer: 'Há área coberta.' }] },
          enabled: true,
          empty: false,
        }),
      }),
      put: () =>
        apiError({
          status: 400,
          body: {
            error: 'VALIDATION',
            errors: [{ path: 'content.items.0.answer', code: 'IS_NOT_EMPTY' }],
          },
        }),
    });
    renderRoute({ url: '/app/site/faq' });
    await user.type(await screen.findByRole('textbox', { name: 'Pergunta' }), ' E se ventar?');
    await user.click(save());
    expect(await screen.findByRole('textbox', { name: 'Resposta' })).toHaveAccessibleDescription(
      'Preencham este campo.',
    );
  });

  it('Cerimônia: o aviso fixo; o 1º local vem como Cerimônia e o 2º como Recepção, com a data do casamento (RN07)', async () => {
    const user = userEvent.setup();
    const calls = mockSite();
    renderRoute({ url: '/app/site/cerimonia-e-recepcao' });
    expect(
      await screen.findByText(
        'Só quem entra pelo link do convite vê os locais, os horários e os botões de rota. Quem abre o site sem o link vê um aviso.',
      ),
    ).toBeInTheDocument();
    // Ligada e sem local: vazia (RN03).
    expect(screen.getByText(/ainda não tem conteúdo/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Adicionar local' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar local' }));
    const titles = screen.getAllByRole('textbox', { name: 'Título' });
    expect(titles.map((field) => (field as HTMLInputElement).value)).toEqual([
      'Cerimônia',
      'Recepção',
    ]);
    expect(
      screen.getAllByLabelText('Data').map((field) => (field as HTMLInputElement).value),
    ).toEqual(['2026-11-14', '2026-11-14']);
    const address = screen.getAllByRole('textbox', { name: 'Endereço' });
    expect(address[0]).toHaveAccessibleDescription(
      'Escrevam o endereço como ele aparece no Google Maps. Os botões Abrir no Google Maps e Abrir no Waze usam este texto.',
    );
    const places = screen.getAllByRole('textbox', { name: 'Nome do lugar' });
    await user.type(places[0] as HTMLElement, 'Capela Nossa Senhora das Graças');
    await user.type(address[0] as HTMLElement, 'Rua Barão de Jaguara, 1200, Centro, Campinas, SP');
    await user.type(screen.getAllByLabelText('Hora')[0] as HTMLElement, '16:30');
    await user.type(places[1] as HTMLElement, 'Espaço Villa Toscana');
    await user.type(address[1] as HTMLElement, 'Rua A & B, 10 #2');
    // O rótulo das ações diz o local (RN07).
    await user.click(screen.getByRole('button', { name: 'Subir Recepção' }));
    expect(screen.getByRole('button', { name: 'Subir Recepção' })).toBeDisabled();
    await user.click(save());
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({
      enabled: true,
      title: 'Cerimônia & Recepção',
      content: {
        venues: [
          {
            title: 'Recepção',
            placeName: 'Espaço Villa Toscana',
            date: '2026-11-14',
            time: null,
            address: 'Rua A & B, 10 #2',
          },
          {
            title: 'Cerimônia',
            placeName: 'Capela Nossa Senhora das Graças',
            date: '2026-11-14',
            time: '16:30',
            address: 'Rua Barão de Jaguara, 1200, Centro, Campinas, SP',
          },
        ],
      },
    });
  });

  it('Cerimônia: campos obrigatórios vazios no local mostram "Preencham este campo." e nada é gravado (RN12)', async () => {
    const user = userEvent.setup();
    const calls = mockSite();
    renderRoute({ url: '/app/site/cerimonia-e-recepcao' });
    await user.click(await screen.findByRole('button', { name: 'Adicionar local' }));
    await user.clear(screen.getByRole('textbox', { name: 'Título' }));
    expect(screen.getByRole('button', { name: 'Remover Local 1' })).toBeInTheDocument();
    await user.click(save());
    for (const name of ['Título', 'Nome do lugar', 'Endereço']) {
      expect(screen.getByRole('textbox', { name })).toHaveAccessibleDescription(
        'Preencham este campo.',
      );
    }
    expect(calls).toHaveLength(0);
  });

  it('Cerimônia com 4 locais: Adicionar desabilitado com o limite de cada perfil (RN07)', async () => {
    const venue = (title: string) => ({
      title,
      placeName: 'Lugar',
      date: '2026-11-14',
      time: '18:30',
      address: 'Rua 1',
    });
    const ceremony = withSection({
      type: 'ceremony',
      title: 'Cerimônia & Recepção',
      content: { venues: ['Cerimônia', 'Recepção', 'Brunch', 'Ensaio'].map(venue) },
      enabled: true,
      empty: false,
    });
    mockSite({ site: siteWith({ sections: ceremony }) });
    const { unmount } = renderRoute({ url: '/app/site/cerimonia-e-recepcao' });
    const add = await screen.findByRole('button', { name: 'Adicionar local' });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription(
      'Vocês já têm 4 locais, o limite do site. Removam um para adicionar outro.',
    );
    expect(screen.getAllByLabelText('Hora')[0]).toHaveValue('18:30');
    unmount();
    profileUnderTest.current = 'planner';
    mockSite({ site: siteWith({ sections: ceremony }) });
    renderAreaScreen({ url: '/app/site/cerimonia-e-recepcao' });
    expect(
      await screen.findByRole('button', { name: 'Adicionar local' }),
    ).toHaveAccessibleDescription(
      'Este site já tem 4 locais, o limite. Remova um para adicionar outro.',
    );
    expect(screen.getAllByRole('textbox', { name: 'Endereço' })[0]).toHaveAccessibleDescription(
      'Escreva o endereço como ele aparece no Google Maps. Os botões Abrir no Google Maps e Abrir no Waze usam este texto.',
    );
  });

  it('é acessível', async () => {
    mockSite({
      site: siteWith({
        sections: withSection({
          type: 'faq',
          title: 'Perguntas frequentes',
          content: { items: [{ question: 'E se chover?', answer: 'Há área coberta.' }] },
          enabled: true,
          empty: false,
        }),
      }),
    });
    const { container } = renderRoute({ url: '/app/site/faq' });
    await screen.findByRole('button', { name: 'Adicionar pergunta' });
    await expectNoA11yViolations({ container });
  });

  it('a Cerimônia é acessível', async () => {
    const user = userEvent.setup();
    mockSite();
    const { container } = renderRoute({ url: '/app/site/cerimonia-e-recepcao' });
    await user.click(await screen.findByRole('button', { name: 'Adicionar local' }));
    await expectNoA11yViolations({ container });
  });

  it('cerimonialista: o título vazio e a pergunta sem resposta no singular (RN12; 198(2))', async () => {
    profileUnderTest.current = 'planner';
    const user = userEvent.setup();
    mockSite();
    renderAreaScreen({ url: '/app/site/hospedagem-e-transporte' });
    const title = await screen.findByRole('textbox', { name: 'Título da seção' });
    await user.clear(title);
    await user.click(save());
    expect(title).toHaveAccessibleDescription('Dê um título à seção.');
    await user.click(screen.getByRole('link', { name: /FAQ/ }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Descartar alterações',
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Adicionar pergunta' }));
    await user.type(screen.getByRole('textbox', { name: 'Pergunta' }), 'E se chover?');
    await user.click(save());
    expect(screen.getByRole('textbox', { name: 'Resposta' })).toHaveAccessibleDescription(
      'Preencha este campo.',
    );
  });

  it('Contagem sem data, vendedor antes do aceite: o texto dele, com o link (RN06)', async () => {
    profileUnderTest.current = 'seller';
    mockSite({ site: siteWith({ eventDate: null }) });
    renderAreaScreen({ url: '/app/site/contagem-regressiva' });
    expect(
      await screen.findByText(
        /Informe a data do casamento em Dados básicos para mostrar a contagem\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para Dados básicos' })).toBeInTheDocument();
  });

  it('Dress code sem foto: a área de envio; escolher a foto mostra Trocar foto e salva o imageId (RN09)', async () => {
    const user = userEvent.setup();
    const calls = mockSite({
      site: siteWith({
        sections: withSection({
          type: 'dress_code',
          title: 'Dress code',
          content: { text: 'Passeio completo.', image: null },
          enabled: true,
          empty: false,
        }),
      }),
    });
    renderRoute({ url: '/app/site/dress-code' });
    const photo = await screen.findByRole('group', { name: 'Foto de referência (opcional)' });
    const drop = within(photo).getByLabelText(/Arrastem uma foto ou cliquem para escolher/);
    expect(within(photo).getByText('JPG ou PNG.')).toBeInTheDocument();
    await user.upload(drop, new File(['x'], 'traje.jpg', { type: 'image/jpeg' }));
    expect(await within(photo).findByRole('button', { name: 'Trocar foto' })).toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1));
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
      enabled: true,
      title: 'Dress code',
      content: { text: 'Passeio completo.', imageId: 'new1' },
    });
  });

  it('Dress code sem foto, cerimonialista: a área de envio no singular (RN09; 198(2))', async () => {
    profileUnderTest.current = 'planner';
    mockSite({
      site: siteWith({
        sections: withSection({
          type: 'dress_code',
          title: 'Dress code',
          content: { text: '', image: null },
          enabled: true,
          empty: true,
        }),
      }),
    });
    renderAreaScreen({ url: '/app/site/dress-code' });
    const photo = await screen.findByRole('group', { name: 'Foto de referência (opcional)' });
    expect(
      within(photo).getByLabelText(/Arraste uma foto ou clique para escolher/),
    ).toBeInTheDocument();
  });

  it('os rótulos das ações dizem o local e os campos têm os limites do app (RN07, RN10, RN12)', async () => {
    const user = userEvent.setup();
    mockSite();
    renderRoute({ url: '/app/site/cerimonia-e-recepcao' });
    expect(await screen.findByRole('textbox', { name: 'Título da seção' })).toHaveAttribute(
      'maxlength',
      '80',
    );
    await user.click(screen.getByRole('button', { name: 'Adicionar local' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar local' }));
    expect(screen.getByRole('button', { name: 'Descer Cerimônia' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Remover Recepção' })).toBeInTheDocument();
    expect(screen.getAllByRole('textbox', { name: 'Título' })[0]).toHaveAttribute(
      'maxlength',
      '40',
    );
    expect(screen.getAllByRole('textbox', { name: 'Nome do lugar' })[0]).toHaveAttribute(
      'maxlength',
      '80',
    );
    expect(screen.getAllByRole('textbox', { name: 'Endereço' })[0]).toHaveAttribute(
      'maxlength',
      '200',
    );
    await user.click(screen.getByRole('link', { name: /FAQ/ }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Descartar alterações',
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Adicionar pergunta' }));
    expect(screen.getByRole('textbox', { name: 'Pergunta' })).toHaveAttribute('maxlength', '200');
    expect(screen.getByRole('textbox', { name: 'Resposta' })).toHaveAttribute('maxlength', '1000');
  });
});
