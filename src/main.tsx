import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/index.css';
import App from './App';

// A page left open across a release asks for files that no longer exist: load the new version, once.
window.addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('reloaded-for-update') ?? 0);
  if (!navigator.onLine || Date.now() - last < 60_000) return;
  e.preventDefault();
  sessionStorage.setItem('reloaded-for-update', String(Date.now()));
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
