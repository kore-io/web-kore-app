import { Navigate } from 'react-router';
import { useAreaPaths } from '../area';

/** No Ver como o casal, o endereço sem tela vai ao Dashboard do casal visto (decisão 403(5)). */
export function SupportDashboardRedirect() {
  const { dashboard } = useAreaPaths();
  return <Navigate to={dashboard} replace />;
}
