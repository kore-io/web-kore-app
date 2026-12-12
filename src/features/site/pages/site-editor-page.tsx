import { Alert, Button, Dialog, PageHeader, Select, Spinner, Tab, Tabs } from '@kore-io/design';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useBlocker, useNavigate, useParams } from 'react-router';
import type { SiteEditorAppearanceResponse } from '../../../shared/api/generated/model';
import { usePixKeyControllerReadV1 } from '../../../shared/api/generated/gifts/gifts';
import { useSiteControllerGetV1 } from '../../../shared/api/generated/site/site';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useActiveWedding, type Audience } from '../../guests/hooks/use-active-wedding';
import { AppearanceSection } from '../components/appearance-section';
import { BasicsSection } from '../components/basics-section';
import {
  CeremonySection,
  CountdownSection,
  DressCodeSection,
  FaqSection,
  LodgingSection,
} from '../sections/section-forms';
import { GiftsSection } from '../sections/gifts-section';
import { SongQuestionSection } from '../sections/song-question-section';
import { StorySection } from '../sections/story-section';
import { ThankYouSection } from '../sections/thank-you-section';
import { useOpenPreview } from '../preview/use-open-preview';
import { SitePreview } from '../components/site-preview';
import { PreviewAppearanceProvider } from '../preview-appearance';
import { SectionFormProvider, type SectionForm } from '../section-form';
import {
  EDITOR_SECTIONS,
  FIRST_SECTION_SLUG,
  sectionBySlug,
  sectionState,
  type SectionKey,
} from '../sections';
import { savedAtText, siteStatus } from '../site-texts';
import { shortDate } from '../../../shared/date-texts';
import { useAreaPaths } from '../../../app/area';
import { giftKeyState } from '../../gifts/list/gift-key-state';
import { canOpenPublish, publishWaitsCouple } from '../../billing/publish/publish-entry';
import { lockedProps, useWriteLock, WriteLockReason } from '../../billing/lifecycle/blocked';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';

type MobileTab = 'sections' | 'edit' | 'preview';

/** Site › Editor (Dados básicos RN01, RN10, RN11; decisão 214). */
export function SiteEditorPage() {
  const area = useAreaPaths();
  const { weddingId, audience } = useActiveWedding();
  const { section: slug } = useParams();
  const section = sectionBySlug(slug);
  if (!section) return <Navigate to={area.siteSection({ section: FIRST_SECTION_SLUG })} replace />;
  if (!weddingId) return null;
  return <SiteEditor weddingId={weddingId} sectionKey={section.key} audience={audience} />;
}

