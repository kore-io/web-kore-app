import { Alert, Button, Dialog, Select, Spinner, Textarea, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getAdminDataSubjectControllerOrganizationV1QueryKey,
  getAdminInsightsControllerAlertsV1QueryKey,
  useAdminDataSubjectControllerAssignOwnerV1,
  useAdminDataSubjectControllerOrganizationV1,
} from '../../../shared/api/generated/admin/admin';
import type { AdminOrganizationResponse } from '../../../shared/api/generated/model';
import { apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { isReauthRequired } from '../../access/reauth';
import { useAdminReauth } from '../layout/use-admin-reauth';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { REASON_MAX, REASON_MIN } from '../referrer/reason-dialog';

const REFUSALS = [
  'ORGANIZATION_HAS_OWNER',
  'NOT_AN_ORGANIZATION_MEMBER',
  'ORGANIZATION_NOT_FOUND',
] as const;
type Refusal = (typeof REFUSALS)[number];

const refusalOf = (error: unknown) => REFUSALS.find((item) => item === apiErrorCode({ error }));

/**
 * Indicar quem passa a responder pela assessoria que ficou sem responsável (Conta RN18;
 * decisão 484(15)(B); Pena W5): abre do alerta, lê a assessoria e oferece só quem é membro.
 */
export function AssignOwnerDialog({
  organizationId,
  returnFocusRef,
  onDone,
  onClose,
}: {
  organizationId: string;
  returnFocusRef: RefObject<HTMLElement | null>;
  /** O alerta fechou e a linha vai sumir: quem abriu cuida do foco. */
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const organization = useAdminDataSubjectControllerOrganizationV1(organizationId);
  const data = organization.data;
  const members = data?.members.filter((member) => member.role === 'member') ?? [];

  if (data && members.length > 0) {
    return (
      <OwnerForm
        organization={data}
        members={members}
        returnFocusRef={returnFocusRef}
        onDone={onDone}
        onClose={onClose}
      />
    );
  }
  const close = (label: string) => (
    <Button type="button" variant="secondary" onClick={onClose}>
      {label}
    </Button>
  );
  const shell = (title: string, actions: ReactNode, children?: ReactNode, description?: string) => (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={title}
      {...(description !== undefined && { description })}
      actions={actions}
    >
      {children}
    </Dialog>
  );
  if (data) {
    return shell(
      t('organizationOwner.empty.title'),
      close(t('organizationOwner.empty.close')),
      undefined,
      t('organizationOwner.empty.text'),
    );
  }
  const refusal = refusalOf(organization.error);
  return shell(
    t('alerts.assignOwner'),
    close(t('organizationOwner.cancel')),
    refusal ? (
      <Alert tone="danger" role="alert">
        {t(`organizationOwner.error.${refusal}`)}
      </Alert>
    ) : organization.isError ? (
      <LoadErrorNotice onRetry={() => void organization.refetch()} />
    ) : (
      <Spinner label={t('organizationOwner.loading')} />
    ),
  );
}

function OwnerForm({
  organization,
  members,
  returnFocusRef,
  onDone,
  onClose,
}: {
  organization: AdminOrganizationResponse;
  members: AdminOrganizationResponse['members'];
  returnFocusRef: RefObject<HTMLElement | null>;
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const reauth = useAdminReauth();
  const queryClient = useQueryClient();
  const formId = useId();
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(
    organization.hasOwner ? 'ORGANIZATION_HAS_OWNER' : null,
  );
  // Quem saiu da lista na releitura deixa de estar escolhido.
  const chosen = members.find((member) => member.userId === userId);
  const short = reason.trim().length < REASON_MIN;
  const nameOf = (member: (typeof members)[number]) => member.name ?? member.email ?? '';

  const lock = useRequestLock();
  const assign = useAdminDataSubjectControllerAssignOwnerV1({
    mutation: {
      onSuccess: async () => {
        if (chosen) {
          showToast({
            tone: 'success',
            message: t('organizationOwner.done', { name: nameOf(chosen) }),
          });
        }
        onDone();
        await queryClient.invalidateQueries({
          queryKey: getAdminInsightsControllerAlertsV1QueryKey(),
        });
        onClose();
      },
      onError: (error: unknown) => {
        lock.release();
        if (isReauthRequired({ error })) return reauth();
        const refused = refusalOf(error);
        if (!refused) return showError();
        setRefusal(refused);
        // A lista estava velha: relê a assessoria e os alertas.
        void queryClient.invalidateQueries({
          queryKey: getAdminDataSubjectControllerOrganizationV1QueryKey(organization.id),
        });
        void queryClient.invalidateQueries({
          queryKey: getAdminInsightsControllerAlertsV1QueryKey(),
        });
      },
    },
  });
  const closed = refusal === 'ORGANIZATION_HAS_OWNER' || refusal === 'ORGANIZATION_NOT_FOUND';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (!chosen || short || closed) return;
    setRefusal(null);
    lock.run(() => assign.mutate({ id: organization.id, data: { userId, reason: reason.trim() } }));
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !assign.isPending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={t('organizationOwner.title', { name: organization.name })}
      description={t('organizationOwner.description')}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={assign.isPending} onClick={onClose}>
            {t('organizationOwner.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={assign.isPending || closed}
            aria-busy={assign.isPending || undefined}
          >
            {t('organizationOwner.confirm')}
          </Button>
        </>
      }
    >
      <form id={formId} className="kore-admin-access-email" noValidate onSubmit={submit}>
        <FormField
          label={t('organizationOwner.member')}
          {...(tried &&
            !chosen && {
              hint: t('organizationOwner.memberRequired'),
              hintTone: 'danger' as const,
            })}
        >
          {({ id, describedBy, invalid }) => (
            <Select
              id={id}
              value={chosen?.userId ?? ''}
              aria-invalid={invalid || undefined}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
              onChange={(event) => {
                setUserId(event.target.value);
                setRefusal(null);
              }}
            >
              <option value="">{t('organizationOwner.memberPlaceholder')}</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.name && member.email
                    ? t('organizationOwner.memberOption', {
                        name: member.name,
                        email: member.email,
                      })
                    : nameOf(member)}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField
          label={t('organizationOwner.reason')}
          hint={t(
            tried && short ? 'organizationOwner.reasonTooShort' : 'organizationOwner.reasonHint',
          )}
          hintTone={tried && short ? 'danger' : 'neutral'}
        >
          {({ id, describedBy, invalid }) => (
            <Textarea
              id={id}
              rows={3}
              required
              value={reason}
              maxLength={REASON_MAX}
              aria-invalid={invalid || undefined}
              onChange={(event) => setReason(event.target.value)}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            />
          )}
        </FormField>
        {refusal && (
          <Alert tone="danger" role="alert">
            {t(`organizationOwner.error.${refusal}`)}
          </Alert>
        )}
      </form>
    </Dialog>
  );
}
