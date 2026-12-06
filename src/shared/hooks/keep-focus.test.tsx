import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { useRequestLock } from './use-request-lock';

let finish: () => void = () => {};

/** Um Dialog cujo botão desabilita durante o pedido, como no app. */
function Screen({ closes = false }: { closes?: boolean }) {
  const lock = useRequestLock();
  const [state, setState] = useState<'idle' | 'sending' | 'gone'>('idle');
  if (state === 'gone') return <input aria-label="Outro" />;
  return (
    <div role="dialog" aria-label="Pagar">
      <button
        type="button"
        disabled={state === 'sending'}
        onClick={(event) => {
          const button = event.currentTarget;
          lock.run(() => setState('sending'));
          // O que o navegador faz com o botão desabilitado: o foco vai para o corpo.
          button.blur();
          finish = () => {
            lock.release();
            setState(closes ? 'gone' : 'idle');
          };
        }}
      >
        Pagar
      </button>
      <input aria-label="Motivo" />
    </div>
  );
}

const send = async () => {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Pagar' }));
  expect(document.body).toHaveFocus();
  return user;
};

describe('o foco depois do pedido que mantém a tela', () => {
  it('volta ao botão que mandou', async () => {
    render(<Screen />);
    await send();
    finish();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pagar' })).toHaveFocus());
  });

  it('não tira o foco de onde a pessoa já o levou', async () => {
    render(<Screen />);
    const user = await send();
    await user.click(screen.getByRole('textbox', { name: 'Motivo' }));
    finish();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(screen.getByRole('textbox', { name: 'Motivo' })).toHaveFocus();
  });

  it('com a tela que fecha, não mexe', async () => {
    render(<Screen closes />);
    await send();
    finish();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(document.body).toHaveFocus();
  });
});
