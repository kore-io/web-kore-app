import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import {
  getCheckInControllerBoardV1QueryKey,
  getCheckInControllerBoardV1Url,
} from '../../../shared/api/generated/event-day/event-day';
import type { CheckInBoardResponse } from '../../../shared/api/generated/model';
import { httpClientWithEtag } from '../../../shared/api/http-client';

/** Intervalo de consulta do placar ao vivo enquanto a aba está visível (CI RN10: 5 a 10 s). */
export const CHECK_IN_BOARD_POLL_MS = 8_000;

interface BoardEtagCache {
  weddingId: string;
  etag: string | null;
  data: CheckInBoardResponse | null;
}

/**
 * Consulta o placar ao vivo do Check-in (`GET …/check-in`) com `If-None-Match` (`ETag`) e
 * suporte a `304 Not Modified` via `httpClientWithEtag` (CI RN10; decisões 406(11), 407(3) e 478):
 * - polling a cada 8 s **somente** com a aba visível (`refetchIntervalInBackground: false`),
 *   e desligado no Ver como o casal (`poll: false`, decisão 478);
 * - cache de ETag e última resposta **exclusivamente em memória** (zero storage, 405 P1);
 * - erros HTTP passam pelos ouvintes globais do `httpClient` (`onSupportSessionEnded` e
 *   `onWeddingBlocked`) e viram `ApiError` para `EventStaffArea`.
 */
export function useCheckInBoard({ weddingId, poll = true }: { weddingId: string; poll?: boolean }) {
  const cacheRef = useRef<BoardEtagCache>({ weddingId, etag: null, data: null });

  return useQuery<CheckInBoardResponse>({
    queryKey: getCheckInControllerBoardV1QueryKey(weddingId),
    enabled: Boolean(weddingId),
    refetchInterval: poll ? CHECK_IN_BOARD_POLL_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: poll,
    queryFn: async ({ signal }) => {
      if (cacheRef.current.weddingId !== weddingId) {
        cacheRef.current = { weddingId, etag: null, data: null };
      }
      const cached = cacheRef.current;
      const result = await httpClientWithEtag<CheckInBoardResponse>({
        path: getCheckInControllerBoardV1Url(weddingId),
        etag: cached.etag,
        signal,
      });

      if (result.status === 304 && cached.data !== null) {
        return cached.data;
      }

      if (result.status === 304) {
        // Sem resposta anterior em memória, força uma leitura inteira sem ETag.
        const fresh = await httpClientWithEtag<CheckInBoardResponse>({
          path: getCheckInControllerBoardV1Url(weddingId),
          etag: null,
          signal,
        });
        if (fresh.status === 200) {
          cacheRef.current = { weddingId, etag: fresh.etag, data: fresh.data };
          return fresh.data;
        }
        throw new Error('Unexpected 304 without cached board');
      }

      cacheRef.current = { weddingId, etag: result.etag, data: result.data };
      return result.data;
    },
  });
}
