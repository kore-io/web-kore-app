import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../tests/a11y';
import { Combobox, type ComboboxOption } from './combobox';

const PEOPLE: ComboboxOption[] = [
  { id: '1', label: 'Juliana Prado', description: 'juliana@exemplo.com' },
  { id: '2', label: 'Júlia Reis', description: 'julia@exemplo.com' },
];

/** Quem usa: filtra pelo texto e devolve o nome escolhido ao sair. */
function Field({ onSelect = () => {} }: { onSelect?: (option: ComboboxOption) => void }) {
  const [selected, setSelected] = useState<ComboboxOption | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const options = draft ? PEOPLE.filter((person) => person.label.startsWith(draft)) : [];
  return (
    <>
      <label htmlFor="person">Pessoa</label>
      <Combobox
        id="person"
        listLabel="Pessoas"
        value={draft ?? selected?.label ?? ''}
        onValueChange={setDraft}
        options={options}
        selectedId={selected?.id}
        onSelect={(option) => {
          setSelected(option);
          setDraft(null);
          onSelect(option);
        }}
        onDismiss={() => setDraft(null)}
        message={options.length === 0 ? 'Digite o nome' : undefined}
        announcement={options.length === 0 ? 'Digite o nome' : `${options.length} pessoas`}
      />
      <button type="button">Depois</button>
    </>
  );
}

const field = () => screen.getByRole('combobox', { name: 'Pessoa' });
const names = () => screen.queryAllByRole('option').map((option) => option.textContent);

describe('Combobox', () => {
  it('fechado até o foco; sem opções, a mensagem; com opções, a lista', async () => {
    const user = userEvent.setup();
    const { container } = render(<Field />);
    expect(field()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    await user.click(field());
    expect(screen.getByRole('status')).toHaveTextContent('Digite o nome');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(field()).toHaveAttribute('aria-expanded', 'false');
    await user.type(field(), 'J');
    expect(screen.getByRole('listbox', { name: 'Pessoas' })).toBeInTheDocument();
    expect(field()).toHaveAttribute('aria-expanded', 'true');
    expect(field()).toHaveAttribute('aria-controls', screen.getByRole('listbox').id);
    expect(screen.getByRole('status')).toHaveTextContent('2 pessoas');
    expect(names()).toEqual(['Juliana Pradojuliana@exemplo.com', 'Júlia Reisjulia@exemplo.com']);
    await expectNoA11yViolations({ container });
  });

  it('as setas andam pela lista, sem passar das pontas, e o Enter escolhe', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Field onSelect={onSelect} />);
    await user.type(field(), 'J');
    // Sem opção marcada, o Enter não escolhe nada.
    await user.keyboard('{Enter}');
    expect(onSelect).not.toHaveBeenCalled();
    const marked = () => field().getAttribute('aria-activedescendant');
    const [first, second] = screen.getAllByRole('option');
    await user.keyboard('{ArrowDown}');
    expect(marked()).toBe(first?.id);
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(marked()).toBe(second?.id);
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(marked()).toBe(first?.id);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onSelect).toHaveBeenCalledWith(PEOPLE[1]);
    expect(field()).toHaveValue('Júlia Reis');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it('a mensagem aparece junto das opções', async () => {
    const user = userEvent.setup();
    render(
      <>
        <label htmlFor="fixed">Pessoa</label>
        <Combobox
          id="fixed"
          listLabel="Pessoas"
          value=""
          onValueChange={() => {}}
          options={PEOPLE}
          onSelect={() => {}}
          onDismiss={() => {}}
          message="Digite o nome"
          announcement="Digite o nome"
        />
      </>,
    );
    await user.click(field());
    expect(names()).toHaveLength(2);
    // À vista e para o leitor de tela.
    expect(screen.getAllByText('Digite o nome')).toHaveLength(2);
  });

  it('o clique escolhe e o foco fica no campo', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Field onSelect={onSelect} />);
    await user.type(field(), 'J');
    await user.click(screen.getByRole('option', { name: /Juliana Prado/ }));
    expect(onSelect).toHaveBeenCalledWith(PEOPLE[0]);
    expect(field()).toHaveValue('Juliana Prado');
    expect(field()).toHaveFocus();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('o Esc e a saída do campo fecham e devolvem o que estava escolhido', async () => {
    const user = userEvent.setup();
    render(<Field />);
    await user.type(field(), 'J');
    await user.click(screen.getByRole('option', { name: /Juliana Prado/ }));
    // Entrar de novo seleciona o nome: digitar troca.
    await user.tab();
    await user.tab({ shift: true });
    await user.keyboard('Júl');
    expect(field()).toHaveValue('Júl');
    await user.keyboard('{Escape}');
    expect(field()).toHaveValue('Juliana Prado');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    // A seta abre de novo.
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('status')).toHaveTextContent('Digite o nome');
    fireEvent.change(field(), { target: { value: 'J' } });
    expect(screen.getByRole('option', { name: /Juliana/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Depois' }));
    expect(field()).toHaveValue('Juliana Prado');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
