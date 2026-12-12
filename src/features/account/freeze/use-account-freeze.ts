import { useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import type { MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getMeControllerMeV1QueryKey,
  useMeControllerMeV1,
} from '../../../shared/api/generated/me/me';
import type { MeResponse } from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { dayMonthIn, oneDot } from '../../../shared/date-texts';
import { lockedProps } from '../../billing/lifecycle/blocked';
import { ACCESS_TIMEZONE } from '../deletion/deletion-texts';

const endDay = (at: string) => dayMonthIn({ at, timezone: ACCESS_TIMEZONE, now: new Date() });

/** O fim do acesso da exclusão agendada desta conta (Conta RN09), ou nulo. */
export function useAccountFreeze(): { date: string | null; reason: string | null } {
  const { t } = useTranslation('account');
  const me = useMeControllerMeV1();
  const accessEndsAt = me.data?.user.deletion?.accessEndsAt;
  if (!accessEndsAt) return { date: null, reason: null };
  const date = endDay(accessEndsAt);
  return { date, reason: oneDot(t('frozen.reason', { date })) };
}

/** A trava do casamento que a tela já tinha (Bloqueado, exclusão do casamento, Ver como). */
export interface ActionLock {
  locked: boolean;
  reason: string | null;
  /** O casamento sai junto com a conta: o motivo que resolve é o da conta. */
  fromAccount?: boolean;
}

export interface FrozenAction {
  /** Travada pela exclusão da conta: `aria-disabled`, o motivo e o atalho do Cancelar. */
  frozen: boolean;
  /** Travada só pelo casamento: `disabled` e o motivo, como antes. */
  locked: boolean;
  reason: string | null;
  /** Vêm depois das outras props do botão: passam à frente do `disabled` e do `onClick`. */
  props: (args: { id: string; describedBy?: string }) => {
    disabled?: boolean;
    'aria-disabled'?: true;
    'aria-describedby'?: string;
    onClick?: (event: MouseEvent) => void;
  };
}

/**
 * Uma ação congelada pela exclusão da conta (Conta RN09; 484(8)): o botão continua no Tab, com
 * `aria-disabled`, e o clique (ou o Enter no formulário) não faz nada. A trava do casamento
 * (bloqueio ou Ver como o casal) passa à frente; a exclusão do casamento que vem da própria
 * conta, não.
 */
export function useFrozenAction({ lock }: { lock?: ActionLock } = {}): FrozenAction {
  const freeze = useAccountFreeze();
  const frozen = freeze.reason !== null && (!lock?.locked || lock.fromAccount === true);
  const locked = !frozen && lock?.locked === true;
  return {
    frozen,
    locked,
    reason: frozen ? freeze.reason : locked ? (lock?.reason ?? null) : null,
    props({ id, describedBy }) {
      if (!frozen) {
        return lockedProps({ locked, id, ...(describedBy !== undefined && { describedBy }) });
      }
      return {
        disabled: false,
        'aria-disabled': true,
        'aria-describedby': describedBy ? `${describedBy} ${id}` : id,
        onClick: (event) => event.preventDefault(),
      };
    },
  };
}

/**
 * O `409 ACCOUNT_DELETION_SCHEDULED` em corrida (a exclusão pedida em outro aparelho): o Toast
 * com a data e o /me relido, que trava a tela. Devolve se tratou o erro.
 */
export function useFrozenError() {
  const { t } = useTranslation('account');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  return (error: unknown): boolean => {
    if (apiErrorCode({ error }) !== 'ACCOUNT_DELETION_SCHEDULED') return false;
    const body = error instanceof ApiError ? (error.body as { accessEndsAt?: unknown }) : {};
    const accessEndsAt =
      typeof body.accessEndsAt === 'string'
        ? body.accessEndsAt
        : queryClient.getQueryData<MeResponse>(getMeControllerMeV1QueryKey())?.user.deletion
            ?.accessEndsAt;
    void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
    showToast({
      tone: 'danger',
      message: oneDot(t('frozen.toast', { date: accessEndsAt ? endDay(accessEndsAt) : '' })),
    });
    return true;
  };
}
