import { useToast } from '@kore-io/design';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

/** O aviso genérico em Toast (157(3)), para o que falha sem texto próprio. */
export function useGenericErrorToast() {
  const { t } = useTranslation('access');
  const { showToast } = useToast();
  return useCallback(
    () =>
      showToast({
        tone: 'danger',
        message: `${t('alerts.generic.title')}. ${t('alerts.generic.description')}`,
      }),
    [showToast, t],
  );
}
