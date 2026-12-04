import { Badge } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import type { WeddingPixKeyShown } from '../../../shared/api/generated/model';

/** A chave em vigor: a máscara, o tipo, o titular e a cidade, com o selo Ativa. */
export function ActiveKeyDetails({ item }: { item: WeddingPixKeyShown }) {
  const { t } = useTranslation('gifts');
  return (
    <div className="kore-pix-key__row">
      <div className="kore-pix-key__row-text">
        <p className="kore-pix-key__value">{item.keyMasked}</p>
        <p className="kore-pix-key__hint">
          {t(`pixKey.fields.types.${item.keyType}`)} · {item.holderName} · {item.city}
        </p>
      </div>
      <Badge tone="success">{t('pixKey.status.active')}</Badge>
    </div>
  );
}
