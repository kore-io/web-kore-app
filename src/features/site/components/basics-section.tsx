import { DateField, Input, Select, Switch, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAreaPaths } from '../../../app/area';
import { getMeControllerMeV1QueryKey } from '../../../shared/api/generated/me/me';
import type { SiteEditorResponse } from '../../../shared/api/generated/model';
import {
  getSiteControllerGetV1QueryKey,
  useSiteControllerPatchV1,
} from '../../../shared/api/generated/site/site';
import {
  dashboardControllerGetV1,
  getDashboardControllerGetV1QueryKey,
} from '../../../shared/api/generated/rsvp/rsvp';
import { useWeddingsControllerSlugAvailabilityV1 } from '../../../shared/api/generated/weddings/weddings';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { BRAZIL_STATES } from '../../../shared/brazil-states';
import { FormField } from '../../../shared/components/form-field';
import { useDebouncedValue } from '../../../shared/hooks/use-debounced-value';
import type { Audience } from '../../guests/hooks/use-active-wedding';
import {
  draftFromSite,
  isDirty,
  serverBasicsErrors,
  slugFormatError,
  toPatchBody,
  validateBasics,
  type BasicsDraft,
  type BasicsErrors,
  type BasicsField,
} from '../basics-draft';
import { shortDate } from '../../../shared/date-texts';
import { useSectionForm } from '../section-form';
import { ImageField } from '../../site-images/image-field';
import { timezoneLabelKey } from '../timezones';
import { useErrorMessage } from '../../billing/lifecycle/blocked';

/** A mesma pausa do Cadastro antes de conferir o endereço (RN06). */
const SLUG_CHECK_DELAY_MS = 400;
const NAME_MAX = 80;

type SlugConflict = { reason: 'taken' | 'reserved'; slug: string; suggestion: string | null };

