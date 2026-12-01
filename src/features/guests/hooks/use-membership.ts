import { useArea } from '../../../app/area';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import type { MeMembershipResponse } from '../../../shared/api/generated/model';
import { useSiteControllerGetV1 } from '../../../shared/api/generated/site/site';
import { DEFAULT_TIMEZONE } from '../../../shared/date-texts';

/**
 * O vínculo com o casamento aberto, o que as telas leem do GET /v1/me (o papel, o ciclo de
 * vida, a data e o fuso).
 *
 * No Ver como o casal o staff não tem vínculo (Backoffice - acesso RN08; decisões 316(12) e
 * 403): ele é montado com o `supportSession` do /me, como o de quem colabora (a API trata o
 * staff assim), e com a data, o fuso e a cidade do GET …/site.
 */
export function useMembership({
  weddingId,
}: {
  weddingId: string | null | undefined;
}): MeMembershipResponse | undefined {
  const { support } = useArea();
  const { data: me } = useMeControllerMeV1();
  const session = support ? me?.supportSession : undefined;
  const viewed = session && session.weddingId === weddingId ? session : undefined;
  const site = useSiteControllerGetV1(weddingId ?? '', { query: { enabled: Boolean(viewed) } });
  if (!support) return me?.memberships.find((item) => item.weddingId === weddingId);
  // As telas esperam a data e o fuso certos: sem o site lido, ainda não há vínculo.
  if (!viewed || !site.data) return undefined;
  return {
    weddingId: viewed.weddingId,
    role: 'collaborator',
    weddingName: viewed.coupleNames,
    lifecycle: viewed.lifecycle,
    eventDate: site.data.eventDate,
    timezone: site.data.timezone ?? DEFAULT_TIMEZONE,
    city: site.data.city ?? '',
    state: site.data.state ?? '',
  };
}
