import { Alert, Button } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useAreaPaths } from '../../../app/area';
import type { Audience } from '../../guests/hooks/use-active-wedding';
import type { giftKeyState } from './gift-key-state';

/**
 * O aviso da chave Pix na Lista e no Editor (G2 RN08): sem chave, o caminho para cadastrar (o
 * casal; a cerimonialista só lê quem cadastra); com a primeira chave esperando o link, o
 * caminho para vê-la. Com chave ativa, ou sem se saber, nada.
 */
export function GiftKeyNotice({
  keyState,
  audience,
  className,
}: {
  keyState: ReturnType<typeof giftKeyState>;
  audience: Audience;
  className?: string;
}) {
  const { t } = useTranslation('gifts');
  const area = useAreaPaths();
  const navigate = useNavigate();
  if (keyState !== 'missing' && keyState !== 'pending') return null;
  const missing = keyState === 'missing';
  return (
    <Alert tone={missing ? 'warning' : 'info'} {...(className && { className })}>
      <div className="kore-gifts-notice">
        <p className="kore-gifts-notice__text">
          {missing ? t(`list.noKey.text.${audience}`) : t('list.pendingKey.text')}
        </p>
        {(!missing || audience === 'couple') && (
          <Button variant="secondary" onClick={() => void navigate(area.giftsPixKey)}>
            {t(missing ? 'list.noKey.action' : 'list.pendingKey.action')}
          </Button>
        )}
      </div>
    </Alert>
  );
}