/** Dados básicos (RN02 a RN09). */
export function BasicsSection({
  weddingId,
  site,
  audience,
  onRsvpDeadlineCleared,
}: {
  weddingId: string;
  site: SiteEditorResponse;
  audience: Audience;
  /** A data nova apagou o prazo do RSVP que já tinha passado (B10): o Editor avisa (D13). */
  onRsvpDeadlineCleared?: (deadline: string) => void;
}) {
  const { t } = useTranslation('site');
  const area = useAreaPaths();
  const { t: tGuests } = useTranslation('guests');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const patch = useSiteControllerPatchV1();
  const [original, setOriginal] = useState(() => draftFromSite(site));
  const [draft, setDraft] = useState(original);
  const [errors, setErrors] = useState<BasicsErrors>({});
  const [conflict, setConflict] = useState<SlugConflict | null>(null);

  const published = site.publishedAt !== null;
  const slugEditable = site.editable.slug && !published;
  const slugChanged = draft.slug !== original.slug;
  const slugShapeError = slugEditable ? slugFormatError(draft.slug) : null;
  const checkedSlug = useDebouncedValue({ value: draft.slug, delayMs: SLUG_CHECK_DELAY_MS });
  const availability = useWeddingsControllerSlugAvailabilityV1(
    { slug: checkedSlug, weddingId },
    {
      query: {
        enabled: slugEditable && slugChanged && slugFormatError(checkedSlug) === null,
        retry: false,
      },
    },
  );
  const checked = availability.data?.slug === draft.slug ? availability.data : undefined;
  const slugConflict: SlugConflict | null =
    conflict?.slug === draft.slug
      ? conflict
      : checked && !checked.available && checked.reason !== 'invalid_format'
        ? { reason: checked.reason ?? 'taken', slug: checked.slug, suggestion: checked.suggestion }
        : null;
  const slugOk =
    !slugEditable || !slugChanged || (slugShapeError === null && checked?.available === true);

  const dirty = isDirty({ draft, original });
  useSectionForm({
    dirty,
    canSave: slugOk,
    save: async () => {
      const local = validateBasics(draft, { slugEditable, published });
      setErrors(local);
      if (Object.keys(local).length > 0) return false;
      try {
        const body = toPatchBody({ draft, original, partnerIds: site.partners.map((p) => p.id) });
        const { rsvpDeadlineCleared, ...saved } = await patch.mutateAsync({
          weddingId,
          data: body,
        });
        queryClient.setQueryData(getSiteControllerGetV1QueryKey(weddingId), saved);
        // Os nomes do casal aparecem na Topbar, que lê o /me.
        void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
        // A data nova pode reabrir o site de depois da festa e apagar o prazo do RSVP (B10):
        // o Dashboard e o site relêem o que mudou.
        if (body.eventDate !== undefined) {
          void queryClient.invalidateQueries({
            queryKey: getDashboardControllerGetV1QueryKey(weddingId),
          });
          void queryClient.invalidateQueries({
            queryKey: getSiteControllerGetV1QueryKey(weddingId),
          });
        }
        if (rsvpDeadlineCleared) onRsvpDeadlineCleared?.(rsvpDeadlineCleared);
        const next = draftFromSite(saved);
        setOriginal(next);
        setDraft(next);
        showToast({ tone: 'success', message: t('saved') });
        return true;
      } catch (error) {
        handleError(error);
        return false;
      }
    },
  });

  function handleError(error: unknown) {
    const code = apiErrorCode({ error });
    // Publicado, a data nova deixa a saída do ar fora da faixa (Publicação RN11): o campo
    // diz até quando o site fica no ar, com a data do Dashboard (decisão 228(1)).
    if (code === 'END_DATE_OUT_OF_RANGE') {
      void dashboardControllerGetV1(weddingId)
        .then(({ site: dashboardSite }) => {
          if (!dashboardSite.endDate) throw new Error('sem a data de saída do ar');
          setErrors({
            eventDate: {
              code: 'EVENT_DATE_AFTER_END_DATE',
              params: { limit: shortDate(dashboardSite.endDate) },
            },
          });
        })
        .catch(() =>
          showToast({
            tone: 'danger',
            message: errorMessage(),
          }),
        );
      return;
    }
    if (error instanceof ApiError && error.status === 400) {
      const body = error.body as {
        errors?: { path: string; code: string; params: Record<string, unknown> }[];
      };
      const fields = serverBasicsErrors(body.errors ?? []);
      if (Object.keys(fields).length > 0) {
        setErrors(fields);
        return;
      }
    }
    if (code === 'SLUG_UNAVAILABLE' && error instanceof ApiError) {
      const body = error.body as { reason?: 'taken' | 'reserved'; suggestion?: string | null };
      setConflict({
        reason: body.reason ?? 'taken',
        slug: draft.slug,
        suggestion: body.suggestion ?? null,
      });
      return;
    }
    // Corrida: o papel mudou ou o site foi publicado enquanto se editava (RN04, RN05). O
    // Editor recarrega, e a seção volta com os campos no estado novo (sugestão do Crivo).
    if (code === 'FIELD_NOT_ALLOWED' || code === 'SLUG_LOCKED') {
      void queryClient.invalidateQueries({ queryKey: getSiteControllerGetV1QueryKey(weddingId) });
    }
    showToast({
      tone: 'danger',
      message: errorMessage(error),
    });
  }

  function set<K extends keyof BasicsDraft>(key: K, value: BasicsDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  const errorText = (field: BasicsField) =>
    basicsErrorText({ t, tGuests, error: errors[field], audience });
  const tz = timezoneLabelKey(draft.state || null);
  const identityHint = { hint: t('basics.identityLocked'), hintTone: 'neutral' as const };

  return (
    <div className="kore-site-basics">
      <div className="kore-site-basics__row">
        {site.partners.map((partner, index) => {
          const field: BasicsField = index === 0 ? 'name0' : 'name1';
          const label =
            partner.title === 'bride'
              ? t('basics.bride')
              : partner.title === 'groom'
                ? t('basics.groom')
                : t('basics.name');
          return (
            <FormField key={partner.id} label={label} hint={errorText(field)} hintTone="danger">
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  invalid={invalid}
                  maxLength={NAME_MAX}
                  disabled={!site.editable.names}
                  value={draft.names[index] ?? ''}
                  onChange={(event) =>
                    set(
                      'names',
                      draft.names.map((name, i) => (i === index ? event.target.value : name)),
                    )
                  }
                />
              )}
            </FormField>
          );
        })}
      </div>

      <FormField
        label={t('basics.eventDate')}
        {...(errorText('eventDate')
          ? {
              hint:
                errors.eventDate?.code === 'EVENT_DATE_AFTER_END_DATE' ? (
                  <>
                    {errorText('eventDate')}{' '}
                    <Link to={area.billingEndDate} className="kore-site-section__link">
                      {t('basics.errors.endDateLink')}
                    </Link>
                  </>
                ) : (
                  errorText('eventDate')
                ),
              hintTone: 'danger' as const,
            }
          : site.editable.eventDate
            ? { hint: t(`basics.eventDateHelp.${audience}`), hintTone: 'neutral' as const }
            : identityHint)}
      >
        {({ id, describedBy, invalid }) => (
          <DateField
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            disabled={!site.editable.eventDate}
            value={draft.eventDate}
            onChange={(event) => set('eventDate', event.target.value)}
          />
        )}
      </FormField>

      <div className="kore-site-basics__row kore-site-basics__row--city">
        <FormField label={t('basics.city')} hint={errorText('city')} hintTone="danger">
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              maxLength={NAME_MAX}
              value={draft.city}
              onChange={(event) => set('city', event.target.value)}
            />
          )}
        </FormField>
        <FormField
          label={t('basics.state')}
          {...(errors.state
            ? { hint: errorText('state'), hintTone: 'danger' as const }
            : !site.editable.state
              ? identityHint
              : {})}
        >
          {({ id, describedBy, invalid }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              disabled={!site.editable.state}
              value={draft.state}
              onChange={(event) => set('state', event.target.value)}
            >
              {draft.state === '' && <option value="" />}
              {BRAZIL_STATES.map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      </div>

      <FormField label={t('basics.timezone')} hint={t('basics.timezoneHelp')}>
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            disabled
            value={tz ? t(`basics.timezones.${tz}`) : ''}
            readOnly
          />
        )}
      </FormField>

      <FormField label={t('basics.slug')} {...slugHint()}>
        {({ id, describedBy, invalid }) =>
          slugEditable ? (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              autoCapitalize="none"
              spellCheck={false}
              value={draft.slug}
              onChange={(event) => {
                setErrors((current) => {
                  const next = { ...current };
                  delete next.slug;
                  return next;
                });
                set('slug', event.target.value.trim().toLowerCase());
              }}
            />
          ) : (
            <Input
              id={id}
              aria-describedby={describedBy}
              disabled
              readOnly
              value={t('address', { slug: draft.slug })}
            />
          )
        }
      </FormField>

      <FormField label={t('basics.whatsapp')} hint={errorText('whatsapp')} hintTone="danger">
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="tel"
            aria-describedby={describedBy}
            invalid={invalid}
            value={draft.whatsapp}
            onChange={(event) => set('whatsapp', event.target.value)}
          />
        )}
      </FormField>
      <FormField
        label={t('basics.email')}
        hint={errorText('email') ?? t('basics.contactHelp')}
        hintTone={errors.email ? 'danger' : 'neutral'}
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="email"
            aria-describedby={describedBy}
            invalid={invalid}
            maxLength={254}
            value={draft.email}
            onChange={(event) => set('email', event.target.value)}
          />
        )}
      </FormField>

      <ImageField
        weddingId={weddingId}
        audience={audience}
        label={t('basics.cover')}
        help={t('basics.coverHelp')}
        image={draft.cover}
        alt={site.partners.map((partner) => partner.name.split(' ')[0]).join(' & ')}
        onChange={(cover) => set('cover', cover)}
      />

      {site.plannerCredit && (
        <PlannerCreditField
          credit={site.plannerCredit}
          audience={audience}
          checked={draft.showPlannerCredit}
          onChange={(show) => set('showPlannerCredit', show)}
        />
      )}
    </div>
  );

  function slugHint() {
    if (published) return { hint: t('basics.slugPublishedHelp'), hintTone: 'neutral' as const };
    if (!slugEditable) return identityHint;
    if (errors.slug) return { hint: errorText('slug'), hintTone: 'danger' as const };
    if (slugChanged && slugShapeError) {
      return {
        hint: basicsErrorText({
          t,
          tGuests,
          error: { code: slugShapeError, params: {} },
          audience,
        }),
        hintTone: 'danger' as const,
      };
    }
    if (slugConflict) {
      const suggestion = slugConflict.suggestion;
      return {
        hint: (
          <>
            {suggestion
              ? t(slugConflict.reason === 'reserved' ? 'basics.slugReserved' : 'basics.slugTaken', {
                  suggestion,
                })
              : basicsErrorText({
                  t,
                  tGuests,
                  error: { code: 'SLUG_FORMAT', params: {} },
                  audience,
                })}
            {suggestion && (
              <>
                {' '}
                <button
                  type="button"
                  className="kore-site-basics__suggestion"
                  onClick={() => set('slug', suggestion)}
                >
                  {t('basics.useSuggestion', { suggestion })}
                </button>
              </>
            )}
          </>
        ),
        hintTone: 'danger' as const,
      };
    }
    return { hint: t('basics.slugDraftHelp'), hintTone: 'neutral' as const };
  }
}

