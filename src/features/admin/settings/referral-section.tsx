import { Button, Dialog, Input, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getAdminSettingsControllerReadV1QueryKey,
  useAdminSettingsControllerUpdateReferralV1,
} from '../../../shared/api/generated/admin/admin';
import type {
  AdminSettingsResponse,
  ReferralSettingsBody,
  ReferralSettingsResponse,
} from '../../../shared/api/generated/model';
import { ApiError } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { Panel } from '../../../shared/components/panel';
import { dayAndTimeIn, numericDate } from '../../../shared/date-texts';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { isReauthRequired } from '../../access/reauth';
import { useAdminReauth } from '../layout/use-admin-reauth';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { BRASILIA } from '../wedding/wedding-texts';
import {
  bareReferralValue,
  changedFields,
  formatReferralValue,
  parseReferralValue,
  rangeError,
  REFERRAL_FIELDS,
  type ReferralField,
  type ReferralFieldError,
} from './referral-fields';

type Drafts = Partial<Record<ReferralField, string>>;
type Errors = Partial<Record<ReferralField, ReferralFieldError>>;

const NUMERIC: Record<ReferralField, 'numeric' | 'decimal'> = {
  defaultRatePercent: 'numeric',
  referralDiscountPercent: 'numeric',
  commissionHoldDays: 'numeric',
  payoutMinCents: 'decimal',
};

function bodyOf(referral: ReferralSettingsResponse): ReferralSettingsBody {
  return {
    defaultRatePercent: referral.defaultRatePercent,
    referralDiscountPercent: referral.referralDiscountPercent,
    commissionHoldDays: referral.commissionHoldDays,
    payoutMinCents: referral.payoutMinCents,
  };
}

/** Os campos que a API recusou no `422`, cada um com o texto do próprio campo. */
function refusedFields({ error, sent }: { error: unknown; sent: ReferralSettingsBody }): Errors {
  if (!(error instanceof ApiError) || error.status !== 422) return {};
  const { errors = [] } = error.body as { errors?: { path: string }[] };
  const refused: Errors = {};
  for (const field of REFERRAL_FIELDS) {
    if (errors.some((item) => item.path === field)) {
      refused[field] = rangeError({ field, value: sent[field] });
    }
  }
  return refused;
}

/**
 * A Indicação, editável (Backoffice - cobrança RN10; Voz, Backoffice, páginas 21 e 22; decisões
 * 75, 78, 269 e 425): quatro campos, a confirmação com o antes e o depois e quem mudou por
 * último. O `PUT` pede sessão recente.
 */
