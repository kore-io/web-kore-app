import { Button, Dialog, EmptyState, Spinner, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useAreaPaths } from '../../../app/area';
import {
  getGiftsControllerListV1QueryKey,
  useGiftsControllerCloseV1,
  useGiftsControllerListV1,
  useGiftsControllerMoveV1,
  useGiftsControllerRemoveV1,
  useGiftsControllerReopenV1,
  usePixKeyControllerReadV1,
} from '../../../shared/api/generated/gifts/gifts';
import type { GiftListResponse, GiftResponse } from '../../../shared/api/generated/model';
import { getTrashControllerListV1QueryKey } from '../../../shared/api/generated/trash/trash';
import { apiErrorCode } from '../../../shared/api/http-client';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import {
  lockedProps,
  useErrorMessage,
  useWriteLock,
  WriteLockReason,
} from '../../billing/lifecycle/blocked';
import { useActiveWedding, type Audience } from '../../guests/hooks/use-active-wedding';
import { GIFTS_LOCK_ID, GiftCard, type GiftAction } from './gift-card';
import { GiftKeyNotice } from './gift-key-notice';
import { giftKeyState } from './gift-key-state';

const LIMIT_ID = 'kore-gifts-limit';

/**
 * Presentes › Lista de presentes (`/app/presentes`; G2 RN01 a RN07 e RN09; decisões 375, 379,
 * 380, 396 e 398): os cartões na ordem, Subir e Descer no ⋮ (o resultado anunciado), Encerrar,
 * Reabrir e Remover (para a lixeira), o limite de 100 e os avisos da chave Pix.
 */
export function GiftsListPage() {
  const { weddingId, audience } = useActiveWedding();
  if (!weddingId) return null;
  return <GiftsList weddingId={weddingId} audience={audience} />;
}

