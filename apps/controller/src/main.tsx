import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { setOptionalConsentSaver } from '@uq-stage/shared';
import { saveOptional } from './lib/consent';
// The ported StagePhone uses <i class="bi bi-…"> glyph classes — bundle the
// icon font (CSS + woff2s via Vite) so every glyph renders; without it every
// icon is an empty box.
import 'bootstrap-icons/font/bootstrap-icons.css';
import './styles.css';

setOptionalConsentSaver(saveOptional);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
