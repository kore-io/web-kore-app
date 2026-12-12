import { shownName } from '../../../shared/deleted-account';
import { Alert, Button, Dialog, Textarea, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getAdminWeddingsControllerDetailV1QueryKey,
  getAdminWeddingsControllerListV1QueryKey,
  useAdminReferrersReadControllerListV1,
  useAdminWeddingsControllerReferrerV1,
} from '../../../shared/api/generated/admin/admin';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { Combobox } from '../../../shared/components/combobox';
import { FormField } from '../../../shared/components/form-field';
import { useDebouncedValue } from '../../../shared/hooks/use-debounced-value';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { shortDay } from './wedding-texts';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

const SEARCH_MIN = 2;
const SEARCH_MAX = 100;
const SEARCH_DELAY_MS = 300;
const REASON_MIN = 10;
const REASON_MAX = 500;
/** A opção "Sem indicador", que não é de ninguém. */
const NONE = 'none';

interface Choice {
  id: string;
  name: string;
}

/**
 * Reatribuir o indicador (Backoffice - acesso RN07; Voz, página 07; decisões 256(3), 316(11)(a)
 * e 395(4)): só o Admin, antes da publicação paga. Escolhe outro indicador ativo ou nenhum, com
 * o motivo, que fica no log.
 */
export function ReassignDialog({
  weddingId,
  coupleNames,
  currentId,
  returnFocusRef,
  onClose,
}: {
  weddingId: string;
  coupleNames: string;
  /** O indicador de agora; nulo sem ele. */
  currentId: string | null;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const formId = useId();
  const [chosen, setChosen] = useState<Choice | null>(null);
  const [reason, setReason] = useState('');
  const [refused, setRefused] = useState<'notActive' | 'self' | null>(null);

  function finish() {
    void queryClient.invalidateQueries({
      queryKey: getAdminWeddingsControllerDetailV1QueryKey(weddingId),
    });
    void queryClient.invalidateQueries({ queryKey: getAdminWeddingsControllerListV1QueryKey() });
    onClose();
  }
  const reassign = useOneRequest(
    useAdminWeddingsControllerReferrerV1({
      mutation: {
        onSuccess: () => {
          showToast({ tone: 'success', message: t('wedding.reassign.done') });
          finish();
        },
        onError: (error: unknown) => {
          const code = apiErrorCode({ error });
          // A recusa do indicador escolhido fica no campo, para escolher outro.
          if (code === 'REFERRER_NOT_ACTIVE') return setRefused('notActive');
          if (code === 'SELF_REFERRAL') return setRefused('self');
          // Pagaram ou geraram um pagamento nesse meio-tempo: o botão passa a dizer por quê.
          if (code === 'ALREADY_PAID' || code === 'PAYMENT_PENDING') {
            const paidAt = (error as ApiError<{ paidAt?: string }>).body.paidAt;
            showToast({
              tone: 'danger',
              message: paidAt
                ? t('wedding.reassign.paid', { date: shortDay({ at: paidAt, now: new Date() }) })
                : t('wedding.reassign.pending'),
            });
            return finish();
          }
          showError();
          if (error instanceof ApiError && error.status === 404) finish();
        },
      },
    }),
  );

  const short = reason.trim().length < REASON_MIN;
  const same = chosen === null || (chosen.id === NONE ? null : chosen.id) === currentId;
  const disabled = short || same || reassign.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !chosen) return;
    reassign.mutate({
      id: weddingId,
      data: { referrerId: chosen.id === NONE ? null : chosen.id, reason: reason.trim() },
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !reassign.isPending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      className="kore-admin-reassign"
      title={t('wedding.reassign.title', { couple: coupleNames })}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={reassign.isPending} onClick={onClose}>
            {t('weddings.reason.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={disabled}
            aria-busy={reassign.isPending || undefined}
          >
            {t('wedding.reassign.confirm')}
          </Button>
        </>
      }
    >
      <form id={formId} className="kore-admin-reassign__form" noValidate onSubmit={submit}>
        <ReferrerField
          chosen={chosen}
          error={refused ? t(`wedding.reassign.${refused}`) : undefined}
          onChoose={(choice) => {
            setChosen(choice);
            setRefused(null);
          }}
        />
        <FormField label={t('weddings.reason.label')} hint={t('weddings.reason.hint')}>
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              rows={3}
              required
              value={reason}
              maxLength={REASON_MAX}
              onChange={(event) => setReason(event.target.value)}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            />
          )}
        </FormField>
        <Alert tone="info">{t('wedding.reassign.notice')}</Alert>
      </form>
    </Dialog>
  );
}

/**
 * O Novo indicador: a busca do filtro Indicador, só entre os ativos, com "Sem indicador" sempre
 * na lista (395(4)).
 */
function ReferrerField({
  chosen,
  error,
  onChoose,
}: {
  chosen: Choice | null;
  /** Por que a API recusou o escolhido. */
  error: string | undefined;
  onChoose: (choice: Choice | null) => void;
}) {
  const { t } = useTranslation('admin');
  const { t: tAccess } = useTranslation('access');
  const [draft, setDraft] = useState<string | null>(null);
  const query = (draft ?? '').trim();
  const debounced = useDebouncedValue({ value: query, delayMs: SEARCH_DELAY_MS });
  const search = useAdminReferrersReadControllerListV1(
    { q: debounced, status: 'active' },
    { query: { enabled: debounced.length >= SEARCH_MIN } },
  );
  // As opções só valem para o texto de agora.
  const found = query.length >= SEARCH_MIN && query === debounced ? search.data : undefined;
  const failed = query === debounced && search.isError;
  const searching = query.length >= SEARCH_MIN && !found && !failed;
  const message =
    query.length < SEARCH_MIN
      ? t('weddings.referrer.hint')
      : failed
        ? `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`
        : found?.total === 0
          ? t('weddings.referrer.noResults', { query })
          : found && found.total > found.items.length
            ? t('weddings.referrer.cut', { shown: found.items.length, total: found.total })
            : undefined;

  return (
    <FormField
      label={t('wedding.reassign.field')}
      {...(error !== undefined && { hint: error, hintTone: 'danger' as const })}
    >
      {({ id }) => (
        <Combobox
          id={id}
          listLabel={t('wedding.reassign.field')}
          maxLength={SEARCH_MAX}
          value={draft ?? chosen?.name ?? ''}
          onValueChange={(value) => {
            setDraft(value);
            if (value === '') onChoose(null);
          }}
          options={[
            { id: NONE, label: t('wedding.reassign.none') },
            ...(found?.items ?? []).map((referrer) => ({
              id: referrer.id,
              label: shownName(referrer),
              description: referrer.email ?? '',
            })),
          ]}
          selectedId={chosen?.id}
          onSelect={({ id: choiceId, label }) => {
            setDraft(null);
            onChoose({ id: choiceId, name: label });
          }}
          onDismiss={() => setDraft(null)}
          {...(message !== undefined && { message })}
          announcement={
            searching
              ? t('weddings.referrer.loading')
              : (message ?? t('weddings.referrer.count', { count: found?.total ?? 0 }))
          }
        />
      )}
    </FormField>
  );
}
