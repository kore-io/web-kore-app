import { shownName } from '../../../shared/deleted-account';
import { Alert, Button, Checkbox, Dialog, Input, Spinner, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import { paths } from '../../../app/paths';
import {
  getEventStaffInvitationsControllerReadV1QueryKey,
  useEventStaffInvitationsControllerAcceptV1,
  useEventStaffInvitationsControllerReadV1,
} from '../../../shared/api/generated/event-staff/event-staff';
import {
  getMeControllerMeV1QueryKey,
  useMeControllerMeV1,
} from '../../../shared/api/generated/me/me';
import type { EventStaffEmailMismatchErrorBody } from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { LoadError } from '../../../shared/components/load-error';
import { useOneRequest } from '../../../shared/hooks/use-one-request';
import { TERMS_URL } from '../../../site/links';
import { formatEventWindowPoint } from '../../collaborators/event-staff-texts';
import { AccessLayout } from '../components/access-layout';
import { GoogleOrEmail } from '../components/google-or-email';
import { InviteInvalid } from '../components/invite-invalid';
import { SignInAlert } from '../components/sign-in-alert';
import { SignInCodeStep } from '../components/sign-in-code-step';
import { WeddingSummaryCard } from '../components/wedding-summary-card';
import {
  EVENT_STAFF_CONFIDENTIALITY_CLAUSES,
  EVENT_STAFF_CONFIDENTIALITY_TITLE,
  eventStaffConfidentialityIntro,
} from '../event-staff-confidentiality';
import { useSignIn } from '../hooks/use-sign-in';
import { useSignOut } from '../hooks/use-sign-out';
import { weddingProfileDescription } from '../profile-texts';

type PageOutcome =
  | null
  | { kind: 'invalid' }
  | { kind: 'unavailable' }
  | { kind: 'email-mismatch'; emailMasked: string };

/**
 * Aceite do convite da equipe do evento (`/convite-equipe/:token`; EE RN04; Pena 45–49 e 58;
 * decisões 410(6)(7), 459(3)(5)(10) e 460 #6 e #8).
 * Só tem "Aceitar convite" (sem botão de recusa). Depois de aceitar, vai direto ao destino
 * sem Toast.
 */
export function EventStaffInvitePage() {
  const { token = '' } = useParams();
  const { t } = useTranslation('access');
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const returnPath = paths.eventStaffInvite.replace(':token', encodeURIComponent(token));
  const me = useMeControllerMeV1();
  const signedOut = me.error instanceof ApiError && me.error.status === 401;
  const viewer = me.data?.user;
  const meSettled = me.isSuccess || signedOut;
  const signedIn = viewer !== undefined;

  const invitationQuery = useEventStaffInvitationsControllerReadV1(token, {
    query: {
      // Ao entrar na própria tela, a leitura repete com sessão para trazer needsName e terms.
      queryKey: [...getEventStaffInvitationsControllerReadV1QueryKey(token), viewer?.id ?? 'anon'],
      enabled: meSettled && Boolean(token),
      retry: false,
    },
  });
  const accept = useOneRequest(useEventStaffInvitationsControllerAcceptV1());
  const signIn = useSignIn({ origin: 'invite', returnPath });
  const signOut = useSignOut({ to: `${paths.signIn}?next=${encodeURIComponent(returnPath)}` });

  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string>();
  const [termsChecked, setTermsChecked] = useState(false);
  const [confidentialityChecked, setConfidentialityChecked] = useState(false);
  const [termsOutdated, setTermsOutdated] = useState(false);
  const [commitmentOpen, setCommitmentOpen] = useState(false);
  const [outcome, setOutcome] = useState<PageOutcome>(null);
  const [mismatchCheckFailed, setMismatchCheckFailed] = useState(false);
  const mismatchChecked = useRef<string | null>(null);

  const invitation = invitationQuery.data;
  const invitationGone =
    invitationQuery.error instanceof ApiError &&
    (invitationQuery.error.status === 410 ||
      invitationQuery.error.status === 404 ||
      apiErrorCode({ error: invitationQuery.error }) === 'INVITATION_INVALID');

  // Quando a sessão atual já é de outro e-mail (sessionEmailMismatch), busca o e-mail mascarado
  // na API sem exigir marcar Termos/confidencialidade antes (EE RN04; decisão 459(5)).
  const needsMismatchCheck =
    signedIn &&
    invitation?.sessionEmailMismatch === true &&
    outcome === null &&
    !mismatchCheckFailed;

  useEffect(() => {
    if (!needsMismatchCheck || !viewer) return;
    const key = `${token}:${viewer.id}`;
    if (mismatchChecked.current === key) return;
    mismatchChecked.current = key;
    accept.mutate(
      { token, data: {} },
      {
        onError: (error) => {
          const code = apiErrorCode({ error });
          if (code === 'EVENT_STAFF_EMAIL_MISMATCH') {
            const body = (error as ApiError<Partial<EventStaffEmailMismatchErrorBody>>).body;
            setOutcome({ kind: 'email-mismatch', emailMasked: body.emailMasked ?? '' });
            return;
          }
          if (code === 'INVITATION_INVALID') {
            setOutcome({ kind: 'invalid' });
            return;
          }
          if (code === 'WEDDING_BLOCKED' || code === 'WEDDING_DELETION_SCHEDULED') {
            setOutcome({ kind: 'unavailable' });
            return;
          }
          setMismatchCheckFailed(true);
        },
      },
    );
  }, [needsMismatchCheck, token, viewer, accept]);

  if (outcome?.kind === 'invalid' || invitationGone) {
    return (
      <AccessLayout>
        <InviteInvalid onSignIn={() => void navigate(paths.signIn, { replace: true })} />
      </AccessLayout>
    );
  }

  if (outcome?.kind === 'unavailable') {
    return (
      <AccessLayout showLegal={false}>
        <div className="kore-sign-in">
          <div className="kore-sign-in__heading">
            <h1 className="kore-sign-in__title">{t('eventStaffInvite.unavailable.title')}</h1>
            <p className="kore-sign-in__description">
              {t('eventStaffInvite.unavailable.description')}
            </p>
          </div>
        </div>
      </AccessLayout>
    );
  }

  if (outcome?.kind === 'email-mismatch' && viewer) {
    return (
      <AccessLayout showLegal={false}>
        <div className="kore-sign-in">
          <div className="kore-sign-in__heading">
            <h1 className="kore-sign-in__title">{t('eventStaffInvite.emailMismatch.title')}</h1>
            <p className="kore-sign-in__description kore-event-staff-invite__wrap">
              {t('eventStaffInvite.emailMismatch.description', {
                invitedEmail: outcome.emailMasked,
                currentEmail: viewer.email,
              })}
            </p>
          </div>
          <Button type="button" size="lg" className="kore-sign-in__submit" onClick={signOut}>
            {t('eventStaffInvite.emailMismatch.otherAccount')}
          </Button>
        </div>
      </AccessLayout>
    );
  }

  if (!meSettled && !me.isError) {
    return (
      <AccessLayout showLegal={false}>
        <div className="kore-event-staff-invite__loading">
          <Spinner label={t('eventStaffInvite.loading')} />
        </div>
      </AccessLayout>
    );
  }

  if ((me.isError && !signedOut) || invitationQuery.isError) {
    return (
      <AccessLayout>
        <LoadError
          onRetry={() => {
            void me.refetch();
            void invitationQuery.refetch();
          }}
        />
      </AccessLayout>
    );
  }

  if (!invitation || needsMismatchCheck) {
    return (
      <AccessLayout showLegal={false}>
        <div className="kore-event-staff-invite__loading">
          <Spinner label={t('eventStaffInvite.loading')} />
        </div>
      </AccessLayout>
    );
  }

  const weddingDetails = weddingProfileDescription({
    t,
    ...(invitation.wedding.eventDate !== null && { isoDate: invitation.wedding.eventDate }),
    ...(invitation.wedding.city !== null && { city: invitation.wedding.city }),
    ...(invitation.wedding.state !== null && { state: invitation.wedding.state }),
  });

  const description = invitation.window
    ? t('eventStaffInvite.description', {
        start: formatEventWindowPoint({
          at: invitation.window.start,
          timezone: invitation.wedding.timezone,
        }),
        end: formatEventWindowPoint({
          at: invitation.window.end,
          timezone: invitation.wedding.timezone,
        }),
      })
    : t('eventStaffInvite.descriptionNoWindow');

  if (!signedIn && signIn.step === 'code') {
    return (
      <AccessLayout>
        <SignInCodeStep
          email={signIn.email}
          {...(signIn.notice && { notice: <SignInAlert notice={signIn.notice} /> })}
          onSubmit={signIn.submitCode}
          submitting={signIn.submitting}
          resendSecondsLeft={signIn.resendSecondsLeft}
          onResend={signIn.resend}
          onUseAnotherEmail={signIn.useAnotherEmail}
          resetKey={signIn.codeResetKey}
          invalid={signIn.codeInvalid}
        />
      </AccessLayout>
    );
  }

  const needsTerms = !invitation.terms.termsAccepted;
  const needsConfidentiality = !invitation.terms.confidentialityAccepted;
  const allChecked =
    (!needsTerms || termsChecked) && (!needsConfidentiality || confidentialityChecked);

  function handleAccept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invitation || !allChecked) return;
    const trimmedName = name.trim();
    if (invitation.needsName && !trimmedName) {
      setNameError(t('eventStaffInvite.nameError'));
      return;
    }
    setNameError(undefined);
    setTermsOutdated(false);
    accept.mutate(
      {
        token,
        data: {
          ...(invitation.needsName && { name: trimmedName }),
          ...(needsTerms && { termsVersion: invitation.terms.termsVersion }),
          ...(needsConfidentiality && {
            confidentialityVersion: invitation.terms.confidentialityVersion,
          }),
        },
      },
      {
        onSuccess: () => {
          // Pena 58: depois de aceitar, vai direto sem Toast.
          void queryClient.resetQueries({ queryKey: getMeControllerMeV1QueryKey() });
          void navigate(paths.profiles, { replace: true });
        },
        onError: (error) => {
          const code = apiErrorCode({ error });
          if (code === 'EVENT_STAFF_EMAIL_MISMATCH') {
            const body = (error as ApiError<Partial<EventStaffEmailMismatchErrorBody>>).body;
            setOutcome({ kind: 'email-mismatch', emailMasked: body.emailMasked ?? '' });
            return;
          }
          if (code === 'WEDDING_BLOCKED' || code === 'WEDDING_DELETION_SCHEDULED') {
            setOutcome({ kind: 'unavailable' });
            return;
          }
          if (code === 'INVITATION_INVALID') {
            setOutcome({ kind: 'invalid' });
            return;
          }
          if (code === 'ALREADY_MEMBER') {
            void queryClient.resetQueries({ queryKey: getMeControllerMeV1QueryKey() });
            void navigate(paths.profiles, { replace: true });
            return;
          }
          if (code === 'TERMS_VERSION_OUTDATED') {
            setTermsOutdated(true);
            setTermsChecked(false);
            setConfidentialityChecked(false);
            void invitationQuery.refetch();
            return;
          }
          if (error instanceof ApiError && error.status === 400 && invitation.needsName) {
            setNameError(t('eventStaffInvite.nameError'));
            return;
          }
          showToast({
            tone: 'danger',
            message: `${t('alerts.generic.title')}. ${t('alerts.generic.description')}`,
          });
        },
      },
    );
  }

  return (
    <AccessLayout showLegal={!signedIn}>
      <div className="kore-sign-in">
        <div className="kore-sign-in__heading">
          <h1 className="kore-sign-in__title">
            {t('eventStaffInvite.title', {
              inviter: shownName({
                name: invitation.invitedBy,
                accountDeleted: invitation.invitedByAccountDeleted,
              }),
            })}
          </h1>
          <p className="kore-sign-in__description">{description}</p>
        </div>

        <WeddingSummaryCard couple={invitation.wedding.names} details={weddingDetails} />

        {signedIn ? (
          <form noValidate onSubmit={handleAccept} className="kore-event-staff-invite__form">
            {termsOutdated && (
              <Alert tone="warning">{t('plannerProfile.errors.termsOutdated')}</Alert>
            )}

            {invitation.needsName && (
              <FormField
                label={t('eventStaffInvite.nameLabel')}
                {...(nameError && { hint: nameError, hintTone: 'danger' as const })}
              >
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    type="text"
                    autoComplete="name"
                    aria-describedby={describedBy}
                    invalid={invalid}
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      setNameError(undefined);
                    }}
                  />
                )}
              </FormField>
            )}

            {(needsTerms || needsConfidentiality) && (
              <div className="kore-event-staff-invite__checks">
                {needsTerms && (
                  <Checkbox
                    checked={termsChecked}
                    onChange={(event) => setTermsChecked(event.target.checked)}
                  >
                    <Trans
                      t={t}
                      i18nKey="eventStaffInvite.terms"
                      components={{
                        terms: (
                          <a
                            className="kore-event-staff-invite__inline-link"
                            href={TERMS_URL}
                            target="_blank"
                            rel="noreferrer"
                          />
                        ),
                      }}
                    />
                  </Checkbox>
                )}

                {needsConfidentiality && (
                  <div className="kore-event-staff-invite__confidentiality">
                    <Checkbox
                      checked={confidentialityChecked}
                      onChange={(event) => setConfidentialityChecked(event.target.checked)}
                    >
                      {t('eventStaffInvite.confidentiality')}
                    </Checkbox>
                    <button
                      type="button"
                      className="kore-event-staff-invite__read-link"
                      onClick={() => setCommitmentOpen(true)}
                    >
                      {t('eventStaffInvite.readConfidentiality')}
                    </button>
                  </div>
                )}
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              className="kore-sign-in__submit"
              disabled={!allChecked || accept.isPending}
              aria-busy={accept.isPending || undefined}
            >
              {t('eventStaffInvite.accept')}
            </Button>
          </form>
        ) : (
          <>
            {signIn.notice && <SignInAlert notice={signIn.notice} />}
            <GoogleOrEmail
              onContinueWithGoogle={signIn.continueWithGoogle}
              onSubmit={signIn.submitEmail}
              submitLabel={t('eventStaffInvite.accept')}
              {...(signIn.emailError !== undefined && { emailError: signIn.emailError })}
              submitting={signIn.submitting}
            />
          </>
        )}
      </div>

      <Dialog
        open={commitmentOpen}
        onOpenChange={setCommitmentOpen}
        role="dialog"
        size="lg"
        title={EVENT_STAFF_CONFIDENTIALITY_TITLE}
        description={eventStaffConfidentialityIntro({ couple: invitation.wedding.names })}
        actions={
          <Button type="button" onClick={() => setCommitmentOpen(false)}>
            {t('eventStaffInvite.close')}
          </Button>
        }
      >
        <div className="kore-event-staff-invite__commitment-body">
          {EVENT_STAFF_CONFIDENTIALITY_CLAUSES.map((clause) => (
            <p key={clause.title} className="kore-event-staff-invite__commitment-clause">
              <strong>{clause.title}</strong> {clause.body}
            </p>
          ))}
        </div>
      </Dialog>
    </AccessLayout>
  );
}
