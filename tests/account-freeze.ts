import { fireEvent, screen } from '@testing-library/react';
import { expect } from 'vitest';
import { apiError } from './render-route';

/** O `user.deletion` do /me com a exclusão agendada (Conta RN09). */
export const SCHEDULED_DELETION = {
  requestedAt: '2099-12-11T12:00:00Z',
  accessEndsAt: '2099-12-18T03:00:00Z',
  soleOwnerAfterCancel: [],
};

/** O mesmo /me, com a exclusão agendada. */
export function withDeletion<T extends { user: object }>(me: T) {
  return { ...me, user: { ...me.user, deletion: SCHEDULED_DELETION } };
}

export const FROZEN_REASON = /Indisponível porque sua conta será excluída em 18 de dez\. de 2099\./;

export const FROZEN_TOAST =
  'Sua conta será excluída em 18 de dez. de 2099. Cancele a exclusão para continuar.';

/** A corrida: a exclusão pedida em outro aparelho (484(8)). */
export const frozenError = () =>
  apiError({
    status: 409,
    body: {
      error: 'ACCOUNT_DELETION_SCHEDULED',
      accessEndsAt: SCHEDULED_DELETION.accessEndsAt,
    },
  });

/**
 * A ação congelada: no Tab, com `aria-disabled`, o motivo com a data e o atalho do Cancelar; o
 * clique não faz nada (quem chama confere que nenhuma escrita saiu).
 */
export function expectFrozen(button: HTMLElement) {
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).toBeEnabled();
  expect(button).toHaveAccessibleDescription(FROZEN_REASON);
  expect(
    screen
      .getAllByRole('button', { name: 'Cancelar a exclusão' })
      .some((shortcut) => shortcut.classList.contains('kore-frozen__cancel')),
  ).toBe(true);
  fireEvent.click(button);
}
