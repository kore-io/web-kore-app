import { paths } from '../../app/paths';
import type { VerifyLoginChallengeResponseNext } from '../../shared/api/generated/model';

/** Onde guardamos o token do convite ao abrir /convite/{token} (decisão 142). */
export const INVITE_TOKEN_STORAGE_KEY = 'kore.inviteToken';

/** Destino depois do login: dentro do app (rota) ou fora (endereço completo). */
export type LoginDestination =
  | { kind: 'route'; path: string; state?: PlannerSignUpLocationState }
  | { kind: 'external'; url: string };

/**
 * O estado da volta ao cadastro do cerimonialista depois do login: sem sessão, os Dados
 * profissionais vêm logo depois do login, sem o Início com a conta (Cadastro e perfil RN02).
 */
export interface PlannerSignUpLocationState {
  afterLogin: true;
}

/** Mesmo limite da API (domain/return-path do api-kore-api). */
const MAX_RETURN_PATH_LENGTH = 512;

/**
 * Caminho de volta aceito (RN10, decisão 136(7)), espelhando a regra da API: só caminho
 * relativo do próprio app, começando com uma barra, sem `//`, sem barra invertida, sem
 * caractere de controle, até 512 caracteres e que continue na mesma origem.
 */
export function safeReturnPath({ path }: { path: string | null | undefined }) {
  if (!path || path.length > MAX_RETURN_PATH_LENGTH) return undefined;
  if (!path.startsWith('/') || path.startsWith('//')) return undefined;
  if (path.includes('\\') || [...path].some((character) => character.charCodeAt(0) < 0x20)) {
    return undefined;
  }
  // Resolvida contra uma base qualquer, a URL tem de continuar na mesma origem.
  const resolved = new URL(path, 'https://app.invalid');
  return resolved.origin === 'https://app.invalid' ? path : undefined;
}

function storedInviteToken() {
  try {
    return window.localStorage.getItem(INVITE_TOKEN_STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Um caminho do Backoffice (`/admin` e o que vem abaixo), conferido depois de resolver os
 * `..` e os `.`: "/admin/../app" não é do Backoffice (sugestão do Crivo no E22).
 */
export function isAdminPath(path: string): boolean {
  const { pathname } = new URL(path, 'https://app.invalid');
  return pathname === paths.adminArea || pathname.startsWith(`${paths.adminArea}/`);
}

/**
 * Para onde ir depois de confirmar o e-mail (RN06 e RN10 do Login; decisão 157): o
 * `next` do verify (ou o `step` da volta do Google) e o caminho de volta.
 */
export function destinationAfterLogin({
  next,
  returnPath,
}: {
  next: VerifyLoginChallengeResponseNext;
  returnPath?: string | undefined;
}): LoginDestination {
  // O Backoffice (Backoffice - acesso RN01): o staff que entrou pelo Google da empresa volta a
  // /admin antes do passo do login (a Seleção de perfil ou o cadastro de casal), porque o
  // Backoffice não depende de perfil.
  if (returnPath && isAdminPath(returnPath) && next !== 'invite') {
    return { kind: 'route', path: returnPath };
  }
  // Voltar ao cadastro (o Entrar do Simule, Cadastro RN12) vale sobre a Seleção de perfil:
  // quem só colabora em outros casamentos segue para os Dados do casamento.
  if (returnPath === paths.signUp && next !== 'invite' && next !== 'planner_signup') {
    return { kind: 'route', path: paths.signUp };
  }
  // Confirmação de chave Pix pelo link do e-mail (G1 RN07; decisão 381(11)): independe do
  // perfil ativo na entrada (quem também é cerimonialista volta direto para confirmar).
  if (returnPath === paths.pixKeyConfirm && (next === 'home' || next === 'choose_profile')) {
    return { kind: 'route', path: paths.pixKeyConfirm };
  }
  // Convite da equipe do evento (EE RN04; decisão 459(3)): depois do login, volta ao link do
  // convite independentemente do perfil (inclusive quem não tem perfil ainda).
  if (returnPath && returnPath.startsWith('/convite-equipe/')) {
    return { kind: 'route', path: returnPath };
  }
  // Rotas da equipe do evento (/equipe e /equipe/:weddingId; EE RN05 e RN12): preserva o retorno
  // depois de reautenticar via Sessão expirada.
  if (
    returnPath &&
    (returnPath === paths.eventStaffHome || returnPath.startsWith(`${paths.eventStaffHome}/`)) &&
    next !== 'invite'
  ) {
    return { kind: 'route', path: returnPath };
  }
  switch (next) {
    case 'home':
      return { kind: 'route', path: returnPath ?? paths.coupleArea };
    case 'choose_profile':
      return { kind: 'route', path: paths.profiles };
    case 'couple_signup':
      return { kind: 'route', path: paths.signUp };
    case 'planner_signup':
      return { kind: 'route', path: paths.plannerSignUp, state: { afterLogin: true } };
    case 'invite': {
      const token = storedInviteToken();
      return token
        ? { kind: 'route', path: paths.invite.replace(':token', encodeURIComponent(token)) }
        : { kind: 'route', path: paths.profiles };
    }
  }
}

const LOGIN_STEPS: readonly string[] = [
  'invite',
  'couple_signup',
  'planner_signup',
  'home',
  'choose_profile',
] satisfies VerifyLoginChallengeResponseNext[];

/** O `step` da volta do Google (decisão 147), se for um dos passos do verify. */
export function parseLoginStep({ step }: { step: string | null }) {
  return step && LOGIN_STEPS.includes(step)
    ? (step as VerifyLoginChallengeResponseNext)
    : undefined;
}
