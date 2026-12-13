import { Avatar, Button, Dialog, PageHeader, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useArea } from '../../../app/area';
import { paths } from '../../../app/paths';
import {
  getEventStaffControllerListV1QueryKey,
  useEventStaffControllerListV1,
} from '../../../shared/api/generated/event-staff/event-staff';
import {
  getMeControllerMeV1QueryKey,
  useMeControllerMeV1,
} from '../../../shared/api/generated/me/me';
import {
  getWeddingMembersControllerListV1QueryKey,
  useWeddingMembersControllerListV1,
  useWeddingMembersControllerRemoveV1,
} from '../../../shared/api/generated/memberships/memberships';
import type { WeddingMemberResponse } from '../../../shared/api/generated/model';
import {
  getMyWeddingsControllerListV1QueryKey,
  useMyWeddingsControllerDetailV1,
} from '../../../shared/api/generated/planner/planner';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useWeddingTimezone } from '../../../shared/use-wedding-timezone';
import { useActiveWedding } from '../../guests/hooks/use-active-wedding';
import { coupleName } from '../../planner/my-weddings/my-weddings-filters';
import { InviteButton, InvitePlanner, PendingInvitation } from '../components/access-invitation';
import { EventStaffSection } from '../components/event-staff-section';
import { availableAtText, initials, memberGroups, cardDate } from '../collaborators-texts';
import { hasActiveStaffInvitedBy } from '../event-staff-texts';
import {
  lockedProps,
  useErrorMessage,
  useWriteLock,
  WriteLockReason,
} from '../../billing/lifecycle/blocked';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

/**
 * Colaboradores (Papéis RN02, RN03 e RN06a; Colaboradora RN05; decisões 270 e 271), nas
 * duas áreas, cada uma como no Penpot:
 * - **casal** (Área do Casal 23): o Casal e a Cerimonialista, com as permissões no rodapé e
 *   o Remover da cerimonialista, com a confirmação e a trava de 48 h;
 * - **colaboradora** (Área do Cerimonialista 17): a lista em leitura, Convidar e Remover
 *   desabilitados com o motivo e o Sair deste casamento (o mesmo do detalhe, RN10).
 * O vendedor não aparece (271(4)). Sem cerimonialista, o casal convida uma, ou acompanha
 * o convite pendente (D5c; decisão 276); com um dono só, convida a outra pessoa do casal ou acompanha
 * o convite dele (D5d; decisão 279).
 */
export function CollaboratorsPage() {
  const { weddingId, role } = useActiveWedding();
  const { kind, support } = useArea();
  const me = useMeControllerMeV1();
  if (!weddingId) return null;
  // EE RN03 / RN14: vendedor colaborador não vê nem gerencia a equipe do evento (403 na API).
  const isSellerCollaborator = !support && role !== 'owner' && me.data?.referrer?.kind === 'seller';
  const showEventStaff = !isSellerCollaborator;
  return kind === 'planner' ? (
    <PlannerCollaborators weddingId={weddingId} showEventStaff={showEventStaff} />
  ) : (
    <CoupleCollaborators weddingId={weddingId} showEventStaff={showEventStaff} />
  );
}

function useMembers({ weddingId }: { weddingId: string }) {
  const members = useWeddingMembersControllerListV1(weddingId);
  const timezone = useWeddingTimezone({ weddingId });
  return { members, timezone };
}

/** Uma pessoa: o avatar, o nome e, na cerimonialista, o "Desde 05/08" (271(1) e 274). */
function MemberRow({
  member,
  timezone,
  withSince,
  action,
}: {
  member: WeddingMemberResponse;
  timezone: string | null;
  withSince: boolean;
  action?: React.ReactNode;
}) {
  const { t } = useTranslation('collaborators');
  const name = member.name ?? '';
  return (
    <li className="kore-collaborators__member">
      <Avatar initials={initials({ name })} />
      <div className="kore-collaborators__who">
        <span className="kore-collaborators__name">{name}</span>
        {withSince && (
          <span className="kore-collaborators__since">
            {t('since', { date: cardDate({ at: member.since, timezone }) })}
          </span>
        )}
      </div>
      {action}
    </li>
  );
}

