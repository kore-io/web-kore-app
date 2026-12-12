import { Alert, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SiteEditorResponse } from '../../../shared/api/generated/model';
import { getDashboardControllerGetV1QueryKey } from '../../../shared/api/generated/rsvp/rsvp';
import {
  getSiteControllerGetV1QueryKey,
  useSiteControllerPatchV1,
} from '../../../shared/api/generated/site/site';
import { useFrozenError } from '../../account/freeze/use-account-freeze';
import { useErrorMessage } from '../../billing/lifecycle/blocked';
import type { Audience } from '../../guests/hooks/use-active-wedding';
import { PixWarning, recentAccessChangeAt, usePixWarning } from '../pix-warning/use-pix-warning';
import { useSectionForm } from '../section-form';
import { TextWithCounter } from './section-forms';

export const THANK_YOU_MAX = 600;

/**
 * Agradecimento (Agradecimento RN01, RN06, RN07 e RN10; decisão 484(12)): o texto de depois
 * da festa, sem liga/desliga. Com o campo vazio, o texto do Kore fica à vista; apagar volta a
 * ele (`null`). Sem data, o aviso de que ele não aparece. O Salvar é o do cabeçalho.
 */
export function ThankYouSection({
  weddingId,
  site,
  audience,
}: {
  weddingId: string;
  site: SiteEditorResponse;
  audience: Audience;
}) {
  const { t } = useTranslation('site');
  const { t: tPublic } = useTranslation('publicSite');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const handleFrozen = useFrozenError();
  const queryClient = useQueryClient();
  const patch = useSiteControllerPatchV1();
  const [original, setOriginal] = useState(site.thankYouMessage ?? '');
  const [text, setText] = useState(original);
  const helpId = useId();

  const pix = usePixWarning({
    weddingId,
    texts: [{ key: 'text', label: t('thankYou.label'), value: text }],
  });

  useSectionForm({
    dirty: text.trim() !== original.trim(),
    canSave: text.length <= THANK_YOU_MAX,
    save: async () => {
      // Um aviso só por Salvar (RN11): com chave no texto, abre o aviso e não grava.
      if (!(await pix.guard())) return false;
      return persist({ confirmed: false });
    },
  });

  async function persist({ confirmed }: { confirmed: boolean }): Promise<boolean> {
    try {
      const saved = await patch.mutateAsync({
        weddingId,
        data: {
          thankYouMessage: text.trim() || null,
          ...(confirmed && { pixKeyWarningConfirmed: true }),
        },
      });
      queryClient.setQueryData(getSiteControllerGetV1QueryKey(weddingId), saved);
      // O cartão do Dashboard some quando o casal salva o texto dele (RN08).
      void queryClient.invalidateQueries({
        queryKey: getDashboardControllerGetV1QueryKey(weddingId),
      });
      setOriginal(saved.thankYouMessage ?? '');
      setText(saved.thankYouMessage ?? '');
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
      showToast({ tone: 'danger', message: errorMessage(error) });
      return false;
    }
  }

  return (
    <div className="kore-site-section">
      <PixWarning
        state={pix}
        audience={audience}
        onSaveAnyway={() => persist({ confirmed: true })}
      />
      {!site.eventDate && <Alert tone="warning">{t(`thankYou.noDate.${audience}`)}</Alert>}
      <p className="kore-site-section__help">{t(`thankYou.intro.${audience}`)}</p>
      <TextWithCounter
        label={t('thankYou.label')}
        value={text}
        max={THANK_YOU_MAX}
        helpId={helpId}
        pix={{ state: pix, key: 'text' }}
        onChange={setText}
      />
      <p id={helpId} className="kore-site-section__help">
        {t(`thankYou.pixHelp.${audience}`)}
      </p>
      {!text.trim() && (
        <div className="kore-site-thank-you-default">
          <p className="kore-site-section__help">{t(`thankYou.empty.${audience}`)}</p>
          <blockquote className="kore-site-thank-you-default__text">
            {tPublic('thankYou.default')}
          </blockquote>
        </div>
      )}
    </div>
  );
}
