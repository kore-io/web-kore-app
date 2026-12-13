import { Alert } from '@kore-io/design';
import type { ComponentPropsWithoutRef } from 'react';
import { useTranslation } from 'react-i18next';

/** O banco devolveu o Pix antes de confirmar (513; 516(1)). */
export function ReturnedPixAlert(props: Pick<ComponentPropsWithoutRef<'div'>, 'role'>) {
  const { t } = useTranslation('billing');
  return (
    <Alert tone="danger" title={t('pix.returned.title')} {...props}>
      {t('pix.returned.text')}
    </Alert>
  );
}