function CoupleCollaborators({
  weddingId,
  showEventStaff,
}: {
  weddingId: string;
  showEventStaff: boolean;
}) {
  const { t } = useTranslation('collaborators');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const { members, timezone } = useMembers({ weddingId });
  const eventStaff = useEventStaffControllerListV1(weddingId, {
    query: { enabled: showEventStaff },
  });
  const remove = useOneRequest(useWeddingMembersControllerRemoveV1());
  const [removing, setRemoving] = useState<WeddingMemberResponse | null>(null);
  const ownersId = useId();
  const plannersId = useId();
  const errorMessage = useErrorMessage();
  // Bloqueado RN04: remover a cerimonialista é escrita.
  const lock = useWriteLock();
  const lockId = `${plannersId}-locked`;

  function confirmRemove() {
    if (!removing) return;
    const name = removing.name ?? '';
    remove.mutate(
      { weddingId, id: removing.id },
      {
        onSuccess: () => {
          setRemoving(null);
          void queryClient.invalidateQueries({
            queryKey: getWeddingMembersControllerListV1QueryKey(weddingId),
          });
          void queryClient.invalidateQueries({
            queryKey: getEventStaffControllerListV1QueryKey(weddingId),
          });
          showToast({ tone: 'success', message: t('couple.removeDialog.done', { name }) });
        },
        onError: (error) => {
          setRemoving(null);
          // A trava de 48 h depois da troca do e-mail de acesso (Papéis RN06a).
          if (apiErrorCode({ error }) === 'RECENT_ACCESS_CHANGE') {
            const body = (error as ApiError<{ availableAt?: string }>).body;
            const date = body.availableAt
              ? availableAtText({ at: body.availableAt, timezone })
              : '';
            showToast({ tone: 'danger', message: t('couple.recentAccessChange', { date }) });
            return;
          }
          showToast({
            tone: 'danger',
            message: errorMessage(error),
          });
        },
      },
    );
  }

  const header = <PageHeader title={t('title')} description={t('couple.description')} />;
  if (members.isError) {
    return (
      <div className="kore-collaborators">
        {header}
        <LoadErrorNotice onRetry={() => void members.refetch()} />
      </div>
    );
  }
  const { owners, planners } = memberGroups({ members: members.data?.members ?? [] });
  // O convite de cerimonialista pendente, enquanto ninguém aceitou (decisão 276).
  const pendingPlanner = members.data?.pendingInvitations.find(
    (invitation) => invitation.kind === 'planner',
  );
  // O convite da outra pessoa do casal pendente, enquanto o casal tem menos de 2 donos (decisão 279).
  const pendingPartner = members.data?.pendingInvitations.find(
    (invitation) => invitation.kind === 'partner',
  );
  return (
    <div className="kore-collaborators">
      {header}
      {members.data && (
        <div className="kore-collaborators__cards kore-collaborators__cards--couple">
          <section className="kore-collaborators__card" aria-labelledby={ownersId}>
            <h2 id={ownersId} className="kore-collaborators__overline">
              {t('couple.ownersTitle')}
            </h2>
            <ul className="kore-collaborators__list">
              {owners.map((member) => (
                <MemberRow key={member.id} member={member} timezone={timezone} withSince={false} />
              ))}
            </ul>
            {owners.length < 2 &&
              (pendingPartner ? (
                <PendingInvitation
                  weddingId={weddingId}
                  invitation={pendingPartner}
                  timezone={timezone}
                />
              ) : (
                <InviteButton kind="partner" weddingId={weddingId} />
              ))}
            {/* Com um dono só, o rodapé fala com quem lê (decisão 284(1)). */}
            <p className="kore-collaborators__help">
              {t(owners.length < 2 ? 'couple.ownerHelp' : 'couple.ownersHelp')}
            </p>
          </section>
          <section className="kore-collaborators__card" aria-labelledby={plannersId}>
            <h2 id={plannersId} className="kore-collaborators__overline">
              {t('couple.plannersTitle')}
            </h2>
            {planners.length > 0 && (
              <ul className="kore-collaborators__list">
                {planners.map((member) => (
                  <MemberRow
                    key={member.id}
                    member={member}
                    timezone={timezone}
                    withSince
                    action={
                      <Button
                        type="button"
                        variant="destructive"
                        aria-label={t('couple.removeName', { name: member.name ?? '' })}
                        onClick={() => setRemoving(member)}
                        {...lockedProps({ locked: lock.locked, id: lockId })}
                      >
                        {t('couple.remove')}
                      </Button>
                    }
                  />
                ))}
              </ul>
            )}
            {planners.length > 0 && (
              <WriteLockReason id={lockId} className="kore-collaborators__help" />
            )}
            {planners.length > 0 ? (
              <p className="kore-collaborators__help">{t('couple.plannersHelp')}</p>
            ) : pendingPlanner ? (
              <PendingInvitation
                weddingId={weddingId}
                invitation={pendingPlanner}
                timezone={timezone}
              />
            ) : (
              <InvitePlanner weddingId={weddingId} />
            )}
          </section>
        </div>
      )}
      {members.data && showEventStaff && (
        <EventStaffSection weddingId={weddingId} audience="couple" timezone={timezone} />
      )}
      <Dialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        role="alertdialog"
        title={t('couple.removeDialog.title', { name: removing?.name ?? '' })}
        description={
          hasActiveStaffInvitedBy({
            people: eventStaff.data?.data,
            membershipId: removing?.id,
          })
            ? `${t('couple.removeDialog.description', { name: removing?.name ?? '' })} ${t('eventStaff.plannerCascade.couple', { name: removing?.name ?? '' })}`
            : t('couple.removeDialog.description', { name: removing?.name ?? '' })
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => setRemoving(null)}>
              {t('couple.removeDialog.cancel')}
            </Button>
            <Button variant="destructive" disabled={remove.isPending} onClick={confirmRemove}>
              {t('couple.removeDialog.confirm')}
            </Button>
          </>
        }
      />
    </div>
  );
}