/** O texto de um erro dos Dados básicos, pelo código e pelo perfil (RN03 e RN06). */
export function basicsErrorText({
  t,
  tGuests,
  error,
  audience,
}: {
  t: TFunction<'site'>;
  tGuests: TFunction<'guests'>;
  error: { code: string; params: Record<string, unknown> } | undefined;
  audience: Audience;
}): string | undefined {
  if (!error) return undefined;
  const n = (error.params as { n?: number }).n ?? 0;
  switch (error.code) {
    case 'NAME_MISSING':
      return t(`basics.errors.nameMissing.${audience}`);
    case 'CITY_MISSING':
      return t(`basics.errors.cityMissing.${audience}`);
    case 'STATE_MISSING':
      return t(`basics.errors.stateMissing.${audience}`);
    case 'EMAIL_INVALID':
      return t(`basics.errors.emailInvalid.${audience}`);
    case 'SLUG_MISSING':
      return t(`basics.errors.slugMissing.${audience}`);
    // Impessoais: valem para os dois perfis (decisões 219 e 228(1)).
    case 'EVENT_DATE_REQUIRED_WHEN_PUBLISHED':
      return t('basics.errors.eventDateRequiredWhenPublished');
    case 'EVENT_DATE_AFTER_END_DATE':
      return t('basics.errors.eventDateAfterEndDate', {
        limit: (error.params as { limit?: string }).limit ?? '',
      });
    case 'SLUG_FORMAT':
      return t(`basics.errors.slugFormat.${audience}`);
    // O WhatsApp usa os textos do telefone de Grupos e convidados (RN03; 189(4)).
    case 'PHONE_TOO_SHORT':
    case 'PHONE_TOO_LONG':
      return tGuests(`importSheet.rowErrors.${error.code}.${audience}`, { n });
    case 'PHONE_INVALID':
      return tGuests('importSheet.rowErrors.PHONE_INVALID', { n });
    default:
      return undefined;
  }
}

