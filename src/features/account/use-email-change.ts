import { useFrozenError } from './freeze/use-account-freeze';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getMeControllerMeV1QueryKey,
  useMeEmailChangeControllerConfirmV1,
  useMeEmailChangeControllerRequestV1,
} from '../../shared/api/generated/me/me';
import { ApiError, apiErrorCode } from '../../shared/api/http-client';
import { useCountdown } from '../../shared/hooks/use-countdown';
import { useOneRequest } from '../../shared/hooks/use-one-request';
import { useRequestReauth } from '../access/hooks/use-request-reauth';
import { isValidEmail } from '../access/email';

/** O aviso de um passo da troca (Conta RN01; Pena W1): o título é opcional. */
export interface EmailChangeNotice {
  tone: 'danger' | 'info';
  title?: string;
  text: string;
}

function body(error: unknown): Record<string, unknown> {
  return error instanceof ApiError && typeof error.body === 'object' && error.body !== null
    ? (error.body as Record<string, unknown>)
    : {};
}

/**
 * A troca do próprio e-mail em três passos (Conta RN01; decisões 470 e 484): o e-mail novo,
 * o código de 6 números que chega nele e o aviso de trocado. A sessão atual continua, e as
 * outras caem (a API); o /me é relido no fim. O `403 REAUTH_REQUIRED` leva ao login recente
 * e volta à mesma tela.
 */
export function useEmailChange({ currentEmail }: { currentEmail: string }) {
  const { t } = useTranslation('account');
  const { t: tAccess } = useTranslation('access');
  const queryClient = useQueryClient();
  const requestReauth = useRequestReauth();
  const handleFrozen = useFrozenError();
  const request = useOneRequest(useMeEmailChangeControllerRequestV1());
  const confirm = useOneRequest(useMeEmailChangeControllerConfirmV1());
  const [step, setStep] = useState<'form' | 'code' | 'done'>('form');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string>();
  const [notice, setNotice] = useState<EmailChangeNotice>();
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [codeResetKey, setCodeResetKey] = useState(0);
  const [codeInvalid, setCodeInvalid] = useState(false);
  const [changedEmail, setChangedEmail] = useState('');
  const resendSecondsLeft = useCountdown({ until: resendAt });

  // O texto de rede já aprovado do Entrar (Voz, decisão 157(3)).
  const genericNotice: EmailChangeNotice = {
    tone: 'danger',
    title: tAccess('alerts.generic.title'),
    text: tAccess('alerts.generic.description'),
  };

  function reauth() {
    requestReauth({ message: t('emailChange.reauth') });
  }

  function send({ to, resend }: { to: string; resend: boolean }) {
    request.mutate(
      { data: { email: to } },
      {
        onSuccess: ({ resendAvailableAt }) => {
          setEmail(to);
          setStep('code');
          setNotice(undefined);
          setCodeInvalid(false);
          setResendAt(Date.parse(resendAvailableAt));
          if (resend) setCodeResetKey((key) => key + 1);
        },
        onError: (error) => {
          if (handleFrozen(error)) return;
          const code = apiErrorCode({ error });
          if (code === 'REAUTH_REQUIRED') return reauth();
          if (code === 'EMAIL_CHANGE_NOT_ALLOWED') {
            setNotice({ tone: 'danger', text: t('emailChange.notAllowed') });
          } else if (code === 'EMAIL_CHANGE_TOO_SOON') {
            // O limite vira o motivo do botão, que a tela relê no /me.
            void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
          } else if (error instanceof ApiError && error.status === 400) {
            setEmailError(t('emailChange.errors.invalid'));
          } else if (error instanceof ApiError && error.status === 429) {
            setNotice({
              tone: 'danger',
              title: t('emailChange.code.tooMany.title'),
              text: t('emailChange.code.tooMany.description'),
            });
          } else {
            setNotice(genericNotice);
          }
        },
      },
    );
  }

  return {
    step,
    email,
    emailError,
    notice,
    codeInvalid,
    codeResetKey,
    resendSecondsLeft,
    changedEmail,
    submitting: request.isPending || confirm.isPending,
    submitEmail({ email: typed }: { email: string }) {
      const value = typed.trim();
      if (!isValidEmail({ email: value })) {
        setEmailError(t('emailChange.errors.invalid'));
        return;
      }
      if (value.toLowerCase() === currentEmail.toLowerCase()) {
        setEmailError(t('emailChange.errors.same'));
        return;
      }
      setEmailError(undefined);
      send({ to: value, resend: false });
    },
    submitCode({ code }: { code: string }) {
      confirm.mutate(
        { data: { code } },
        {
          onSuccess: ({ email: changed }) => {
            setChangedEmail(changed);
            setStep('done');
            setNotice(undefined);
            void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
          },
          onError: (error) => {
            if (handleFrozen(error)) return;
            const errorBody = body(error);
            const code = apiErrorCode({ error });
            setCodeInvalid(false);
            if (code === 'REAUTH_REQUIRED') return reauth();
            if (code === 'INVALID_CODE') {
              setCodeInvalid(true);
              setNotice({
                tone: 'danger',
                title: t('emailChange.code.wrong.title'),
                text: t('emailChange.code.wrong.description', {
                  count: Number(errorBody.attemptsLeft ?? 0),
                }),
              });
            } else if (code === 'EMAIL_CHANGE_NOT_ALLOWED') {
              // A corrida com o Admin: a API decide ao aplicar a troca.
              setNotice({ tone: 'danger', text: t('emailChange.notAllowed') });
            } else if (code === 'EMAIL_CHANGE_TOO_SOON') {
              // Outra troca entrou antes: relê o /me e volta ao formulário com o limite.
              void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
              setNotice(undefined);
              setStep('form');
              setResendAt(null);
            } else if (code === 'CHALLENGE_EXPIRED') {
              setNotice({
                tone: 'danger',
                title: t('emailChange.code.expired.title'),
                text: t('emailChange.code.expired.description'),
              });
            } else if (code === 'CHALLENGE_LOCKED') {
              setNotice({
                tone: 'danger',
                title: t('emailChange.code.locked.title'),
                text: t('emailChange.code.locked.description'),
              });
            } else if (error instanceof ApiError && error.status === 429) {
              setNotice({
                tone: 'danger',
                title: t('emailChange.code.tooMany.title'),
                text: t('emailChange.code.tooMany.description'),
              });
            } else {
              setNotice(genericNotice);
            }
          },
        },
      );
    },
    resend() {
      if (email) send({ to: email, resend: true });
    },
    useOtherEmail() {
      setStep('form');
      setNotice(undefined);
      setCodeInvalid(false);
      setResendAt(null);
    },
  };
}
