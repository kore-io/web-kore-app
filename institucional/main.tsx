import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { InstitutionalApp } from '../src/institucional/institutional-app';
import { isReferralPath } from '../src/institucional/referral-redirect';
import '../src/institucional/i18n';
import '../src/institucional/institucional.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/nunito-sans/400.css';
import '@fontsource/nunito-sans/600.css';
import '@fontsource/nunito-sans/700.css';

const root = document.getElementById('root');
if (!root) throw new Error('Elemento #root não encontrado no institucional/index.html');

const app = (
  <StrictMode>
    <InstitutionalApp />
  </StrictMode>
);

// No build pré-renderizado (decisão 372), `#root` já chega com o HTML da página e hidrata
// por cima; no dev (5175) e no fallback de `/i/{código}` (sugestão 3 do Crivo no I5), monta
// sem hidratar para evitar divergência #418 do React contra o HTML do Início.
if (root.hasChildNodes() && !isReferralPath({ pathname: window.location.pathname })) {
  hydrateRoot(root, app);
} else {
  createRoot(root).render(app);
}
