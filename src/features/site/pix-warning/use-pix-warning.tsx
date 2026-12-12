import { Alert, Button } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getWeddingMembersControllerListV1QueryKey,
  weddingMembersControllerListV1,
} from '../../../shared/api/generated/memberships/memberships';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { useWeddingTimezone } from '../../../shared/use-wedding-timezone';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { availableAtText } from '../../collaborators/collaborators-texts';
import type { Audience } from '../../guests/hooks/use-active-wedding';
import { ActionReason } from '../../account/freeze/frozen-notice';
import { useFrozenAction } from '../../account/freeze/use-account-freeze';
import { looksLikePixKey } from './looks-like-pix-key';

/** Um campo de texto do site que o aviso confere, com o nome que o aviso mostra. */
export interface PixTextField {
  key: string;
  label: string;
  value: string;
}

/** O atributo que liga o campo ao aviso, para o foco voltar a ele (Editar o texto). */
const FIELD_ATTRIBUTE = 'data-pix-field';

/** O `availableAt` do `409 RECENT_ACCESS_CHANGE` do Salvar (as 48 h da troca do e-mail de acesso). */
export function recentAccessChangeAt({ error }: { error: unknown }): string | null {
  if (!(error instanceof ApiError) || apiErrorCode({ error }) !== 'RECENT_ACCESS_CHANGE') {
    return null;
  }
  const body: unknown = error.body;
  return typeof body === 'object' && body !== null && 'availableAt' in body
    ? String(body.availableAt)
    : null;
}

/**
 * O aviso "Este texto parece ter uma chave Pix" (Agradecimento RN11; decisão 484(6)). Um aviso
 * só por Salvar: o Salvar da seção chama `guard`, que, havendo campo com cara de chave, abre o
 * aviso (e não grava) e lista todos. "Salvar assim" grava com `pixKeyWarningConfirmed: true`;
 * "Editar o texto" fecha e leva o foco ao primeiro campo apontado. Cada Salvar confere de novo.
 * Nas 48 h da troca do e-mail de acesso, o servidor responde 409, e o `blocked` diz quando dá.
 */
export function usePixWarning({
  weddingId,
  texts,
  help = false,
}: {
  weddingId: string;
  /** Mostra a ajuda fixa da seção (RN11), um parágrafo antes dos campos. */
  help?: boolean;
  /** Os campos de texto como estão agora (a cada render). */
  texts: PixTextField[];
}) {
  const queryClient = useQueryClient();
  const messageId = useId();
  const helpId = useId();
  const [open, setOpen] = useState(false);
  const [othersWarned, setOthersWarned] = useState(false);
  const [blockedUntil, setBlockedUntil] = useState<string | null>(null);

  const flagged = texts.filter((field) => looksLikePixKey(field.value));
  // O aviso fecha sozinho quando a pessoa tira a chave dos campos apontados.
  const shown = open && flagged.length > 0;

  /**
   * Antes de gravar: falso quando há campo com cara de chave e a pessoa ainda não confirmou (o
   * aviso abre). Verdadeiro, a seção grava, com `confirmed` dizendo se leva o `true`.
   */
  async function guard(): Promise<boolean> {
    setBlockedUntil(null);
    if (flagged.length === 0) return true;
    // Quem mais é avisado: os outros donos (a cerimonialista avisa o casal). Falhou a leitura,
    // a versão sem essa frase, que não promete aviso que talvez não saia.
    try {
      const { members } = await queryClient.fetchQuery({
        queryKey: getWeddingMembersControllerListV1QueryKey(weddingId),
        queryFn: ({ signal }) => weddingMembersControllerListV1(weddingId, { signal }),
        staleTime: 30_000,
      });
      setOthersWarned(members.some((member) => member.role === 'owner' && !member.isMe));
    } catch {
      setOthersWarned(false);
    }
    setOpen(true);
    return false;
  }

  function dismiss() {
    setOpen(false);
  }

  function focusFirstField() {
    const first = flagged[0];
    if (!first) return;
    document.querySelector<HTMLElement>(`[${FIELD_ATTRIBUTE}="${first.key}"]`)?.focus();
  }

  return {
    weddingId,
    flagged,
    shown,
    othersWarned,
    blockedUntil,
    messageId,
    help,
    helpId,
    guard,
    dismiss,
    focusFirstField,
    block: (availableAt: string) => {
      setOpen(false);
      setBlockedUntil(availableAt);
    },
    /** As props do campo: o atributo do foco e, apontado, o aviso na descrição. */
    fieldProps: (key: string, describedBy?: string) => {
      const pointed = shown && flagged.some((field) => field.key === key);
      const description = [describedBy, pointed ? messageId : undefined].filter(Boolean).join(' ');
      return {
        [FIELD_ATTRIBUTE]: key,
        ...(description && { 'aria-describedby': description }),
      };
    },
  };
}

export type PixWarningState = ReturnType<typeof usePixWarning>;

const LIST = new Intl.ListFormat('pt-BR', { style: 'long', type: 'conjunction' });

/**
 * A região do aviso: montada desde o início (`role="status"`), para o leitor de tela dizer o
 * aviso quando ele entra. Com o `409` das 48 h, a mensagem própria no lugar dele.
 */
export function PixWarning({
  state,
  audience,
  onSaveAnyway,
}: {
  state: PixWarningState;
  audience: Audience;
  /** Grava com `pixKeyWarningConfirmed: true`. */
  onSaveAnyway: () => Promise<unknown>;
}) {
  const { t } = useTranslation('site');
  const timezone = useWeddingTimezone({ weddingId: state.weddingId });
  const lock = useRequestLock();
  // Confirmar o aviso congela com a exclusão da conta; salvar sem a chave, não (Conta RN09).
  const freeze = useFrozenAction();
  const frozenId = useId();
  const panel = useRef<HTMLDivElement>(null);
  // O aviso acabou de abrir: o foco vai a ele, no "Editar o texto", a saída segura.
  useEffect(() => {
    if (state.shown) panel.current?.querySelector('button')?.focus();
  }, [state.shown]);

  function edit() {
    state.dismiss();
    // O foco vai ao campo no próximo quadro, com o aviso já fora.
    window.setTimeout(() => state.focusFirstField(), 0);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    edit();
  }

  const text = !state.othersWarned
    ? t('pixWarning.textSingleOwner')
    : t(`pixWarning.text.${audience}`);

  return (
    <div role="status" className="kore-pix-warning">
      {state.shown && (
        <div ref={panel} onKeyDown={onKeyDown}>
          <Alert tone="warning" title={t('pixWarning.title')}>
            <div id={state.messageId} className="kore-pix-warning__message">
              <p>{text}</p>
              <p>
                {t('pixWarning.fields', {
                  fields: LIST.format(state.flagged.map((field) => field.label)),
                })}
              </p>
            </div>
            <div className="kore-pix-warning__actions">
              <Button variant="secondary" onClick={edit}>
                {t('pixWarning.edit')}
              </Button>
              <Button
                onClick={() => void lock.hold(onSaveAnyway)}
                {...(freeze.frozen && freeze.props({ id: frozenId }))}
              >
                {t('pixWarning.saveAnyway')}
              </Button>
            </div>
            {freeze.frozen && <ActionReason action={freeze} id={frozenId} />}
          </Alert>
        </div>
      )}
      {state.blockedUntil && (
        <Alert tone="danger" title={t('pixWarning.recentAccessChange.title')}>
          {t('pixWarning.recentAccessChange.text', {
            dateTime: availableAtText({ at: state.blockedUntil, timezone }),
          })}
        </Alert>
      )}
    </div>
  );
}