/**
 * A assinatura da assessoria (Assinatura RN05 e RN06; penpot-f6 B1), no fim de Dados
 * básicos, só quando o casamento tem cerimonialista colaboradora (`plannerCredit` não nulo):
 * o Switch, que grava com o Salvar da seção, e o apoio com o nome como sai no rodapé. Só o
 * dono muda: quem colabora vê o Switch desabilitado com o motivo. Ocultada pelo Kore, o
 * Switch dá lugar ao aviso.
 */
function PlannerCreditField({
  credit,
  audience,
  checked,
  onChange,
}: {
  credit: NonNullable<SiteEditorResponse['plannerCredit']>;
  audience: Audience;
  checked: boolean;
  onChange: (show: boolean) => void;
}) {
  const { t } = useTranslation('site');
  const id = useId();
  if (credit.hiddenByKore) {
    return (
      <p className="kore-site-basics__credit-note">
        {t(`basics.plannerCredit.hidden.${audience}`)}
      </p>
    );
  }
  // Quem colabora lê só o motivo (Penpot, B1); o dono, o nome como sai no rodapé.
  const help = !credit.canChange
    ? [t('basics.plannerCredit.ownerOnly')]
    : credit.name !== null
      ? [t('basics.plannerCredit.help', { name: credit.name })]
      : [];
  return (
    <div className="kore-site-basics__credit">
      <Switch
        checked={checked}
        disabled={!credit.canChange}
        {...(help.length > 0 && {
          'aria-describedby': help.map((_, index) => `${id}-${index}`).join(' '),
        })}
        onChange={(event) => onChange(event.target.checked)}
      >
        {t('basics.plannerCredit.label')}
      </Switch>
      {help.map((line, index) => (
        <p key={line} id={`${id}-${index}`} className="kore-site-basics__credit-help">
          {line}
        </p>
      ))}
    </div>
  );
}
