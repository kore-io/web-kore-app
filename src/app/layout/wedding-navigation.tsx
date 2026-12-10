import { NavItem } from '@kore-io/design';
import {
  CalendarCheck,
  CreditCard,
  Gift,
  Globe,
  LayoutDashboard,
  Music,
  Send,
  UserPlus,
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useMatch } from 'react-router';
import type { AreaPaths } from '../area';

/**
 * Os itens do casamento na Sidebar (Dashboard, Convidados, Envios, Site, Músicas, Cobrança e
 * publicação e Colaboradores), nas duas molduras: a do casal (`/app`) e a da colaboradora
 * (`/cerimonialista/casamentos/:id`; Colaboradora RN02). Músicas só com a pergunta de música ligada (Música RN03).
 */
export function WeddingNavigation({
  area,
  songsEnabled,
  eventDayEnabled = true,
}: {
  area: AreaPaths;
  songsEnabled: boolean;
  /** Mapa de mesas RN01 e decisão 463(4): oculto para quem não tem a ação (vendedor colaborador). */
  eventDayEnabled?: boolean;
}) {
  const { t } = useTranslation('layout');
  // O Dashboard só na raiz: telas sem item na Sidebar não marcam nada.
  const onDashboard = useMatch({ path: area.dashboard, end: true }) !== null;
  const onGuests = useMatch({ path: area.guests, end: false }) !== null;
  const onSite = useMatch({ path: area.site, end: false }) !== null;
  const onGifts = useMatch({ path: area.gifts, end: false }) !== null;
  const onEventDay = useMatch({ path: area.eventDay, end: false }) !== null;
  const onDeliveries = useMatch({ path: area.deliveries, end: false }) !== null;
  const onSongs = useMatch({ path: area.songs, end: false }) !== null;
  // Cobrança e publicação marca também o Publicar e o Pix (Pagamentos RN01; E6).
  const onBilling = useMatch({ path: area.billing, end: false }) !== null;
  const onCollaborators = useMatch({ path: area.collaborators, end: false }) !== null;
  return (
    <>
      <NavItem asChild icon={<LayoutDashboard />} current={onDashboard}>
        <Link to={area.dashboard}>{t('nav.dashboard')}</Link>
      </NavItem>
      <NavItem asChild icon={<Users />} current={onGuests}>
        <Link to={area.guests}>{t('nav.guests')}</Link>
      </NavItem>
      <NavItem asChild icon={<Send />} current={onDeliveries}>
        <Link to={area.deliveries}>{t('nav.deliveries')}</Link>
      </NavItem>
      <NavItem asChild icon={<Globe />} current={onSite}>
        <Link to={area.site}>{t('nav.site')}</Link>
      </NavItem>
      <NavItem asChild icon={<Gift />} current={onGifts}>
        <Link to={area.gifts}>{t('nav.gifts')}</Link>
      </NavItem>
      {eventDayEnabled && (
        <NavItem asChild icon={<CalendarCheck />} current={onEventDay}>
          <Link to={area.eventDay}>{t('nav.eventDay')}</Link>
        </NavItem>
      )}
      {songsEnabled && (
        <NavItem asChild icon={<Music />} current={onSongs}>
          <Link to={area.songs}>{t('nav.songs')}</Link>
        </NavItem>
      )}
      <NavItem asChild icon={<CreditCard />} current={onBilling}>
        <Link to={area.billing}>{t('nav.billing')}</Link>
      </NavItem>
      <NavItem asChild icon={<UserPlus />} current={onCollaborators}>
        <Link to={area.collaborators}>{t('nav.collaborators')}</Link>
      </NavItem>
    </>
  );
}
