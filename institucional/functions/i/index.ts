import {
  handleReferralRedirect,
  type ReferralRedirectEnv,
} from '../../../src/institucional/referral-redirect';

/** kore.com.br/i ou /i/ sem código: redireciona limpo para o cadastro sem ?indicacao=. */
export const onRequestGet = ({ request, env }: { request: Request; env: ReferralRedirectEnv }) =>
  handleReferralRedirect({ request, env });

export const onRequestHead = ({ request, env }: { request: Request; env: ReferralRedirectEnv }) =>
  handleReferralRedirect({ request, env });
