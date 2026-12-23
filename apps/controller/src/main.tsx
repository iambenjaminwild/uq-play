import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
// direct subpath — the package index re-exports StagePhone and would pull
// the whole stage bundle into the entry chunk
import { setOptionalConsentSaver } from '@uq-stage/shared/consent';
import { saveOptional } from './lib/consent';
import { watchChunkFailures } from './lib/chunkLoad';
// The ported StagePhone uses <i class="bi bi-…"> glyph classes — bundle the
// icon font (CSS + woff2s via Vite) so every glyph renders; without it every
// icon is an empty box.
import 'bootstrap-icons/font/bootstrap-icons.css';
import './styles.css';

setOptionalConsentSaver(saveOptional);
watchChunkFailures();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
