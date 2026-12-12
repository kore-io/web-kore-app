import { Alert, Button } from '@kore-io/design';
import { useId, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import type {
  AdminPersonResponse,
  AdminWeddingGeneralResponse,
} from '../../../shared/api/generated/model';
import { Panel } from '../../../shared/components/panel';
import { dayMonthTimeIn } from '../../../shared/date-texts';
import { DeleteAccountAction } from '../data-requests/delete-account-action';
import { AccessEmailDialog } from './access-email-dialog';
import { UnlockAccessEmailDialog } from './unlock-access-email-dialog';
import { useRefreshAccessEmail } from './use-refresh-access-email';
import { BRASILIA, NO_DATA } from './wedding-texts';

/**
 * O bloco Casal do Geral: quem é dono, com o nome e o e-mail (395(10)), e a ajuda para
 * recuperar o acesso (Backoffice - acesso RN09; decisões 125(c), 253, 264(A) e 400): a troca
 * do e-mail, a trava das conferências erradas (que só o Admin libera) e a trava de 48 h.
 */
export function CouplePanel({ wedding }: { wedding: AdminWeddingGeneralResponse }) {
  const { t } = useTranslation('admin');
  // O foco volta para o bloco quando o botão que abriu o Dialog some ou fica desabilitado.
  const area = useRef<HTMLDivElement>(null);
  const lockedId = useId();
  const owners = (wedding.people ?? []).filter((person) => person.role === 'owner');
  return (
    <Panel title={t('wedding.couple')}>
      <div ref={area} tabIndex={-1} className="kore-admin-wedding__couple">
        <ChecksLock wedding={wedding} noticeId={lockedId} fallbackRef={area} />
        {owners.length === 0 ? (
          <p className="kore-admin-wedding__text">{NO_DATA}</p>
        ) : (
          <ul className="kore-admin-wedding__list">
            {owners.map((person) => (
              <Owner
                key={person.userId}
                wedding={wedding}
                person={person}
                lockedId={lockedId}
                fallbackRef={area}
              />
            ))}
          </ul>
        )}
        <AccessChangeLock people={wedding.people ?? []} />
      </div>
    </Panel>
  );
}

/** Só o Admin libera a trava e faz a 2ª troca em 7 dias. */
function useIsAdmin() {
  return useMeControllerMeV1().data?.user.platformRole === 'admin';
}

/** A troca travada por 3 conferências erradas; o Admin libera daqui (253(1) e 400). */
function ChecksLock({
  wedding,
  noticeId,
  fallbackRef,
}: {
  wedding: AdminWeddingGeneralResponse;
  noticeId: string;
  fallbackRef: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation('admin');
  const admin = useIsAdmin();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const refresh = useRefreshAccessEmail({ weddingId: wedding.id });
  const locked = Boolean(wedding.accessEmailChange?.lockedUntil);
  return (
    <>
      {locked && (
        <div className="kore-admin-wedding__action">
          <Alert tone="warning" id={noticeId}>
            {t(admin ? 'wedding.accessEmail.lockedAdmin' : 'wedding.accessEmail.locked')}
          </Alert>
          {admin && (
            <Button ref={button} variant="secondary" onClick={() => setOpen(true)}>
              {t('wedding.accessEmail.unlock.button')}
            </Button>
          )}
        </div>
      )}
      {open && (
        <UnlockAccessEmailDialog
          owner={{ kind: 'wedding', id: wedding.id }}
          openerRef={button}
          fallbackRef={fallbackRef}
          refresh={refresh}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/**
 * Uma pessoa do casal, com o "Ajudar a recuperar o acesso": desabilitado, com o motivo, na
 * troca travada e, para o suporte, na 2ª troca em 7 dias.
 */
function Owner({
  wedding,
  person,
  lockedId,
  fallbackRef,
}: {
  wedding: AdminWeddingGeneralResponse;
  person: AdminPersonResponse;
  /** O aviso da troca travada, que é do casamento. */
  lockedId: string;
  fallbackRef: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation('admin');
  const admin = useIsAdmin();
  const button = useRef<HTMLButtonElement>(null);
  const nameId = useId();
  const reasonId = useId();
  const [open, setOpen] = useState(false);
  const refresh = useRefreshAccessEmail({ weddingId: wedding.id });
  const change = wedding.accessEmailChange;
  const locked = Boolean(change?.lockedUntil);
  const adminOnly = !admin && Boolean(person.accessEmailAdminOnlyUntil);
  const reason = locked ? lockedId : adminOnly ? reasonId : null;
  return (
    <li className="kore-admin-wedding__person">
      <span id={nameId} className="kore-admin-wedding__name">
        {person.name ?? NO_DATA}
      </span>
      <span className="kore-admin-wedding__meta">{person.email}</span>
      {change && (
        <div className="kore-admin-wedding__action">
          <Button
            ref={button}
            variant="secondary"
            disabled={reason !== null}
            // O nome distingue o botão de uma pessoa do da outra.
            aria-describedby={reason === null ? nameId : `${nameId} ${reason}`}
            onClick={() => setOpen(true)}
          >
            {t('wedding.accessEmail.button')}
          </Button>
          {!locked && adminOnly && (
            <p id={reasonId} className="kore-admin-wedding__meta">
              {t('wedding.accessEmail.adminOnly')}
            </p>
          )}
        </div>
      )}
      <DeleteAccountAction
        admin={admin}
        deletionState={person.deletionState}
        userId={person.userId}
        name={person.name ?? person.email}
        checks={{ kind: 'couple', weddingId: wedding.id, payerCheck: change?.payerCheck ?? false }}
        describedBy={nameId}
        fallbackRef={fallbackRef}
        onDone={refresh}
      />
      {open && change && (
        <AccessEmailDialog
          weddingId={wedding.id}
          userId={person.userId}
          name={person.name ?? person.email}
          payerCheck={change.payerCheck}
          locked={locked}
          openerRef={button}
          fallbackRef={fallbackRef}
          onClose={() => setOpen(false)}
        />
      )}
    </li>
  );
}

/** A trava de 48 h depois de uma troca: até quando, pela mais longa (264(A) e 400(3)). */
function AccessChangeLock({ people }: { people: AdminPersonResponse[] }) {
  const { t } = useTranslation('admin');
  const until = people
    .flatMap((person) => person.accessChangeLockedUntil ?? [])
    .sort()
    .at(-1);
  if (!until) return null;
  return (
    <p className="kore-admin-wedding__text">
      {t('wedding.accessEmail.until', {
        when: dayMonthTimeIn({ at: until, timezone: BRASILIA, now: new Date() }),
      })}
    </p>
  );
}
