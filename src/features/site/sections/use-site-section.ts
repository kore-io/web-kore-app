import { useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  SiteEditorResponse,
  SiteSectionResponse,
  UpdateSiteSectionBody,
} from '../../../shared/api/generated/model';
import {
  getSiteControllerGetV1QueryKey,
  useSiteControllerSectionV1,
} from '../../../shared/api/generated/site/site';
import { ApiError } from '../../../shared/api/http-client';
import { useSectionForm } from '../section-form';
import { useFrozenError } from '../../account/freeze/use-account-freeze';
import { useErrorMessage } from '../../billing/lifecycle/blocked';
import {
  recentAccessChangeAt,
  usePixWarning,
  type PixTextField,
} from '../pix-warning/use-pix-warning';

export type SectionType = SiteSectionResponse['type'];

/** Erros por caminho do campo (o mesmo do 400: "title", "content.items.2.answer"). */
export type SectionErrors = Record<string, 'TITLE_MISSING' | 'REQUIRED'>;

export interface SectionDraft<C> {
  enabled: boolean;
  title: string;
  content: C;
}

/**
 * O rascunho de uma seção do site (Seções RN11 a RN13): o Switch, o título e o conteúdo
 * do tipo. O Salvar do cabeçalho valida no app (título vazio, campos obrigatórios), manda
 * a seção inteira pelo PUT e atualiza o cache; o 400 volta ao campo pelo caminho.
 */
export function useSiteSection<C>({
  weddingId,
  section,
  fromResponse,
  toBody,
  validate,
  canSave = true,
  blocked,
  pixTexts,
}: {
  weddingId: string;
  section: SiteSectionResponse;
  fromResponse: (content: Record<string, unknown>) => C;
  toBody: (content: C) => Record<string, unknown>;
  validate: (content: C) => SectionErrors;
  /** Falso trava o Salvar (ex.: fotos ainda subindo). */
  canSave?: boolean;
  /** Verdadeiro trava o Salvar pelo conteúdo (ex.: o texto passou do limite, Modelos RN08). */
  blocked?: (content: C) => boolean;
  /** Os campos de texto livre do conteúdo que o aviso de chave Pix confere (o título entra sempre). */
  pixTexts?: (content: C) => PixTextField[];
}) {
  const { t } = useTranslation('site');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const handleFrozen = useFrozenError();
  const queryClient = useQueryClient();
  const put = useSiteControllerSectionV1();
  const initial = (): SectionDraft<C> => ({
    enabled: section.enabled,
    title: section.title ?? '',
    content: fromResponse(section.content),
  });
  const [original, setOriginal] = useState(initial);
  const [draft, setDraft] = useState(original);
  const [errors, setErrors] = useState<SectionErrors>({});
  const hasTitle = section.type !== 'countdown';
  const pix = usePixWarning({
    weddingId,
    help: pixTexts !== undefined,
    texts: [
      ...(hasTitle ? [{ key: 'title', label: t('section.title'), value: draft.title }] : []),
      ...(pixTexts?.(draft.content) ?? []),
    ],
  });

  const dirty =
    JSON.stringify({ ...draft, title: draft.title.trim(), content: toBody(draft.content) }) !==
    JSON.stringify({
      ...original,
      title: original.title.trim(),
      content: toBody(original.content),
    });

  useSectionForm({
    dirty,
    canSave: canSave && !(blocked?.(draft.content) ?? false),
    save: async () => {
      const local: SectionErrors = { ...validate(draft.content) };
      if (hasTitle && !draft.title.trim()) local.title = 'TITLE_MISSING';
      setErrors(local);
      if (Object.keys(local).length > 0) return false;
      // Um aviso só por Salvar (RN11): com chave no texto, abre o aviso e não grava.
      if (!(await pix.guard())) return false;
      return persist({ confirmed: false });
    },
  });

  async function persist({ confirmed }: { confirmed: boolean }): Promise<boolean> {
    const body: UpdateSiteSectionBody = {
      enabled: draft.enabled,
      title: hasTitle ? draft.title.trim() : null,
      content: toBody(draft.content),
      ...(confirmed && { pixKeyWarningConfirmed: true }),
    };
    try {
      const saved = await put.mutateAsync({ weddingId, type: section.type, data: body });
      queryClient.setQueryData<SiteEditorResponse>(
        getSiteControllerGetV1QueryKey(weddingId),
        (current) =>
          current && {
            ...current,
            sections: current.sections.map((item) => (item.type === saved.type ? saved : item)),
          },
      );
      void queryClient.invalidateQueries({ queryKey: getSiteControllerGetV1QueryKey(weddingId) });
      const next: SectionDraft<C> = {
        enabled: saved.enabled,
        title: saved.title ?? '',
        content: fromResponse(saved.content),
      };
      setOriginal(next);
      setDraft(next);
      pix.dismiss();
      showToast({ tone: 'success', message: t('saved') });
      return true;
    } catch (error) {
      if (handleFrozen(error)) return false;
      // As 48 h da troca do e-mail de acesso: o texto com chave não é salvo (RN11).
      const availableAt = recentAccessChangeAt({ error });
      if (confirmed && availableAt) {
        pix.block(availableAt);
        return false;
      }
      if (error instanceof ApiError && error.status === 400) {
        const body = error.body as { errors?: { path: string; code: string }[] };
        const fields: SectionErrors = {};
        for (const item of body.errors ?? []) {
          if (item.code !== 'IS_NOT_EMPTY' && item.code !== 'IS_EMPTY') continue;
          fields[item.path] = item.path === 'title' ? 'TITLE_MISSING' : 'REQUIRED';
        }
        if (Object.keys(fields).length > 0) {
          setErrors(fields);
          return false;
        }
      }
      showToast({
        tone: 'danger',
        message: errorMessage(error),
      });
      return false;
    }
  }

  return {
    draft,
    errors,
    pix,
    /** O "Salvar assim" do aviso de chave Pix: grava com a confirmação (RN11). */
    saveAnyway: () => persist({ confirmed: true }),
    setEnabled: (enabled: boolean) => setDraft((current) => ({ ...current, enabled })),
    setTitle: (title: string) => setDraft((current) => ({ ...current, title })),
    setContent: (update: (content: C) => C) =>
      setDraft((current) => ({ ...current, content: update(current.content) })),
    /** Troca o conteúdo inteiro (o Aplicar modelo) e limpa os erros do conteúdo antigo. */
    replaceContent: (content: C) => {
      setDraft((current) => ({ ...current, content }));
      setErrors((current) =>
        Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith('content.'))),
      );
    },
    clearError: (path: string) =>
      setErrors((current) => {
        if (!(path in current)) return current;
        return Object.fromEntries(Object.entries(current).filter(([key]) => key !== path));
      }),
  };
}