export function ReferralSection({ referral }: { referral: ReferralSettingsResponse }) {
  const { t } = useTranslation('admin');
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const reauth = useAdminReauth();
  // Só o que a pessoa mexeu: o resto acompanha o que a API manda.
  const [drafts, setDrafts] = useState<Drafts>({});
  const [left, setLeft] = useState<Partial<Record<ReferralField, boolean>>>({});
  const [refused, setRefused] = useState<Errors>({});
  const [confirming, setConfirming] = useState<ReferralSettingsBody | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const returnRef = useRef<HTMLElement>(null);

  const current = bodyOf(referral);
  const next = { ...current };
  const invalid: Errors = {};
  for (const field of REFERRAL_FIELDS) {
    const draft = drafts[field];
    if (draft === undefined) continue;
    const parsed = parseReferralValue({ field, text: draft });
    if ('error' in parsed) invalid[field] = parsed.error;
    else next[field] = parsed.value;
  }
  const valid = Object.keys(invalid).length === 0;
  const changed = changedFields({ current, next });

  const format = (field: ReferralField, value: number) =>
    formatReferralValue({
      field,
      value,
      days: (count) => t('settings.referral.days', { count }),
    });

  const lock = useRequestLock();
  const save = useAdminSettingsControllerUpdateReferralV1({
    mutation: {
      onSettled: () => lock.release(),
      onSuccess: (response) => {
        const key = getAdminSettingsControllerReadV1QueryKey();
        queryClient.setQueryData<AdminSettingsResponse>(key, (old) =>
          old ? { ...old, referral: response.referral } : old,
        );
        void queryClient.invalidateQueries({ queryKey: key });
        // O Salvar volta desabilitado: o foco vai ao formulário.
        returnRef.current = formRef.current;
        setDrafts({});
        setLeft({});
        setConfirming(null);
        showToast({ tone: 'success', message: t('settings.referral.saved') });
      },
      onError: (error: unknown, { data }) => {
        if (isReauthRequired({ error })) return reauth();
        const fields = refusedFields({ error, sent: data });
        if (Object.keys(fields).length === 0) return showError();
        setRefused(fields);
        setConfirming(null);
      },
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || changed.length === 0) return;
    returnRef.current = submitRef.current;
    setConfirming(next);
  }

  function type(field: ReferralField, text: string) {
    setDrafts((old) => ({ ...old, [field]: text }));
    setRefused((old) => ({ ...old, [field]: undefined }));
  }

  /**
   * Em foco, só o número, já selecionado: quem digita o troca. O valor entra no próprio campo
   * antes da seleção, senão o redesenho a desfaz e o que se digita vai para o fim ("3045").
   */
  function enter(field: ReferralField, input: HTMLInputElement) {
    if (invalid[field]) return;
    const bare = bareReferralValue({ field, value: next[field] });
    input.value = bare;
    input.select();
    type(field, bare);
  }

  /** Fora do foco, o valor com a unidade; sem mudança, o campo volta a acompanhar a API. */
  function leave(field: ReferralField) {
    setLeft((old) => ({ ...old, [field]: true }));
    if (invalid[field]) return;
    setDrafts((old) => ({
      ...old,
      [field]: next[field] === current[field] ? undefined : format(field, next[field]),
    }));
  }

  return (
    <Panel title={t('settings.referral.title')} gap="md">
      <p className="kore-admin-settings__support">{t('settings.referral.description')}</p>
      <form
        ref={formRef}
        tabIndex={-1}
        className="kore-admin-settings__form"
        aria-label={t('settings.referral.title')}
        noValidate
        onSubmit={submit}
      >
        <div className="kore-admin-settings__fields">
          {REFERRAL_FIELDS.map((field) => {
            const error = refused[field] ?? (left[field] ? invalid[field] : undefined);
            return (
              <FormField
                key={field}
                label={t(`settings.referral.fields.${field}`)}
                {...(error && {
                  hint: t(`settings.referral.errors.${error}`),
                  hintTone: 'danger' as const,
                })}
              >
                {({ id, describedBy, invalid: marked }) => (
                  <Input
                    id={id}
                    inputMode={NUMERIC[field]}
                    autoComplete="off"
                    invalid={marked}
                    value={drafts[field] ?? format(field, current[field])}
                    readOnly={save.isPending}
                    onChange={(event) => type(field, event.target.value)}
                    onFocus={(event) => enter(field, event.target)}
                    onBlur={() => leave(field)}
                    {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
                  />
                )}
              </FormField>
            );
          })}
        </div>
        <LastChange referral={referral} />
        <Button
          ref={submitRef}
          type="submit"
          className="kore-admin-settings__save"
          disabled={!valid || changed.length === 0}
        >
          {t('settings.referral.save')}
        </Button>
      </form>
      {confirming && (
        <ConfirmDialog
          changes={changedFields({ current, next: confirming }).map((field) => ({
            field,
            text: t('settings.referral.confirm.change', {
              label: t(`settings.referral.fields.${field}`),
              before: format(field, current[field]),
              after: format(field, confirming[field]),
            }),
          }))}
          pending={save.isPending}
          returnFocusRef={returnRef}
          onClose={() => setConfirming(null)}
          onConfirm={() => lock.run(() => save.mutate({ data: confirming }))}
        />
      )}
    </Panel>
  );
}

/** "Última mudança em 26/09/2026 por Renata Lima" (425(6)); sem quem, sem a linha. */
function LastChange({ referral }: { referral: ReferralSettingsResponse }) {
  const { t } = useTranslation('admin');
  const { updatedAt, updatedBy } = referral;
  if (!updatedBy) return null;
  const date = numericDate(dayAndTimeIn({ at: updatedAt, timezone: BRASILIA }).day);
  return (
    <p className="kore-admin-settings__meta">
      {updatedBy.name
        ? t('settings.referral.lastChangeBy', { date, name: updatedBy.name })
        : t('settings.referral.lastChange', { date })}
    </p>
  );
}

function ConfirmDialog({
  changes,
  pending,
  returnFocusRef,
  onClose,
  onConfirm,
}: {
  changes: { field: ReferralField; text: string }[];
  pending: boolean;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation('admin');
  const listId = useId();
  // O repasse mínimo não vem do pagamento: tem a frase dele (425(5)).
  const payments = changes.some(({ field }) => field !== 'payoutMinCents');
  const payoutMin = changes.some(({ field }) => field === 'payoutMinCents');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={t('settings.referral.confirm.title')}
      aria-describedby={listId}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            {t('weddings.reason.cancel')}
          </Button>
          <Button
            type="button"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={onConfirm}
          >
            {t('settings.referral.confirm.action')}
          </Button>
        </>
      }
    >
      <div id={listId} className="kore-admin-settings__confirm">
        <ul className="kore-admin-settings__changes">
          {changes.map(({ field, text }) => (
            <li key={field}>{text}</li>
          ))}
        </ul>
        <div>
          {payments && <p>{t('settings.referral.confirm.payments')}</p>}
          {payoutMin && <p>{t('settings.referral.confirm.payoutMin')}</p>}
        </div>
      </div>
    </Dialog>
  );
}
