import {
  Alert,
  Button,
  IconButton,
  Input,
  PageHeader,
  SegmentedControl,
  Spinner,
  Textarea,
  useToast,
} from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { useAreaPaths } from '../../../app/area';
import {
  getGiftsControllerListV1QueryKey,
  useGiftsControllerCreateV1,
  useGiftsControllerListV1,
  useGiftsControllerUpdateV1,
} from '../../../shared/api/generated/gifts/gifts';
import type { GiftResponse } from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import {
  lockedProps,
  useErrorMessage,
  useWriteLock,
  WriteLockReason,
} from '../../billing/lifecycle/blocked';
import { useActiveWedding, type Audience } from '../../guests/hooks/use-active-wedding';
import { ImageField } from '../../site-images/image-field';
import {
  draftFromGift,
  EMPTY_GIFT_DRAFT,
  giftCreateBody,
  giftUpdateBody,
  GIFT_DESCRIPTION_MAX,
  GIFT_SUGGESTIONS_MAX,
  GIFT_TITLE_MAX,
  validateGiftDraft,
  type GiftDraft,
  type GiftErrors,
  type GiftFieldError,
  type GiftKind,
} from './gift-draft';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

const LOCK_ID = 'kore-gift-form-locked';

/** Adicionar presente (`/app/presentes/novo`; G2 RN01 a RN05; molde do party-form-page). */
export function NewGiftPage() {
  const { weddingId, audience } = useActiveWedding();
  if (!weddingId) return null;
  return <GiftFormFrame weddingId={weddingId} audience={audience} gift={null} />;
}

/** Editar presente (`/app/presentes/:giftId/editar`); o tipo também muda aqui (RN01). */
export function EditGiftPage() {
  const { weddingId, audience } = useActiveWedding();
  const { giftId = '' } = useParams();
  if (!weddingId) return null;
  return <EditGiftLoader weddingId={weddingId} giftId={giftId} audience={audience} />;
}

function EditGiftLoader({
  weddingId,
  giftId,
  audience,
}: {
  weddingId: string;
  giftId: string;
  audience: Audience;
}) {
  const { t } = useTranslation('gifts');
  const gifts = useGiftsControllerListV1(weddingId);
  if (gifts.isError) return <LoadErrorNotice onRetry={() => void gifts.refetch()} />;
  if (!gifts.data) {
    return (
      <div className="kore-gift-form__loading">
        <Spinner label={t('list.loading')} />
      </div>
    );
  }
  const gift = gifts.data.data.find((item) => item.id === giftId);
  return <GiftFormFrame weddingId={weddingId} audience={audience} gift={gift ?? 'gone'} />;
}

/** A moldura da página: o voltar e o título; o formulário, ou o aviso do presente que sumiu. */
function GiftFormFrame({
  weddingId,
  audience,
  gift,
}: {
  weddingId: string;
  audience: Audience;
  gift: GiftResponse | 'gone' | null;
}) {
  const { t } = useTranslation('gifts');
  const area = useAreaPaths();
  return (
    <div className="kore-gift-form-page">
      <Link to={area.gifts} className="kore-gift-form__back">
        {t('form.back')}
      </Link>
      <PageHeader title={t(gift ? 'form.editTitle' : 'form.newTitle')} />
      {gift === 'gone' ? (
        <Alert tone="danger">{t(`form.errors.notFound.${audience}`)}</Alert>
      ) : (
        <GiftForm weddingId={weddingId} audience={audience} gift={gift} />
      )}
    </div>
  );
}

/** O 400 do servidor volta ao campo pelo caminho (`errors[].path`; Convenções). */
function serverErrors({ error }: { error: unknown }): GiftErrors | null {
  if (!(error instanceof ApiError) || error.status !== 400) return null;
  const body = error.body as { errors?: Array<{ path?: string; code?: string }> } | undefined;
  const found: GiftErrors = {};
  for (const item of body?.errors ?? []) {
    if (item.path === 'title') {
      found.title = item.code === 'IS_NOT_EMPTY' ? 'titleMissing' : 'titleTooLong';
    } else if (item.path === 'description') {
      found.description = 'descriptionTooLong';
    } else if (item.path === 'amountCents') {
      found.amount = item.code === 'IS_NOT_EMPTY' ? 'amountMissing' : 'amountRange';
    } else if (item.path === 'suggestedAmountsCents') {
      found.suggestions =
        item.code === 'ARRAY_MAX_SIZE'
          ? 'suggestionsTooMany'
          : item.code === 'ARRAY_UNIQUE'
            ? 'suggestionDuplicate'
            : item.code === 'ARRAY_MIN_SIZE'
              ? 'suggestionMissing'
              : 'amountRange';
    }
  }
  return Object.keys(found).length > 0 ? found : null;
}

