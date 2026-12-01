import { Outlet } from 'react-router';
import { useCaptureArrival } from '../features/access/hooks/use-capture-arrival';
import { useDropPixKeyHandoff } from '../features/gifts/pix-key/use-drop-pix-key-handoff';

/** Raiz das rotas: o que vale em qualquer página (a indicação e a origem da chegada). */
export function AppRoot() {
  useCaptureArrival();
  useDropPixKeyHandoff();
  return <Outlet />;
}
