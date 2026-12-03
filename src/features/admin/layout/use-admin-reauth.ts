import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import type { SignInLocationState } from '../../access/sign-in-location-state';

/**
 * A reentrada do `403 REAUTH_REQUIRED` no Backoffice (Retenção RN08; decisão 423(15)): leva ao
 * Entrar do Backoffice com o aviso e, depois do Google, volta à mesma tela. A ação não se repete
 * sozinha. A equipe não tem perfil ativo, então o `?next=` basta.
 */
export function useAdminReauth() {
  const { t } = useTranslation('admin');
  const location = useLocation();
  const navigate = useNavigate();

  return useCallback(() => {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    const state: SignInLocationState = { notice: { kind: 'reauth', message: t('reauth') } };
    void navigate(`${paths.adminSignIn}?next=${next}`, { state });
  }, [location.pathname, location.search, navigate, t]);
}
