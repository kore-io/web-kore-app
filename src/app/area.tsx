import { createContext, useContext, useMemo, type ReactNode } from 'react';

/**
 * A área em que as telas do casamento estão montadas (Colaboradora RN01 e RN09; decisões
 * 223 D2 e 224): a do casal em `/app`, com o casamento de dono, e a da colaboradora em
 * `/cerimonialista/casamentos/:weddingId`, com o casamento da rota. As mesmas telas
 * servem às duas; os links internos usam o caminho-base da área.
 */
export interface Area {
  /** O caminho-base, sem a barra final: `/app` ou `/cerimonialista/casamentos/{id}`. */
  base: string;
  /** O casamento da rota (na área da colaboradora); na do casal, vem do `/me`. */
  weddingId?: string;
  /** Quem a área serve: a versão dos textos segue a área, não o perfil ativo. */
  kind: 'couple' | 'planner';
  /**
   * O Ver como o casal do Backoffice (Backoffice - acesso RN08; decisão 403): as telas da
   * colaboradora (`kind: 'planner'`), sem escrever e com o casamento do `supportSession`.
   */
  support?: boolean;
  /**
   * Na área da colaboradora: ela saiu do casamento por escolha (Colaboradora RN05). A moldura
   * deixa de tratar o casamento que sumiu como perda de acesso (RN07).
   */
  onLeft?: () => void;
}

export const COUPLE_AREA: Area = { base: '/app', kind: 'couple' };

const AreaContext = createContext<Area>(COUPLE_AREA);

export function AreaProvider({ area, children }: { area: Area; children: ReactNode }) {
  return <AreaContext.Provider value={area}>{children}</AreaContext.Provider>;
}

export function useArea(): Area {
  return useContext(AreaContext);
}

/** O caminho da área da colaboradora de um casamento. */
export function plannerWeddingBase({ weddingId }: { weddingId: string }): string {
  return `/cerimonialista/casamentos/${encodeURIComponent(weddingId)}`;
}

/** O caminho do Ver como o casal de um casamento (decisão 316(2)). */
export function supportViewBase({ weddingId }: { weddingId: string }): string {
  return `/admin/ver-como/${encodeURIComponent(weddingId)}`;
}

/**
 * Os caminhos das telas do casamento (decisões 198, 214, 217(13), 221 e 235) a partir do
 * caminho-base. Os de envio levam as etapas na query (`?etapa=canal`, `?etapa=fila`).
 */
export function areaPaths(base: string) {
  return {
    /** O Dashboard é a raiz da área. */
    dashboard: base,
    /** Convidados › Grupos e convidados; busca e filtros na query. */
    guests: `${base}/convidados`,
    guestImport: `${base}/convidados/importar`,
    guestExport: `${base}/convidados/exportar`,
    guestTags: `${base}/convidados/tags`,
    guestTrash: `${base}/convidados/lixeira`,
    /** Novo grupo e Editar grupo (decisão 213(9)). */
    guestNew: `${base}/convidados/novo`,
    /** Envios: abre em Enviar convites (decisão 235). */
    deliveries: `${base}/envios`,
    deliveryInvites: `${base}/envios/convites`,
    deliverySaveTheDate: `${base}/envios/save-the-date`,
    deliveryReminder: `${base}/envios/lembrete`,
    /** Envios › Prazo de resposta (decisão 217(13)). */
    deliveryDeadline: `${base}/envios/prazo`,
    /** Músicas, só com a pergunta ligada (Música RN03 e RN05). */
    songs: `${base}/musicas`,
    /** Colaboradores (Papéis RN02 e RN03; Colaboradora RN05; decisão 270). */
    collaborators: `${base}/colaboradores`,
    /** Notificações, pelo sino da Topbar (decisão 217(13)). */
    notifications: `${base}/notificacoes`,
    /** Configurações › Notificações (decisão 221). */
    settingsNotifications: `${base}/configuracoes/notificacoes`,
    /** Configurações › Casamento, a rota do e-mail da exclusão (Retenção RN05; A11; E14). */
    settingsWedding: `${base}/configuracoes/casamento`,
    /** Configurações › Acesso do casal (G1 RN10; decisão 396(3)). */
    settingsAccess: `${base}/configuracoes/acesso`,
    /** Cobrança e publicação › Pagamentos (Pagamentos e arrependimento RN01; decisão 326). */
    billing: `${base}/cobranca`,
    /** Cobrança e publicação › Publicar o site (Publicar e pagar RN01; decisão 316(2)). */
    billingPublish: `${base}/cobranca/publicar`,
    /** Mudar a data de saída do ar (Data de saída RN04 e RN05; decisão 316(2); E10). */
    billingEndDate: `${base}/cobranca/data-de-saida`,
    /** Pagar com Pix (Publicar e pagar RN03; decisão 316(2)). */
    billingPix: `${base}/cobranca/pix`,
    /** Site › Editor (decisão 214): abre os Dados básicos. */
    site: `${base}/site`,
    /** Presentes (F7; decisão 381(11) e 396(4)). */
    gifts: `${base}/presentes`,
    giftsNew: `${base}/presentes/novo`,
    giftsEdit: ({ giftId }: { giftId: string }) =>
      `${base}/presentes/${encodeURIComponent(giftId)}/editar`,
    giftsDeclared: `${base}/presentes/informados`,
    giftsPixKey: `${base}/presentes/chave-pix`,
    giftsPixKeyHistory: `${base}/presentes/chave-pix/historico`,
    /** Dia do evento (F9; decisões 405 e 459(3)): Mapa de mesas e Check-in. */
    eventDay: `${base}/dia-do-evento`,
    eventDaySeating: `${base}/dia-do-evento/mapa`,
    eventDayCheckIn: `${base}/dia-do-evento/check-in`,
    /** O Painel de um grupo: link próprio, para compartilhar e para o voltar (198). */
    guestParty: ({ partyId }: { partyId: string }) =>
      `${base}/convidados/grupos/${encodeURIComponent(partyId)}`,
    guestPartyEdit: ({ partyId }: { partyId: string }) =>
      `${base}/convidados/grupos/${encodeURIComponent(partyId)}/editar`,
    /** Uma seção do Editor do site, pelo caminho dela (214). */
    siteSection: ({ section }: { section: string }) =>
      `${base}/site/${encodeURIComponent(section)}`,
  };
}

export type AreaPaths = ReturnType<typeof areaPaths>;

/** Os caminhos da área em que a tela está. */
export function useAreaPaths(): AreaPaths {
  const { base } = useArea();
  return useMemo(() => areaPaths(base), [base]);
}
