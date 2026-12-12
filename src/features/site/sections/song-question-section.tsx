import { Input, Switch, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  SiteEditorResponse,
  SiteSongQuestionResponse,
} from '../../../shared/api/generated/model';
import {
  getSiteControllerGetV1QueryKey,
  siteControllerSongQuestionV1,
} from '../../../shared/api/generated/site/site';
import { FormField } from '../../../shared/components/form-field';
import { useFrozenError } from '../../account/freeze/use-account-freeze';
import type { Audience } from '../../guests/hooks/use-active-wedding';
import { PixWarning, recentAccessChangeAt, usePixWarning } from '../pix-warning/use-pix-warning';
import { useSectionForm } from '../section-form';
import { useErrorMessage } from '../../billing/lifecycle/blocked';

/** O texto da pergunta vai até 120 caracteres (Música RN01). */
export const SONG_QUESTION_MAX = 120;

/**
 * Pergunta de música (Música RN01 e RN02): o Switch "Fazer a pergunta no RSVP" e o Texto
 * da pergunta, salvos pelo Salvar do cabeçalho do Editor com o PUT da seção. Desligada, o
 * campo fica desabilitado e o aviso diz que as sugestões continuam guardadas; desligar não
 * apaga nada nem pede confirmação. O texto vazio volta ao padrão (o servidor devolve o
 * padrão).
 */
export function SongQuestionSection({
  weddingId,
  songQuestion,
  audience,
}: {
  weddingId: string;
  songQuestion: SiteSongQuestionResponse;
  audience: Audience;
}) {
  const { t } = useTranslation('site');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [original, setOriginal] = useState(songQuestion);
  const [enabled, setEnabled] = useState(songQuestion.enabled);
  const [text, setText] = useState(songQuestion.text);
  const dirty = enabled !== original.enabled || text.trim() !== original.text;
  const helpId = useId();
  const handleFrozen = useFrozenError();
  // Desligada, a pergunta não aparece e o campo não aceita foco: não há o que conferir.
  const pix = usePixWarning({
    weddingId,
    texts: enabled ? [{ key: 'song', label: t('section.songQuestion.text'), value: text }] : [],
  });

  useSectionForm({
    dirty,
    canSave: true,
    save: async () => {
      // Um aviso só por Salvar (Agradecimento RN11; 484(16)).
      if (!(await pix.guard())) return false;
      return persist({ confirmed: false });
    },
  });

  async function persist({ confirmed }: { confirmed: boolean }): Promise<boolean> {
    try {
      const saved = await siteControllerSongQuestionV1(weddingId, {
        enabled,
        text: text.trim() || null,
        ...(confirmed && { pixKeyWarningConfirmed: true }),
      });
      queryClient.setQueryData<SiteEditorResponse>(
        getSiteControllerGetV1QueryKey(weddingId),
        (current) => current && { ...current, songQuestion: saved },
      );
      // A Sidebar mostra ou esconde Músicas pelo mesmo GET do site (RN03).
      void queryClient.invalidateQueries({ queryKey: getSiteControllerGetV1QueryKey(weddingId) });
      setOriginal(saved);
      setEnabled(saved.enabled);
      setText(saved.text);
      pix.dismiss();
      showToast({ tone: 'success', message: t('saved') });
      return true;
    } catch (error) {
      if (handleFrozen(error)) return false;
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
      <Switch
        checked={enabled}
        {...(!enabled && { 'aria-describedby': 'kore-site-song-off' })}
        onChange={(event) => setEnabled(event.target.checked)}
      >
        {t('section.songQuestion.switch')}
      </Switch>
      {!enabled && (
        <p id="kore-site-song-off" className="kore-site-section__help">
          {t('section.songQuestion.off')}
        </p>
      )}
      <FormField label={t('section.songQuestion.text')} hint={t('section.songQuestion.help')}>
        {({ id, describedBy }) => (
          <Input
            id={id}
            {...pix.fieldProps('song', [describedBy, enabled && helpId].filter(Boolean).join(' '))}
            disabled={!enabled}
            maxLength={SONG_QUESTION_MAX}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </FormField>
      {enabled && (
        <p id={helpId} className="kore-site-section__help">
          {t(`thankYou.pixHelp.${audience}`)}
        </p>
      )}
    </div>
  );
}
