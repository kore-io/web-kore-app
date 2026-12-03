import { useToast } from '@kore-io/design';
import { useQueryClient, type Query } from '@tanstack/react-query';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { getGiftsControllerListV1QueryKey } from '../../../shared/api/generated/gifts/gifts';
import { getTagsControllerListV1QueryKey } from '../../../shared/api/generated/tags/tags';
import {
  getTrashControllerListV1QueryKey,
  useTrashControllerListV1,
  useTrashControllerRestoreV1,
} from '../../../shared/api/generated/trash/trash';
import type { RestoreTrashItemBodyType } from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import type { Audience } from './use-active-wedding';
import { useErrorMessage } from '../../billing/lifecycle/blocked';

/**
 * Lixeira (Lixeira de convidados, RN08 e RN09): os itens ainda não expurgados e o
 * Restaurar, com os Toasts da RN09 e os conflitos da tag (409 TAG_LIMIT_REACHED e
 * TAG_NAME_TAKEN, com o nome da tag ativa), no texto do perfil (decisão 189(1)). O presente
 * volta para a lista ou para os Encerrados, e a lista cheia o recusa (Lista de presentes
 * RN03 e RN07).
 */
export function useTrashList({ weddingId, audience }: { weddingId: string; audience: Audience }) {
  const { t } = useTranslation('guests');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const list = useTrashControllerListV1(weddingId);
  // O segundo clique chega antes de o botão redesenhar desabilitado: quem trava é a ref.
  const restoringIds = useRef(new Set<string>());
  const restore = useTrashControllerRestoreV1({
    mutation: { onSettled: (_data, _error, { data }) => restoringIds.current.delete(data.id) },
  });

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: getTrashControllerListV1QueryKey(weddingId) });
    void queryClient.invalidateQueries({ queryKey: getTagsControllerListV1QueryKey(weddingId) });
    void queryClient.invalidateQueries({ queryKey: getGiftsControllerListV1QueryKey(weddingId) });
    const partiesPath = `/v1/weddings/${weddingId}/parties`;
    void queryClient.invalidateQueries({
      predicate: (query: Query) =>
        query.queryKey.some((part) => typeof part === 'string' && part.startsWith(partiesPath)),
    });
  }

  function refused({ error }: { error: unknown }) {
    const code = apiErrorCode({ error });
    const body = error instanceof ApiError ? (error.body as { conflictName?: string }) : {};
    const message =
      code === 'TAG_LIMIT_REACHED'
        ? t(`trashPage.tagLimit.${audience}`)
        : code === 'TAG_NAME_TAKEN'
          ? t(`trashPage.tagNameTaken.${audience}`, { name: body.conflictName ?? '' })
          : code === 'GIFT_LIMIT_REACHED'
            ? t(`trashPage.giftLimit.${audience}`)
            : errorMessage(error);
    showToast({ tone: 'danger', message });
  }

  return {
    items: list.data?.data ?? [],
    isLoading: list.isPending,
    isError: list.isError,
    retry: () => void list.refetch(),
    restoringId: restore.isPending ? restore.variables.data.id : null,
    restore: ({ type, id }: { type: RestoreTrashItemBodyType; id: string }) => {
      if (restoringIds.current.has(id)) return;
      restoringIds.current.add(id);
      restore.mutate(
        { weddingId, data: { type, id } },
        {
          onSuccess: ({ name, closed }) => {
            refresh();
            const key =
              type === 'tag'
                ? 'trashPage.tagRestored'
                : type !== 'gift'
                  ? 'trashPage.restored'
                  : closed
                    ? 'trashPage.giftRestoredClosed'
                    : 'trashPage.giftRestored';
            showToast({ tone: 'success', message: t(key, { name }) });
          },
          onError: (error) => {
            refused({ error });
            // Outra pessoa já restaurou (404 TRASH_ITEM_NOT_FOUND): a lista recarrega.
            refresh();
          },
        },
      );
    },
  };
}
