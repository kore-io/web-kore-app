import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import {
  getCheckInControllerBoardV1QueryKey,
  getCheckInControllerBoardV1Url,
} from '../../../shared/api/generated/event-day/event-day';
import type { CheckInBoardResponse } from '../../../shared/api/generated/model';
import { ApiError, apiUrl } from '../../../shared/api/http-client';

/** Intervalo de consulta do placar ao vivo enquanto a aba está visível (CI RN10: 5 a 10 s). */
export const CHECK_IN_BOARD_POLL_MS = 8_000;

interface BoardEtagCache {
  weddingId: string;
  etag: string | null;
  data: CheckInBoardResponse | null;
}

async function readErrorBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Consulta o placar ao vivo do Check-in (`GET …/check-in`) com `If-None-Match` (`ETag`) e
 * suporte a `304 Not Modified` sem lançar erro (CI RN10; decisões 406(11) e 407(3)):
 * - polling a cada 8 s **somente** com a aba visível (`refetchIntervalInBackground: false`);
 * - cache de ETag e última resposta **exclusivamente em memória** (zero storage, 405 P1);
 * - erros HTTP viram `ApiError` para que `EventStaffArea` capture `404 WEDDING_NOT_FOUND` e `401`.
 */
export function useCheckInBoard({ weddingId }: { weddingId: string }) {
  const cacheRef = useRef<BoardEtagCache>({ weddingId, etag: null, data: null });

  return useQuery<CheckInBoardResponse>({
    queryKey: getCheckInControllerBoardV1QueryKey(weddingId),
    enabled: Boolean(weddingId),
    refetchInterval: CHECK_IN_BOARD_POLL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    queryFn: async ({ signal }) => {
      if (cacheRef.current.weddingId !== weddingId) {
        cacheRef.current = { weddingId, etag: null, data: null };
      }
      const cached = cacheRef.current;
      const response = await fetch(apiUrl({ path: getCheckInControllerBoardV1Url(weddingId) }), {
        method: 'GET',
        credentials: 'include',
        signal,
        headers: {
          Accept: 'application/json',
          ...(cached.etag ? { 'If-None-Match': cached.etag } : {}),
        },
      });

      if (response.status === 304 && cached.data !== null) {
        return cached.data;
      }

      if (!response.ok) {
        const body = await readErrorBody(response);
        throw new ApiError({ status: response.status, body });
      }

      const data = (await response.json()) as CheckInBoardResponse;
      const etag = response.headers.get('etag');
      cacheRef.current = { weddingId, etag, data };
      return data;
    },
  });
}