function SiteEditor({
  weddingId,
  sectionKey,
  audience,
}: {
  weddingId: string;
  sectionKey: SectionKey;
  audience: Audience;
}) {
  const area = useAreaPaths();
  const { t } = useTranslation('site');
  const navigate = useNavigate();
  const lock = useWriteLock();
  const site = useSiteControllerGetV1(weddingId);
  // A chave Pix só para o estado da seção Presentes na lista, quando ela está ligada (G2 RN08).
  const giftsOn = site.data?.sections.some((item) => item.type === 'gifts' && item.enabled);
  const pixKey = usePixKeyControllerReadV1(weddingId, { query: { enabled: giftsOn === true } });
  const keyState = giftKeyState({ pixKey: pixKey.data });
  const [form, setForm] = useState<SectionForm | null>(null);
  const [saving, setSaving] = useState(false);
  // Um toque, um envio (430).
  const saveLock = useRequestLock();
  const [tab, setTab] = useState<MobileTab>('edit');
  const dirty = form?.dirty === true;
  const openPreview = useOpenPreview({ weddingId });
  // Pré-visualizar com mudança não salva: antes, o Dialog de descartar (Pré-visualização
  // RN01). Descartar remonta a seção (a chave muda), que volta ao que está salvo.
  const [previewPending, setPreviewPending] = useState(false);
  const [formKey, setFormKey] = useState(0);
  // O prazo do RSVP que a data nova apagou (B10; D13): o aviso fica até sair de Dados básicos.
  const [clearedDeadline, setClearedDeadline] = useState<string | null>(null);

  // Trocar de seção (ou sair do Editor) com mudança pede o Dialog (Dados básicos RN10).
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname,
  );
  // Fechar a aba com mudança: o aviso do navegador, sem texto do Kore (textos-f2).
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const register = useCallback((next: SectionForm | null) => setForm(next), []);
  const [previewAppearance, setPreviewAppearance] = useState<SiteEditorAppearanceResponse | null>(
    null,
  );

  if (site.isError) return <LoadErrorNotice onRetry={() => void site.refetch()} />;
  if (!site.data) {
    return (
      <div className="kore-site-editor__loading">
        <Spinner label={t('loading')} />
      </div>
    );
  }
  const data = site.data;
  const status = siteStatus(data.status);
  const sectionName = (key: SectionKey) => {
    const found = data.sections.find((item) => item.type === key);
    return found?.title ?? t(`sections.names.${key}`);
  };
  const subtitle = [
    data.slug && t('address', { slug: data.slug }),
    status && t(`status.${status}`),
    savedAtText({ t, at: data.siteUpdatedAt, timezone: data.timezone }),
  ]
    .filter(Boolean)
    .join(' · ');

  async function save() {
    if (!form) return;
    setSaving(true);
    try {
      await form.save();
    } finally {
      setSaving(false);
    }
  }

  const list = (
    <nav className="kore-site-editor__list" aria-label={t('sections.title')}>
      <h2 className="kore-site-editor__list-title">{t('sections.title')}</h2>
      <ul>
        {EDITOR_SECTIONS.map(({ key, slug }) => (
          <li key={key}>
            <Link
              to={area.siteSection({ section: slug })}
              className="kore-site-editor__item"
              aria-current={key === sectionKey ? 'page' : undefined}
              onClick={() => setTab('edit')}
            >
              <span>{t(`sections.names.${key}`)}</span>
              <span className="kore-site-editor__state">
                {t(
                  `sections.state.${sectionState({
                    key,
                    sections: data.sections,
                    songQuestionEnabled: data.songQuestion.enabled,
                    hasActiveKey: keyState === 'unknown' ? undefined : keyState === 'active',
                  })}`,
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );

  return (
    <div className="kore-site-editor">
      <PageHeader
        title={t('title')}
        description={subtitle}
        actions={
          <div className="kore-site-editor__actions">
            <Button
              variant="secondary"
              // No Ver como o casal, a prévia cria um link, que é escrita (RN08).
              disabled={!data.slug || lock.kind === 'support'}
              {...(lock.kind === 'support'
                ? { 'aria-describedby': 'kore-site-locked' }
                : !data.slug && { 'aria-describedby': 'kore-site-preview-help' })}
              onClick={() => {
                if (dirty) setPreviewPending(true);
                else openPreview({ mode: 'visitor' });
              }}
            >
              {t('previewSite.open')}
            </Button>
            {/* Publicar o site (decisão 243(c); E5 da F3): secundário, só antes de publicar; com
                mudança não salva, o Dialog de descartar vem antes. */}
            {canOpenPublish(data.status) && (
              <Button
                variant="secondary"
                // Decisão 325: sem o aceite do casal, desabilitado com o motivo.
                disabled={publishWaitsCouple(data.status)}
                {...(publishWaitsCouple(data.status) && {
                  'aria-describedby': 'kore-site-publish-help',
                })}
                onClick={() => void navigate(area.billingPublish)}
                {...lockedProps({ locked: lock.locked, id: 'kore-site-locked' })}
              >
                {t('publish')}
              </Button>
            )}
            <Button
              disabled={!dirty || form?.canSave === false || saving}
              onClick={() => void saveLock.hold(save)}
              {...lockedProps({ locked: lock.locked, id: 'kore-site-locked' })}
            >
              {t('save')}
            </Button>
            {/* Bloqueado RN04: salvar e publicar são escrita; ver o site continua. */}
            <WriteLockReason id="kore-site-locked" className="kore-site-editor__preview-help" />
            {publishWaitsCouple(data.status) && (
              <p id="kore-site-publish-help" className="kore-site-editor__preview-help">
                {t('publishWaitsCouple')}
              </p>
            )}
            {!data.slug && (
              <p id="kore-site-preview-help" className="kore-site-editor__preview-help">
                {t(`previewSite.noSlug.${audience}`)}
              </p>
            )}
          </div>
        }
      />

      <div className="kore-site-editor__tabs">
        <Tabs aria-label={t('tabs.label')}>
          {(['sections', 'edit', 'preview'] as const).map((value) => (
            <Tab key={value} asChild current={tab === value}>
              <button type="button" onClick={() => setTab(value)}>
                {t(`tabs.${value}`)}
              </button>
            </Tab>
          ))}
        </Tabs>
      </div>

      <div className="kore-site-editor__body" data-tab={tab}>
        <div className="kore-site-editor__list-column">{list}</div>
        <div className="kore-site-editor__form-column">
          <div className="kore-site-editor__select">
            <Select
              aria-label={t('sections.select')}
              value={sectionKey}
              onChange={(event) => {
                const next = EDITOR_SECTIONS.find((item) => item.key === event.target.value);
                if (next) void navigate(area.siteSection({ section: next.slug }));
              }}
            >
              {EDITOR_SECTIONS.map(({ key }) => (
                <option key={key} value={key}>
                  {t('sections.option', { name: t(`sections.names.${key}`) })}
                </option>
              ))}
            </Select>
          </div>
          <PreviewAppearanceProvider onChange={setPreviewAppearance}>
            <SectionFormProvider onChange={register}>
              <section
                key={formKey}
                className="kore-site-editor__panel"
                aria-labelledby="kore-site-section-title"
              >
                <h2 id="kore-site-section-title" className="kore-site-editor__panel-title">
                  {t(`sections.names.${sectionKey}`)}
                </h2>
                {/* Bloqueado RN04 (Penpot 09, "Editor — Dados básicos — bloqueado"): a seção em
                    leitura, com os campos desabilitados; o motivo fica junto do Salvar. */}
                {sectionKey === 'basics' && clearedDeadline && (
                  <div role="status">
                    <Alert tone="warning" title={t('basics.rsvpDeadlineCleared.title')}>
                      {t(`basics.rsvpDeadlineCleared.${audience}`, {
                        date: shortDate(clearedDeadline),
                      })}{' '}
                      <Link
                        to={area.deliveryDeadline}
                        state={{ highlightDeadline: true }}
                        className="kore-site-section__link"
                      >
                        {t('basics.rsvpDeadlineCleared.action')}
                      </Link>
                    </Alert>
                  </div>
                )}
                <fieldset className="kore-site-editor__fieldset" disabled={lock.locked}>
                  {sectionKey === 'basics' && (
                    <BasicsSection
                      // O que cada um pode mudar e a publicação mudam os campos: a seção remonta.
                      key={`${data.publishedAt ?? ''}:${JSON.stringify(data.editable)}`}
                      weddingId={weddingId}
                      site={data}
                      audience={audience}
                      onRsvpDeadlineCleared={setClearedDeadline}
                    />
                  )}
                  {sectionKey === 'appearance' && (
                    <AppearanceSection weddingId={weddingId} site={data} audience={audience} />
                  )}
                  {sectionKey === 'song_question' && (
                    <SongQuestionSection
                      weddingId={weddingId}
                      songQuestion={data.songQuestion}
                      audience={audience}
                    />
                  )}
                  {sectionKey === 'thankYou' && (
                    <ThankYouSection weddingId={weddingId} site={data} audience={audience} />
                  )}
                  {(() => {
                    const section = data.sections.find((item) => item.type === sectionKey);
                    if (!section) return null;
                    const props = { weddingId, site: data, section, audience };
                    if (section.type === 'story') return <StorySection {...props} />;
                    if (section.type === 'countdown') return <CountdownSection {...props} />;
                    if (section.type === 'ceremony') return <CeremonySection {...props} />;
                    if (section.type === 'lodging') return <LodgingSection {...props} />;
                    if (section.type === 'dress_code') return <DressCodeSection {...props} />;
                    if (section.type === 'faq') return <FaqSection {...props} />;
                    if (section.type === 'gifts') return <GiftsSection {...props} />;
                    return null;
                  })()}
                </fieldset>
              </section>
            </SectionFormProvider>
          </PreviewAppearanceProvider>
        </div>
        <div className="kore-site-editor__preview-column">
          <SitePreview site={data} {...(previewAppearance && { appearance: previewAppearance })} />
        </div>
      </div>

      <Dialog
        open={blocker.state === 'blocked' || previewPending}
        onOpenChange={(open) => {
          if (open) return;
          blocker.reset?.();
          setPreviewPending(false);
        }}
        title={t('discard.title')}
        description={t('discard.description', { section: sectionName(sectionKey) })}
        stackActions
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                blocker.reset?.();
                setPreviewPending(false);
              }}
            >
              {t('discard.keep')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (blocker.state === 'blocked') {
                  blocker.proceed?.();
                  return;
                }
                setPreviewPending(false);
                setFormKey((key) => key + 1);
                openPreview({ mode: 'visitor' });
              }}
            >
              {t('discard.confirm')}
            </Button>
          </>
        }
      />
    </div>
  );
}