function GiftsList({ weddingId, audience }: { weddingId: string; audience: Audience }) {
  const { t } = useTranslation('gifts');
  const area = useAreaPaths();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const lock = useWriteLock();
  const gifts = useGiftsControllerListV1(weddingId);
  const pixKey = usePixKeyControllerReadV1(weddingId);
  const move = useGiftsControllerMoveV1();
  const close = useGiftsControllerCloseV1();
  const reopen = useGiftsControllerReopenV1();
  // O segundo clique chega antes de o botão redesenhar desabilitado: quem trava é a ref.
  const removingIds = useRef(new Set<string>());
  const remove = useGiftsControllerRemoveV1({
    mutation: { onSettled: (_data, _error, { giftId }) => removingIds.current.delete(giftId) },
  });
  const [closing, setClosing] = useState<GiftResponse | null>(null);
  const [removing, setRemoving] = useState<GiftResponse | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [focusAfterRemoval, setFocusAfterRemoval] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);

  const listKey = getGiftsControllerListV1QueryKey(weddingId);

  function refresh() {
    return queryClient.invalidateQueries({ queryKey: listKey });
  }

  function failed(error: unknown) {
    const code = apiErrorCode({ error });
    // Alguém informou o presente depois de a lista abrir (RN07): a releitura trava o Remover.
    if (code === 'GIFT_HAS_DECLARATIONS') {
      showToast({ tone: 'danger', message: t('list.removeLocked') });
      void refresh();
      return;
    }
    if (code === 'GIFT_NOT_FOUND') {
      showToast({ tone: 'danger', message: t(`form.errors.notFound.${audience}`) });
      void refresh();
      return;
    }
    showToast({ tone: 'danger', message: errorMessage(error) });
  }

  function announcePosition(giftId: string) {
    const list = queryClient.getQueryData<GiftListResponse>(listKey)?.data ?? [];
    const open = list.filter((item) => item.closedAt === null);
    const index = open.findIndex((item) => item.id === giftId);
    const current = open[index];
    if (!current) return;
    // Um aviso igual ao anterior não é relido: o espaço no fim troca o texto sem mudar a fala.
    setAnnouncement((previous) => {
      const text = t('list.position', {
        title: current.title,
        position: index + 1,
        total: open.length,
      });
      return previous === text ? `${text} ` : text;
    });
  }

  function onAction({
    action,
    gift,
    trigger: opener,
  }: {
    action: GiftAction;
    gift: GiftResponse;
    trigger: HTMLElement | null;
  }) {
    trigger.current = opener;
    if (action === 'edit') {
      void navigate(area.giftsEdit({ giftId: gift.id }));
    } else if (action === 'close') {
      setClosing(gift);
    } else if (action === 'remove') {
      remove.reset();
      setFocusAfterRemoval(null);
      setRemoving(gift);
    } else if (action === 'reopen') {
      reopen.mutate(
        { weddingId, giftId: gift.id },
        {
          onSuccess: () => {
            void refresh();
            showToast({ tone: 'success', message: t('list.toasts.reopened') });
          },
          onError: failed,
        },
      );
    } else {
      move.mutate(
        { weddingId, giftId: gift.id, data: { direction: action } },
        {
          onSuccess: async () => {
            await refresh();
            announcePosition(gift.id);
          },
          onError: failed,
        },
      );
    }
  }

  function confirmClose() {
    const gift = closing;
    if (!gift) return;
    close.mutate(
      { weddingId, giftId: gift.id },
      {
        onSuccess: () => {
          setClosing(null);
          void refresh();
          showToast({ tone: 'success', message: t('list.toasts.closed') });
        },
        onError: (error) => {
          setClosing(null);
          failed(error);
        },
      },
    );
  }

  /** O vizinho na mesma seção, para onde o foco vai quando o cartão sai. */
  function neighborOf(gift: GiftResponse) {
    const section = (gifts.data?.data ?? []).filter(
      (item) => (item.closedAt === null) === (gift.closedAt === null),
    );
    const index = section.findIndex((item) => item.id === gift.id);
    return (section[index + 1] ?? section[index - 1])?.id ?? '';
  }

  function confirmRemove() {
    const gift = removing;
    if (!gift || removingIds.current.has(gift.id)) return;
    removingIds.current.add(gift.id);
    const neighbor = neighborOf(gift);
    remove.mutate(
      { weddingId, giftId: gift.id },
      {
        onSuccess: async () => {
          void queryClient.invalidateQueries({
            queryKey: getTrashControllerListV1QueryKey(weddingId),
          });
          // O Dialog só fecha com a lista relida: o foco não volta para um cartão que vai sair.
          await refresh();
          setFocusAfterRemoval(neighbor);
          setRemoving(null);
          showToast({ tone: 'success', message: t('list.toasts.removed', { title: gift.title }) });
        },
        onError: (error) => {
          setRemoving(null);
          failed(error);
        },
      },
    );
  }

  // Lido pelo Dialog na hora de devolver o foco, já com a lista nova na tela.
  const removeReturnFocus = {
    get current() {
      if (focusAfterRemoval === null) return trigger.current;
      return (
        root.current?.querySelector<HTMLElement>(`[data-gift-id="${focusAfterRemoval}"] button`) ??
        root.current?.querySelector<HTMLElement>('[data-gift-add]') ??
        null
      );
    },
  };

  if (gifts.isError) return <LoadErrorNotice onRetry={() => void gifts.refetch()} />;
  if (!gifts.data) {
    return (
      <div className="kore-gifts-list" aria-busy="true">
        <Spinner label={t('list.loading')} className="kore-gifts-list__spinner" />
        <ul className="kore-gifts-grid" aria-hidden="true">
          {[0, 1, 2].map((item) => (
            <li key={item} className="kore-gift-card kore-gift-card--skeleton" />
          ))}
        </ul>
      </div>
    );
  }

  const { data: items, count, limit } = gifts.data;
  const open = items.filter((item) => item.closedAt === null);
  const closed = items.filter((item) => item.closedAt !== null);
  const atLimit = count >= limit;
  const keyState = giftKeyState({ pixKey: pixKey.data });
  const addDescription = lock.locked ? GIFTS_LOCK_ID : atLimit ? LIMIT_ID : undefined;
  const addButton = (
    <Button
      data-gift-add
      onClick={() => void navigate(area.giftsNew)}
      disabled={atLimit}
      {...(addDescription && { 'aria-describedby': addDescription })}
      {...lockedProps({ locked: lock.locked, id: GIFTS_LOCK_ID })}
    >
      {t('list.add')}
    </Button>
  );

  return (
    <div className="kore-gifts-list" ref={root}>
      <GiftKeyNotice keyState={keyState} audience={audience} className="kore-gifts-list__notice" />

      {items.length === 0 ? (
        <EmptyState
          icon={<Gift />}
          title={t(`list.empty.${audience}.title`)}
          description={t(`list.empty.${audience}.description`)}
          action={addButton}
        />
      ) : (
        <>
          <div className="kore-gifts-list__toolbar">
            {addButton}
            {atLimit && (
              <p id={LIMIT_ID} className="kore-gifts-list__limit">
                {t(`list.limit.${audience}`)}
              </p>
            )}
          </div>
          <ul className="kore-gifts-grid">
            {open.map((gift) => (
              <GiftCard key={gift.id} gift={gift} audience={audience} onAction={onAction} />
            ))}
          </ul>
          {closed.length > 0 && (
            <details className="kore-gifts-closed">
              <summary className="kore-gifts-closed__summary">
                {t('list.closed', { count: closed.length })}
              </summary>
              <ul className="kore-gifts-grid">
                {closed.map((gift) => (
                  <GiftCard key={gift.id} gift={gift} audience={audience} onAction={onAction} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      <WriteLockReason id={GIFTS_LOCK_ID} className="kore-gifts-list__limit" />
      <p className="kore-gifts-list__live" role="status" aria-live="polite">
        {announcement}
      </p>

      <Dialog
        open={closing !== null}
        onOpenChange={(next) => !next && setClosing(null)}
        title={t('list.closeDialog.title')}
        description={t('list.closeDialog.description')}
        returnFocusRef={trigger}
        actions={
          <>
            <Button variant="secondary" onClick={() => setClosing(null)}>
              {t('list.closeDialog.cancel')}
            </Button>
            <Button
              onClick={confirmClose}
              disabled={close.isPending}
              aria-busy={close.isPending || undefined}
            >
              {t('list.closeDialog.confirm')}
            </Button>
          </>
        }
      />
      <Dialog
        open={removing !== null}
        onOpenChange={(next) => !next && setRemoving(null)}
        title={t('list.removeDialog.title', { title: removing?.title ?? '' })}
        description={t('list.removeDialog.description')}
        returnFocusRef={removeReturnFocus}
        actions={
          <>
            <Button variant="secondary" onClick={() => setRemoving(null)}>
              {t('list.removeDialog.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={confirmRemove}
              disabled={remove.isPending || remove.isSuccess}
              aria-busy={remove.isPending || undefined}
            >
              {t('list.removeDialog.confirm')}
            </Button>
          </>
        }
      />
    </div>
  );
}
