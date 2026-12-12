/**
 * Caminhos do app (decisões 139, 146 e 147). Os de token saem nos e-mails e não podem
 * mudar sem atualizar a API e a IA.
 */
export const paths = {
  /** Entrar; o código é um passo da mesma tela. Trata `?error=google_unverified|blocked`. */
  signIn: '/entrar',
  /** Botão do e-mail de código: `?token=` (chama o verify). */
  signInConfirm: '/entrar/confirmar',
  /** Volta do login com Google: `?step=&next=`. */
  signInGoogle: '/entrar/google',
  /** Convites de acesso (parceiro, casal e cerimonialista). */
  invite: '/convite/:token',
  /** Convite da equipe do evento (Equipe do evento RN04; decisão 459(3)). */
  eventStaffInvite: '/convite-equipe/:token',
  /** Lista "Casamentos de hoje" e telas fora da janela da equipe (EE RN12; decisão 459(3)). */
  eventStaffHome: '/equipe',
  /** Moldura mínima do Check-in da equipe do evento (EE RN12; decisão 459(3)). */
  eventStaffWedding: '/equipe/:weddingId',
  /** Seleção de perfil. */
  profiles: '/perfis',
  /** Criar conta e casamento (Primeiro acesso do casal). */
  signUp: '/cadastro',
  sessionExpired: '/sessao-expirada',
  /** Área do casal; o Dashboard é a raiz. */
  coupleArea: '/app',
  /**
   * A colaboradora dentro de um casamento (Colaboradora RN01; decisão 223 D2): as mesmas
   * telas da Área do Casal, com o casamento da rota. Os caminhos das telas vêm do
   * `areaPaths` (src/app/area.tsx), a partir do caminho-base da área.
   */
  plannerWedding: '/cerimonialista/casamentos/:weddingId',
  /**
   * Área do cerimonialista (Cadastro e perfil RN07): Meus casamentos é a raiz. A moldura
   * chegou no D3 da F6; as telas de cada item chegam nos PRs seguintes (D4 a D9) e, até lá,
   * a rota fica em branco dentro da moldura (decisões 250(d) e 254).
   */
  plannerArea: '/cerimonialista',
  /** Novo casamento (D6); o caminho estático vale sobre o `:weddingId`. */
  plannerNewWedding: '/cerimonialista/casamentos/novo',
  /** Link de indicação (D7). */
  plannerReferral: '/cerimonialista/link-de-indicacao',
  /** Modelos (D8). */
  plannerTemplates: '/cerimonialista/modelos',
  /** Comissões, a rota dos e-mails da comissão (Comissões do indicador RN07; E16). */
  plannerCommissions: '/cerimonialista/comissoes',
  /**
   * Dados para receber, no menu do usuário (Repasse RN02 e RN09; E17): o CPF ou CNPJ e,
   * no E18, a chave Pix.
   */
  plannerPayoutData: '/cerimonialista/dados-para-receber',
  /** O Histórico de trocas da chave Pix (Repasse RN03; E18). */
  plannerPayoutDataHistory: '/cerimonialista/dados-para-receber/historico',
  /** A confirmação da chave pelo link do e-mail, dentro da área (E18; 244(4)). */
  plannerPayoutDataConfirm: '/cerimonialista/dados-para-receber/confirmar',
  /**
   * As rotas neutras do e-mail da chave (decisão 244(4)): levam à área de quem indicou; hoje,
   * só a da cerimonialista (359(6)).
   */
  payoutData: '/dados-para-receber',
  payoutDataConfirm: '/dados-para-receber/confirmar',
  /** Confirmação e cancelamento sem login da chave Pix do casal (G1 RN06–RN10; 381(11), 382(3)). */
  pixKeyConfirm: '/chave-pix/confirmar',
  pixKeyCancel: '/cancelar-troca-pix',
  /** Minha conta, para quem não tem Configurações › Acesso (Conta RN01; decisão 484). */
  account: '/conta',
  /** A tela guiada de Excluir minha conta (Conta RN08; decisão 484). */
  accountDeletion: '/conta/excluir',
  /** O cancelamento da troca do e-mail pelo link do e-mail antigo, sem login (Conta RN03). */
  emailChangeCancel: '/cancelar-troca-email',
  myData: '/meus-dados',
  /** Notificações da cerimonialista, pelo sino (D9; decisão 254(2)). */
  plannerNotifications: '/cerimonialista/notificacoes',
  /** Meu perfil (Cadastro e perfil RN09). */
  plannerProfile: '/cerimonialista/perfil',
  /** Configurações (RN11): abre em Acesso; a aba Notificações liga no D9 (254(3)). */
  plannerSettings: '/cerimonialista/configuracoes',
  plannerSettingsAccess: '/cerimonialista/configuracoes/acesso',
  plannerSettingsNotifications: '/cerimonialista/configuracoes/notificacoes',
  /**
   * O Backoffice (Backoffice - acesso RN01; decisão 316(2)): só Admin e suporte, com o login
   * pelo Google da empresa. As telas chegam do E23 em diante.
   */
  adminArea: '/admin',
  adminSignIn: '/admin/entrar',
  adminNoAccess: '/admin/sem-acesso',
  /** As telas do Backoffice (decisão 316(2)); chegam do E24 ao E34, em branco até lá. */
  adminWeddings: '/admin/casamentos',
  adminWedding: '/admin/casamentos/:id',
  /** O Ver como o casal; o resto do caminho é o da Área do Casal (decisão 316(2)). */
  adminViewAs: '/admin/ver-como/:weddingId',
  adminBilling: '/admin/cobranca',
  adminPayment: '/admin/cobranca/:id',
  adminPlanners: '/admin/cerimonialistas',
  adminPlanner: '/admin/cerimonialistas/:id',
  adminPayouts: '/admin/cerimonialistas/repasses',
  adminDataRequests: '/admin/pedidos-do-titular',
  adminLog: '/admin/log',
  adminAlerts: '/admin/alertas',
  adminSettings: '/admin/configuracoes',
  /** Cadastro do cerimonialista (Cadastro e perfil RN01): o Fazer parceria do app. */
  plannerSignUp: '/cerimonialista/cadastro',
} as const;

/** Caminho da moldura mínima da equipe para um casamento específico. */
export function eventStaffWeddingPath({ weddingId }: { weddingId: string }): string {
  return `/equipe/${encodeURIComponent(weddingId)}`;
}
