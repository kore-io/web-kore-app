/**
 * TODO(card-64): Rascunho do compromisso de confidencialidade da equipe do evento
 * (Pena item 49; decisões 410(7), 417(5) e 459(10)).
 * Texto sujeito à revisão jurídica no card 64 — conferir antes da release em production.
 * As marcações `[ADV]` foram omitidas; o título e a marcação da tela não mudam.
 */
export interface ConfidentialityClause {
  title: string;
  body: string;
}

export const EVENT_STAFF_CONFIDENTIALITY_TITLE =
  'Compromisso de confidencialidade da equipe do evento';

export function eventStaffConfidentialityIntro({ couple }: { couple: string }): string {
  return `Ao aceitar, você se compromete com o seguinte, em relação ao casamento de ${couple.replace(/\s+&\s+/g, ' e ')}:`;
}

export const EVENT_STAFF_CONFIDENTIALITY_CLAUSES: readonly ConfidentialityClause[] = [
  {
    title: '1. O que você vai ver.',
    body: 'Nome dos convidados, o grupo, a resposta de cada pessoa (confirmou, recusou ou não respondeu), a mesa e a hora da chegada. São dados pessoais dos convidados.',
  },
  {
    title: '2. Para que serve.',
    body: 'Você usa esses dados só para o trabalho do dia do evento: receber os convidados, marcar quem chegou e mudar alguém de mesa. Não usa para outra finalidade.',
  },
  {
    title: '3. Sem cópia.',
    body: 'Você não copia, não fotografa a tela, não baixa, não anota nem repassa a lista, nem em parte. Não guarda nenhum dado do casamento no seu aparelho.',
  },
  {
    title: '4. Sem compartilhar.',
    body: 'Você não mostra nem conta a ninguém quem foi convidado, quem respondeu o quê ou onde cada pessoa se senta, a não ser a quem está com você na equipe do mesmo evento.',
  },
  {
    title: '5. Conta só sua.',
    body: 'Você entra com a sua conta e não empresta o acesso a ninguém. Ao terminar o trabalho, sai da conta.',
  },
  {
    title: '6. Só neste casamento.',
    body: 'O acesso vale só para este casamento e só no período do evento. Você não tenta ver outros dados nem outros casamentos.',
  },
  {
    title: '7. Registro.',
    body: 'O Kore registra o que você faz no sistema (marcar chegada, mudar de mesa), com a hora e o endereço de rede (IP), para o casal e o Kore poderem conferir o que aconteceu.',
  },
  {
    title: '8. Se algo der errado.',
    body: 'Se o aparelho for perdido ou roubado, ou se um dado vazar, você avisa o Kore na hora, em suporte@kore.com.br, e quem convidou você.',
  },
  {
    title: '9. Depois do evento.',
    body: 'O dever de sigilo continua depois que o seu acesso termina.',
  },
  {
    title: '10. O acesso pode acabar.',
    body: 'Quem convidou você, ou o casal, pode remover o seu acesso a qualquer hora, e o Kore pode suspendê-lo.',
  },
  {
    title: '11. Quem é quem.',
    body: 'O Kore dá a ferramenta; não contrata nem paga você, e você não vira funcionário nem representante do Kore. Quem trabalha com você é quem convidou.',
  },
  {
    title: '12. Consequências.',
    body: 'Quebrar este compromisso pode levar à remoção do acesso e à responsabilidade prevista em lei (inclusive pela LGPD).',
  },
];
