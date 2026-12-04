import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { DeclareGiftBody, GiftDeclarationResponse } from '../../shared/api/generated/model';
import {
  publicGiftDeclarationsControllerWithdrawV1,
  publicGiftsControllerDeclareV1,
} from '../../shared/api/generated/sites/sites';
import { useRequestLock } from '../../shared/hooks/use-request-lock';
import type { IdempotencyKeys } from '../../shared/idempotency';
import {
  rememberGiftSigner,
  sendFailure,
  withdrawFailure,
  type DeclarationErrors,
  type SendError,
  type WithdrawError,
} from './declaration';

export type SendFailure = { fields: DeclarationErrors } | { notice: SendError };

/**
 * O Já fiz o Pix e o Desfazer de um presente (Presentes informados RN04 e RN05; decisões 430
 * e 431(5)): um clique, um pedido. A chave de idempotência vale para repetir o mesmo envio
 * depois de uma falha; depois de gravar ou de desfazer, o próximo envio leva chave nova,
 * porque a antiga devolveria o aviso já desfeito.
 */
export function useDeclarations({
  slug,
  giftId,
  keys,
}: {
  slug: string;
  giftId: string;
  keys: IdempotencyKeys;
}) {
  const queryClient = useQueryClient();
  // Uma trava para o envio e o Desfazer: um só vai por vez.
  const lock = useRequestLock();
  const [sending, setSending] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [sent, setSent] = useState<GiftDeclarationResponse | null>(null);
  const [withdrawn, setWithdrawn] = useState<readonly string[]>([]);
  const [justWithdrawn, setJustWithdrawn] = useState(false);
  const [failure, setFailure] = useState<SendFailure | null>(null);
  const [withdrawError, setWithdrawError] = useState<WithdrawError | null>(null);

  const reread = () => void queryClient.invalidateQueries({ queryKey: ['public-gifts', slug] });

  async function send(body: DeclareGiftBody) {
    setSending(true);
    setFailure(null);
    setWithdrawError(null);
    setJustWithdrawn(false);
    try {
      const saved = await publicGiftsControllerDeclareV1(slug, giftId, body, {
        headers: keys.headersFor({ target: giftId, body }),
      });
      keys.reset();
      rememberGiftSigner({ slug, guestId: body.signedByGuestId });
      setSent(saved);
      reread();
    } catch (error) {
      const result = sendFailure({ error });
      setFailure(result);
      if ('fields' in result && result.fields.signer) reread();
    } finally {
      lock.release();
      setSending(false);
    }
  }

  async function withdraw(declarationId: string) {
    setWithdrawing(true);
    setWithdrawError(null);
    setJustWithdrawn(false);
    try {
      await publicGiftDeclarationsControllerWithdrawV1(slug, declarationId);
      keys.reset();
      setWithdrawn((current) => [...current, declarationId]);
      setSent(null);
      setFailure(null);
      setJustWithdrawn(true);
      reread();
    } catch (error) {
      const result = withdrawFailure({ error });
      setWithdrawError(result);
      if (result === 'declarationGone') reread();
    } finally {
      lock.release();
      setWithdrawing(false);
    }
  }

  return {
    sent,
    sending,
    withdrawing,
    withdrawn,
    justWithdrawn,
    failure,
    withdrawError,
    send: (body: DeclareGiftBody) => lock.run(() => void send(body)),
    withdraw: (declarationId: string) => lock.run(() => void withdraw(declarationId)),
  };
}
