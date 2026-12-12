import { Alert, Button } from '@kore-io/design';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AdminReferrerHeaderResponse } from '../../../shared/api/generated/model';
import { shownName } from '../../../shared/deleted-account';
import { UnlockAccessEmailDialog } from '../wedding/unlock-access-email-dialog';
import { ReferrerAccessEmailDialog } from './referrer-access-email-dialog';
import { useRefreshReferrer } from './use-refresh-referrer';

/**
 * Trocar o e-mail de acesso de quem indica e não consegue entrar (Conta RN07; decisões 470(4)
 * e 484(11)), para o Admin e o suporte. Sem CPF ou CNPJ, com a trava das 3 conferências erradas
 * e, para o suporte, com uma troca recente ou o Cancelar valendo, o botão fica `aria-disabled`,
 * com o motivo. A API recusa sempre a conta excluída e a bloqueada: nelas, nada aparece.
 */
export function ReferrerAccessEmail({
  referrer,
  admin,
}: {
  referrer: AdminReferrerHeaderResponse;
  admin: boolean;
}) {
  const { t } = useTranslation('admin');
  // O foco volta para cá quando o botão que abriu o Dialog some.
  const area = useRef<HTMLDivElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const unlockButton = useRef<HTMLButtonElement>(null);
  const reasonId = useId();
  const [open, setOpen] = useState<'change' | 'unlock' | null>(null);
  const refresh = useRefreshReferrer(referrer.id);
  const { lockedUntil, adminOnlyUntil, taxIdCheck } = referrer.accessEmailChange;
  const locked = lockedUntil !== null;
  const adminOnly = !admin && adminOnlyUntil !== null;
  const unavailable = referrer.accountDeleted || referrer.status === 'blocked';
  const disabled = locked || !taxIdCheck || adminOnly;
  const close = () => setOpen(null);

  return (
    <div ref={area} tabIndex={-1} className="kore-admin-referrer__access-email">
      {!unavailable && (
        <>
          {locked && (
            <Alert tone="warning" id={reasonId}>
              {t(admin ? 'referrer.accessEmail.lockedAdmin' : 'referrer.accessEmail.locked')}
            </Alert>
          )}
          {locked && admin && (
            <Button
              ref={unlockButton}
              variant="secondary"
              className="kore-admin-referrer__correct"
              onClick={() => setOpen('unlock')}
            >
              {t('wedding.accessEmail.unlock.button')}
            </Button>
          )}
          <Button
            ref={changeButton}
            variant="secondary"
            className="kore-admin-referrer__correct"
            aria-disabled={disabled || undefined}
            {...(disabled && { 'aria-describedby': reasonId })}
            onClick={() => {
              if (!disabled) setOpen('change');
            }}
          >
            {t('referrer.accessEmail.button')}
          </Button>
          {!locked && disabled && (
            <p id={reasonId} className="kore-admin-referrer__meta">
              {t(taxIdCheck ? 'wedding.accessEmail.adminOnly' : 'referrer.accessEmail.noTaxId')}
            </p>
          )}
        </>
      )}
      {open === 'change' && (
        <ReferrerAccessEmailDialog
          referrerId={referrer.id}
          name={shownName(referrer)}
          admin={admin}
          locked={locked}
          openerRef={changeButton}
          fallbackRef={area}
          onClose={close}
        />
      )}
      {open === 'unlock' && (
        <UnlockAccessEmailDialog
          owner={{ kind: 'referrer', id: referrer.id }}
          openerRef={unlockButton}
          fallbackRef={area}
          refresh={refresh}
          onClose={close}
        />
      )}
    </div>
  );
}