function GiftForm({
  weddingId,
  audience,
  gift,
}: {
  weddingId: string;
  audience: Audience;
  gift: GiftResponse | null;
}) {
  const { t } = useTranslation('gifts');
  const { t: tSite } = useTranslation('site');
  const area = useAreaPaths();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const lock = useWriteLock();
  const create = useOneRequest(useGiftsControllerCreateV1());
  const update = useOneRequest(useGiftsControllerUpdateV1());
  const [draft, setDraft] = useState<GiftDraft>(() =>
    gift ? draftFromGift({ gift }) : EMPTY_GIFT_DRAFT,
  );
  const [errors, setErrors] = useState<GiftErrors>({});
  const saving = create.isPending || update.isPending;
  const text = (code: GiftFieldError) => {
    switch (code) {
      case 'titleMissing':
      case 'amountMissing':
      case 'amountRange':
      case 'suggestionMissing':
      case 'imageGone':
        return t(`form.errors.${code}.${audience}`);
      default:
        return t(`form.errors.${code}`);
    }
  };
  const clear = (...fields: string[]) =>
    setErrors((current) =>
      Object.fromEntries(Object.entries(current).filter(([key]) => !fields.includes(key))),
    );
  const fieldError = (field: string) => {
    const code = errors[field];
    return code ? { hint: text(code), hintTone: 'danger' as const } : {};
  };

  function onSaved({ created }: { created: boolean }) {
    void queryClient.invalidateQueries({ queryKey: getGiftsControllerListV1QueryKey(weddingId) });
    showToast({
      tone: 'success',
      message: t(created ? 'list.toasts.created' : 'list.toasts.saved'),
    });
    void navigate(area.gifts);
  }

  function onFailed(error: unknown) {
    // A foto foi apagada antes do Salvar (decisão 418): o erro fica no campo, e o resto, como está.
    if (apiErrorCode({ error }) === 'IMAGE_NOT_FOUND') {
      setErrors({ image: 'imageGone' });
      return;
    }
    const server = serverErrors({ error });
    if (server) {
      setErrors(server);
      return;
    }
    const code = apiErrorCode({ error });
    if (code === 'GIFT_NOT_FOUND') {
      showToast({ tone: 'danger', message: t(`form.errors.notFound.${audience}`) });
      void queryClient.invalidateQueries({ queryKey: getGiftsControllerListV1QueryKey(weddingId) });
      void navigate(area.gifts);
      return;
    }
    if (code === 'GIFT_LIMIT_REACHED') {
      showToast({ tone: 'danger', message: t(`list.limit.${audience}`) });
      return;
    }
    showToast({
      tone: 'danger',
      message:
        error instanceof ApiError ? errorMessage(error) : t(`form.errors.network.${audience}`),
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const local = validateGiftDraft({ draft });
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    if (gift) {
      update.mutate(
        { weddingId, giftId: gift.id, data: giftUpdateBody({ draft }) },
        { onSuccess: () => onSaved({ created: false }), onError: onFailed },
      );
    } else {
      create.mutate(
        { weddingId, data: giftCreateBody({ draft }) },
        { onSuccess: () => onSaved({ created: true }), onError: onFailed },
      );
    }
  }

  const setSuggestion = (index: number, value: string) => {
    clear(`suggestion.${index}`, 'suggestions');
    setDraft((current) => ({
      ...current,
      suggestions: current.suggestions.map((item, at) => (at === index ? value : item)),
    }));
  };
  const alt = draft.title.trim()
    ? t('list.imageAlt', { title: draft.title.trim() })
    : t('form.image');

  return (
    <form className="kore-gift-form" noValidate onSubmit={submit}>
      <SegmentedControl<GiftKind>
        label={t('form.kind')}
        className="kore-gift-form__kind"
        value={draft.kind}
        options={[
          { value: 'item', label: t('form.kinds.item') },
          { value: 'fund', label: t('form.kinds.fund') },
        ]}
        onChange={(kind) => {
          clear('amount', 'suggestions');
          setDraft((current) => ({ ...current, kind }));
        }}
      />

      <FormField label={t('form.title')} {...fieldError('title')}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            maxLength={GIFT_TITLE_MAX}
            placeholder={t(`form.titleExample.${draft.kind}`)}
            value={draft.title}
            onChange={(event) => {
              clear('title');
              setDraft((current) => ({ ...current, title: event.target.value }));
            }}
          />
        )}
      </FormField>

      <FormField
        label={t('form.description')}
        {...(errors.description
          ? fieldError('description')
          : {
              hint: tSite('section.counter', {
                count: draft.description.length,
                max: GIFT_DESCRIPTION_MAX,
              }),
            })}
      >
        {({ id, describedBy, invalid }) => (
          <Textarea
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            maxLength={GIFT_DESCRIPTION_MAX}
            value={draft.description}
            onChange={(event) => {
              clear('description');
              setDraft((current) => ({ ...current, description: event.target.value }));
            }}
          />
        )}
      </FormField>

      <ImageField
        weddingId={weddingId}
        audience={audience}
        label={t('form.image')}
        image={draft.image}
        alt={alt}
        {...(errors.image && { error: text(errors.image) })}
        onChange={(image) => {
          clear('image');
          setDraft((current) => ({ ...current, image }));
        }}
      />

      {draft.kind === 'item' ? (
        <FormField label={t('form.amount')} {...fieldError('amount')}>
          {({ id, describedBy, invalid }) => (
            <div className="kore-gift-form__money">
              <span className="kore-gift-form__currency" aria-hidden="true">
                R$
              </span>
              <Input
                id={id}
                aria-describedby={describedBy}
                invalid={invalid}
                inputMode="decimal"
                autoComplete="off"
                value={draft.amount}
                onChange={(event) => {
                  clear('amount');
                  setDraft((current) => ({ ...current, amount: event.target.value }));
                }}
              />
            </div>
          )}
        </FormField>
      ) : (
        <fieldset className="kore-gift-form__suggestions">
          <legend className="kore-gift-form__legend">{t('form.suggestions')}</legend>
          <p className="kore-gift-form__help">{t('form.suggestionsHelp')}</p>
          {errors.suggestions && (
            <p className="kore-gift-form__error" role="alert">
              {text(errors.suggestions)}
            </p>
          )}
          {draft.suggestions.map((value, index) => (
            <div key={index} className="kore-gift-form__suggestion">
              <FormField
                label={t('form.suggestionLabel', { n: index + 1 })}
                {...fieldError(`suggestion.${index}`)}
              >
                {({ id, describedBy, invalid }) => (
                  <div className="kore-gift-form__money">
                    <span className="kore-gift-form__currency" aria-hidden="true">
                      R$
                    </span>
                    <Input
                      id={id}
                      aria-describedby={describedBy}
                      invalid={invalid}
                      inputMode="decimal"
                      autoComplete="off"
                      value={value}
                      onChange={(event) => setSuggestion(index, event.target.value)}
                    />
                  </div>
                )}
              </FormField>
              <IconButton
                icon={<X />}
                label={t('form.removeSuggestion', { n: index + 1 })}
                disabled={draft.suggestions.length === 1}
                onClick={() => {
                  clear('suggestions', ...draft.suggestions.map((_, at) => `suggestion.${at}`));
                  setDraft((current) => ({
                    ...current,
                    suggestions: current.suggestions.filter((_, at) => at !== index),
                  }));
                }}
              />
            </div>
          ))}
          {draft.suggestions.length < GIFT_SUGGESTIONS_MAX && (
            <Button
              variant="secondary"
              className="kore-gift-form__add"
              onClick={() =>
                setDraft((current) => ({ ...current, suggestions: [...current.suggestions, ''] }))
              }
            >
              {t('form.addSuggestion')}
            </Button>
          )}
        </fieldset>
      )}

      <div className="kore-gift-form__actions">
        <Button
          type="submit"
          disabled={saving}
          aria-busy={saving || undefined}
          {...lockedProps({ locked: lock.locked, id: LOCK_ID })}
        >
          {t('form.save')}
        </Button>
        <Button variant="secondary" onClick={() => void navigate(area.gifts)}>
          {t('form.cancel')}
        </Button>
      </div>
      <WriteLockReason id={LOCK_ID} className="kore-gift-form__help" />
    </form>
  );
}
