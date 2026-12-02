import { useEffect, useState } from 'react';

// Estado de conexion
export function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const u = () => setOn(true), d = () => setOn(false);
    window.addEventListener('online', u); window.addEventListener('offline', d);
    return () => { window.removeEventListener('online', u); window.removeEventListener('offline', d); };
  }, []);
  return on;
}

// Boton "Instalar app"
export function useInstall() {
  const [evt, setEvt] = useState(null);
  const [instalada, setInstalada] = useState(
    window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true);
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    const before = e => { e.preventDefault(); setEvt(e); };
    const done = () => { setEvt(null); setInstalada(true); };
    window.addEventListener('beforeinstallprompt', before);
    window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', before); window.removeEventListener('appinstalled', done); };
  }, []);

  const instalar = async () => {
    if (!evt) return;
    evt.prompt();
    await evt.userChoice;
    setEvt(null);
  };
  return { puede: !instalada && (Boolean(evt) || ios), ios: ios && !evt, instalar };
}

// Copia local para abrir la app sin conexion
const KEY = 'dulceruta_cache_v1';
export const guardarCache = obj => { try { localStorage.setItem(KEY, JSON.stringify(obj)); } catch { /* lleno */ } };
export const leerCache = uid => {
  try { const c = JSON.parse(localStorage.getItem(KEY)); return c?.perfil?.id === uid ? c : null; } catch { return null; }
};
