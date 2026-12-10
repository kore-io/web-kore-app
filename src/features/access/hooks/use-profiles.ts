import { useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { eventStaffWeddingPath, paths } from '../../../app/paths';
import {
  getMeControllerMeV1QueryKey,
  useMeControllerMeV1,
} from '../../../shared/api/generated/me/me';
import { ApiError } from '../../../shared/api/http-client';
import { safeReturnPath } from '../login-navigation';
import { useSetActiveProfile, type ProfileKind } from '../api/me-active-profile';
import { useOneRequest } from '../../../shared/hooks/use-one-request';
import { partitionEventStaffAccesses } from '../../event-day/staff/event-staff-routing';

/**
 * Seleção de perfil (/perfis; RN14 a RN16 do Login; EE RN12; decisões 152, 173(e), 174(7),
 * 176 e 407(2)):
 * - só-equipe (`profiles.length === 0` com `eventStaffAccesses`): nunca cai na oferta de criar
 *   site; 1 aberto vai direto para `/equipe/:weddingId`, demais casos vão para `/equipe`;
 * - 1 perfil + acesso de equipe aberto na janela: permanece em `/perfis` exibindo
 *   "Casamentos de hoje" acima do perfil (407(2) E3); fora da janela, entra direto como antes;
 * - múltiplos perfis: exibe "Casamentos de hoje" acima se houver acessos abertos.
 */
export function useProfiles() {
  const { t } = useTranslation('access');
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const me = useMeControllerMeV1();
  const setActiveProfile = useOneRequest(useSetActiveProfile());
  const enteredDirectly = useRef(false);

  const signedOut = me.error instanceof ApiError && me.error.status === 401;
  const data = me.data;
  const profiles = data?.profiles ?? [];
  const eventStaffAccesses = data?.eventStaffAccesses ?? [];
  const { open: openEventStaff } = partitionEventStaffAccesses({ accesses: eventStaffAccesses });

  const staffOnlyTarget =
    data !== undefined && profiles.length === 0 && eventStaffAccesses.length > 0
      ? openEventStaff.length === 1 && openEventStaff[0]
        ? eventStaffWeddingPath({ weddingId: openEventStaff[0].weddingId })
        : paths.eventStaffHome
      : undefined;

  useEffect(() => {
    if (signedOut) {
      void navigate(paths.signIn, { replace: true });
    } else if (staffOnlyTarget) {
      void navigate(staffOnlyTarget, { replace: true });
    }
  }, [signedOut, staffOnlyTarget, navigate]);

  function choose({ profile }: { profile: ProfileKind }) {
    setActiveProfile.mutate(
      { data: { profile } },
      {
        onSuccess: ({ home }) => {
          void queryClient.resetQueries({ queryKey: getMeControllerMeV1QueryKey() });
          // O app segue o home da API: /app para o casal, /cerimonialista para o
          // cerimonialista (Cadastro e perfil RN07, que revê a 176(1)). Só caminho do app.
          void navigate(safeReturnPath({ path: home }) ?? paths.profiles, { replace: true });
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 401) {
            void navigate(paths.signIn, { replace: true });
            return;
          }
          // 403 PROFILE_NOT_OWNED, rede ou 5xx: o aviso genérico (decisão 157(3)).
          enteredDirectly.current = false;
          showToast({
            tone: 'danger',
            message: `${t('alerts.generic.title')}. ${t('alerts.generic.description')}`,
          });
        },
      },
    );
  }

  // RN14 + 407(2) E3: com um perfil só, entra direto apenas quando não há acesso de equipe aberto.
  const onlyProfile =
    profiles.length === 1 && openEventStaff.length === 0 ? profiles[0] : undefined;
  useEffect(() => {
    if (!onlyProfile || enteredDirectly.current) return;
    enteredDirectly.current = true;
    choose({ profile: onlyProfile });
    // choose muda a cada render; entra uma vez só, quando o perfil único aparece.
  }, [onlyProfile]);

  const owned = data?.memberships?.find((membership) => membership.role === 'owner');

  return {
    loading:
      me.isPending || signedOut || onlyProfile !== undefined || staffOnlyTarget !== undefined,
    failed: me.isError && !signedOut,
    retry: () => void me.refetch(),
    me: data,
    profiles,
    openEventStaff,
    couple: owned,
    planner: data?.planner ?? undefined,
    lastUsed: data?.lastProfileOnDevice ?? undefined,
    choosing: setActiveProfile.isPending,
    choose,
    openEventStaffWedding: ({ weddingId }: { weddingId: string }) =>
      void navigate(eventStaffWeddingPath({ weddingId })),
    createWedding: () => void navigate(paths.signUp),
    partnership: () => void navigate(paths.plannerSignUp),
  };
}