function PlannerCollaborators({
  weddingId,
  showEventStaff,
}: {
  weddingId: string;
  showEventStaff: boolean;
}) {
  const { t } = useTranslation('collaborators');
  const { t: tPlanner } = useTranslation('planner');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { members, timezone } = useMembers({ weddingId });
  const eventStaff = useEventStaffControllerListV1(weddingId, {
    query: { enabled: showEventStaff },
  });
  // O nome do casal para o Sair, que o staff não tem (a API recusa a leitura dele).
  const { support, onLeft } = useArea();
  const detail = useMyWeddingsControllerDetailV1(weddingId, { query: { enabled: !support } });
  const leave = useOneRequest(useWeddingMembersControllerRemoveV1());
  const [leaving, setLeaving] = useState(false);
  const ownersId = useId();
  const plannersId = useId();
  const reasonId = useId();
  const lock = useWriteLock();

  const all = members.data?.members ?? [];
  const { owners, planners } = memberGroups({ members: all });
  const me = all.find((member) => member.isMe);
  const couple = detail.data ? coupleName(detail.data) : '';

  function confirmLeave() {
    if (!me) return;
    leave.mutate(
      { weddingId, id: me.id },
      {
        onSuccess: () => {
          // Primeiro sai da moldura; depois o /me e a lista relidos (Colaboradora RN05). A moldura
          // fica na tela até Meus casamentos abrir, e sem o onLeft leria o /me novo como perda
          // de acesso.
          onLeft?.();
          void navigate(paths.plannerArea, { replace: true });
          void queryClient.invalidateQueries({ queryKey: getMyWeddingsControllerListV1QueryKey() });
          void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
          showToast({
            tone: 'success',
            message: tPlanner('myWeddings.detail.leaveDialog.done', { couple }),
          });
        },
        onError: () => {
          setLeaving(false);
          showToast({
            tone: 'danger',
            message: `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`,
          });
        },
      },
    );
  }

  const header = <PageHeader title={t('title')} />;
  if (members.isError) {
    return (
      <div className="kore-collaborators">
        {header}
        <LoadErrorNotice onRetry={() => void members.refetch()} />
      </div>
    );
  }
  return (
    <div className="kore-collaborators">
      {header}
      {members.data && (
        <>
          <div className="kore-collaborators__cards">
            <section className="kore-collaborators__card" aria-labelledby={ownersId}>
              <h2 id={ownersId} className="kore-collaborators__title">
                {t('planner.ownersTitle')}
              </h2>
              <ul className="kore-collaborators__list">
                {owners.map((member) => (
                  <MemberRow
                    key={member.id}
                    member={member}
                    timezone={timezone}
                    withSince={false}
                  />
                ))}
              </ul>
            </section>
            <section className="kore-collaborators__card" aria-labelledby={plannersId}>
              <h2 id={plannersId} className="kore-collaborators__title">
                {t('planner.plannersTitle')}
              </h2>
              <ul className="kore-collaborators__list">
                {planners.map((member) => (
                  <MemberRow key={member.id} member={member} timezone={timezone} withSince />
                ))}
              </ul>
              {/* Papéis RN03: ela não gerencia colaboradores; os botões com o motivo. */}
              <div className="kore-collaborators__actions">
                <Button type="button" variant="secondary" disabled aria-describedby={reasonId}>
                  {t('planner.invite')}
                </Button>
                <Button type="button" variant="secondary" disabled aria-describedby={reasonId}>
                  {t('planner.remove')}
                </Button>
              </div>
              <p id={reasonId} className="kore-collaborators__help">
                {lock.kind === 'support' ? lock.reason : t('planner.onlyCouple')}
              </p>
            </section>
          </div>
          {/* Sair só quando o casamento tem dono (Meus casamentos RN10). */}
          {me && owners.length > 0 && (
            <Button
              type="button"
              variant="secondary"
              className="kore-collaborators__leave"
              onClick={() => setLeaving(true)}
            >
              {t('planner.leave')}
            </Button>
          )}
          {showEventStaff && (
            <EventStaffSection weddingId={weddingId} audience="planner" timezone={timezone} />
          )}
        </>
      )}
      <Dialog
        open={leaving}
        onOpenChange={(open) => setLeaving(open)}
        role="alertdialog"
        title={tPlanner('myWeddings.detail.leaveDialog.title', { couple })}
        description={
          (detail.data?.hasInvitedEventStaff ??
          hasActiveStaffInvitedBy({
            people: eventStaff.data?.data,
            membershipId: me?.id,
          }))
            ? `${tPlanner('myWeddings.detail.leaveDialog.description')} ${t('eventStaff.plannerCascade.planner')}`
            : tPlanner('myWeddings.detail.leaveDialog.description')
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => setLeaving(false)}>
              {tPlanner('myWeddings.detail.leaveDialog.cancel')}
            </Button>
            <Button variant="destructive" disabled={leave.isPending} onClick={confirmLeave}>
              {tPlanner('myWeddings.detail.leaveDialog.confirm')}
            </Button>
          </>
        }
      />
    </div>
  );
}
