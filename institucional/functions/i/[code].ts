import {
  handleReferralRedirect,
  type ReferralRedirectEnv,
} from '../../../src/institucional/referral-redirect';

/** kore.com.br/i/{código} (Cadastro RN08 e RN09; decisões 165(1) e 372(4)). */
export const onRequestGet = ({ request, env }: { request: Request; env: ReferralRedirectEnv }) =>
  handleReferralRedirect({ request, env });

export const onRequestHead = ({ request, env }: { request: Request; env: ReferralRedirectEnv }) =>
  handleReferralRedirect({ request, env });
