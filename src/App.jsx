import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { sb } from './supabase.js';
import { useOnline, useInstall, guardarCache, leerCache } from './pwa.js';
import logo from './img/logo.webp';
import { AppCtx, useToast } from './context.jsx';
import Login from './components/Login.jsx';
import { Modal } from './components/Modal.jsx';
import Vender from './views/Vender.jsx';
import Historial from './views/Historial.jsx';
import Reportes from './views/Reportes.jsx';
import Inventario from './views/Inventario.jsx';
import Productos from './views/Productos.jsx';
import Gastos from './views/Gastos.jsx';
import Clientes from './views/Clientes.jsx';
import ClienteApp from './cliente/ClienteApp.jsx';

const TABS = [
  ['vender', '🛒', 'Vender', false], ['historial', '🧾', 'Historial', false], ['clientes', '🎁', 'Clientes', false],
  ['gastos', '💸', 'Gastos', true], ['reportes', '📊', 'Reportes', true], ['inventario', '📦', 'Inventario', true], ['productos', '🍓', 'Productos', true],
];
const VISTAS = { vender: Vender, historial: Historial, clientes: Clientes, gastos: Gastos, reportes: Reportes, inventario: Inventario, productos: Productos };
const POS0 = { cart: [], cat: 'frapes', metodo: 'efectivo', descuento: '', recibido: '', nota: '', cliente: null };

export default function App() {
  const [toastState, toast] = useToast();
  const [session, setSession] = useState(undefined); // undefined = cargando
  const [perfil, setPerfil] = useState(null);
  const [cat, setCat] = useState({ productos: [], variantes: [], toppings: [], insumos: [], recetas: [] });
  const [aviso, setAviso] = useState('');
  const [tab, setTab] = useState('vender');
  const [pos, setPos] = useState(POS0);
  const [iosHelp, setIosHelp] = useState(false);
  const [modo, setModo] = useState(() => {
    // Por defecto la pantalla inicial es la del cliente; el personal entra por un acceso discreto.
    if (location.hash === '#cliente') localStorage.setItem('dr_modo', 'cliente');
    if (location.hash === '#personal') localStorage.setItem('dr_modo', 'personal');
    const hayCuenta = Object.keys(localStorage).some(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
    return localStorage.getItem('dr_modo') === 'personal' || (hayCuenta && localStorage.getItem('dr_modo') !== 'cliente') ? 'personal' : 'cliente';
  });
  const online = useOnline();
  const inst = useInstall();
  const perfilRef = useRef(null);
  perfilRef.current = perfil;

  const reload = useCallback(async () => {
    const [p, v, t, i, r] = await Promise.all([
      sb.from('productos').select('*').order('orden').order('id'),
      sb.from('variantes').select('*').order('precio'),
      sb.from('toppings').select('*').order('id'),
      sb.from('insumos').select('*').order('nombre'),
      sb.from('recetas').select('*'),
    ]);
    for (const x of [p, v, t, i, r]) if (x.error) throw x.error;
    const c = { productos: p.data, variantes: v.data, toppings: t.data, insumos: i.data, recetas: r.data };
    setCat(c);
    if (perfilRef.current) guardarCache({ perfil: perfilRef.current, cat: c });
    return c;
  }, []);

  // sesion
  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // perfil + catalogo al iniciar sesion (con copia local para abrir sin internet)
  useEffect(() => {
    if (!session) { setPerfil(null); setPos(POS0); return; }
    (async () => {
      const uid = session.user.id;
      try {
        const { data, error } = await sb.from('profiles').select('*').eq('id', uid).single();
        if (error && error.code === 'PGRST116') { setAviso('Tu usuario no tiene perfil. Revisa supabase/schema.sql'); await sb.auth.signOut(); return; }
        if (error) throw error;
        const c = await reload();
        guardarCache({ perfil: data, cat: c });
        setAviso(''); setTab('vender'); setPerfil(data);
      } catch (e) {
        const c = leerCache(uid);
        if (c) { setCat(c.cat); setPerfil(c.perfil); setAviso(''); setTab('vender'); toast('Modo sin conexión: datos guardados'); return; }
        setAviso('No se pudo cargar: ' + e.message); await sb.auth.signOut();
      }
    })();
  }, [session?.user?.id, reload, toast]);

  const ctx = useMemo(() => ({ ...cat, perfil, user: session?.user, isAdmin: perfil?.rol === 'admin', online, reload, toast }), [cat, perfil, session, online, reload, toast]);

  if (modo === 'cliente') {
    return <ClienteApp onPersonal={() => { localStorage.setItem('dr_modo', 'personal'); history.replaceState(null, '', location.pathname); setModo('personal'); }} />;
  }
  if (session === undefined || (session && !perfil && !aviso)) return <div className="spin" />;
  if (!session || !perfil) return <><Login aviso={aviso} onCliente={() => { localStorage.setItem('dr_modo', 'cliente'); setModo('cliente'); }} /><Toast t={toastState} /></>;

  const Vista = VISTAS[tab];
  return (
    <AppCtx.Provider value={ctx}>
      <div className="shell">
        <header className="top">
          <img className="logo-h" src={logo} alt="DULCERUTA" /><span className="sp" />
          {inst.puede && (
            <button className="instalar" onClick={() => inst.ios ? setIosHelp(true) : inst.instalar()}>⬇ Instalar</button>
          )}
          <span className="who">{perfil.nombre}<br />{perfil.rol}</span>
          <button onClick={() => sb.auth.signOut()}>Salir</button>
        </header>
        {iosHelp && (
          <Modal onClose={() => setIosHelp(false)}>
            <h3>Instalar en iPhone</h3>
            <p>1. Abre esta página en <b>Safari</b>.<br />2. Toca el botón <b>Compartir</b> (⬆️).<br />3. Elige <b>Agregar a pantalla de inicio</b>.</p>
            <div className="acts"><button onClick={() => setIosHelp(false)}>Entendido</button></div>
          </Modal>
        )}
        <nav className="tabs">
          {TABS.filter(t => !t[3] || ctx.isAdmin).map(t => (
            <button key={t[0]} className={tab === t[0] ? 'on' : ''} onClick={() => setTab(t[0])}>
              <span className="ic">{t[1]}</span>{t[2]}
            </button>
          ))}
        </nav>
        <main id="main">
          {!online && <div className="offline">📡 Sin conexión · no se pueden registrar ventas</div>}
          <Vista pos={pos} setPos={setPos} />
        </main>
      </div>
      <Toast t={toastState} />
    </AppCtx.Provider>
  );
}

function Toast({ t }) {
  return <div id="toast" className={t ? 'show' + (t.bad ? ' bad' : '') : ''}>{t?.msg}</div>;
}
