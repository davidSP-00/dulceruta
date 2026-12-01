import { useState, useEffect, useCallback, useMemo } from 'react';
import { sb } from './supabase.js';
import { AppCtx, useToast } from './context.jsx';
import Login from './components/Login.jsx';
import Vender from './views/Vender.jsx';
import Historial from './views/Historial.jsx';
import Reportes from './views/Reportes.jsx';
import Inventario from './views/Inventario.jsx';
import Productos from './views/Productos.jsx';

const TABS = [
  ['vender', '🛒', 'Vender', false], ['historial', '🧾', 'Historial', false],
  ['reportes', '📊', 'Reportes', true], ['inventario', '📦', 'Inventario', true], ['productos', '🍓', 'Productos', true],
];
const VISTAS = { vender: Vender, historial: Historial, reportes: Reportes, inventario: Inventario, productos: Productos };
const POS0 = { cart: [], cat: 'frapes', metodo: 'efectivo', descuento: '', recibido: '', nota: '' };

export default function App() {
  const [toastState, toast] = useToast();
  const [session, setSession] = useState(undefined); // undefined = cargando
  const [perfil, setPerfil] = useState(null);
  const [cat, setCat] = useState({ productos: [], variantes: [], toppings: [], insumos: [], recetas: [] });
  const [aviso, setAviso] = useState('');
  const [tab, setTab] = useState('vender');
  const [pos, setPos] = useState(POS0);

  const reload = useCallback(async () => {
    const [p, v, t, i, r] = await Promise.all([
      sb.from('productos').select('*').order('orden').order('id'),
      sb.from('variantes').select('*').order('precio'),
      sb.from('toppings').select('*').order('id'),
      sb.from('insumos').select('*').order('nombre'),
      sb.from('recetas').select('*'),
    ]);
    for (const x of [p, v, t, i, r]) if (x.error) throw x.error;
    setCat({ productos: p.data, variantes: v.data, toppings: t.data, insumos: i.data, recetas: r.data });
  }, []);

  // sesion
  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // perfil + catalogo al iniciar sesion
  useEffect(() => {
    if (!session) { setPerfil(null); setPos(POS0); return; }
    (async () => {
      const { data, error } = await sb.from('profiles').select('*').eq('id', session.user.id).single();
      if (error) { setAviso('Tu usuario no tiene perfil. Revisa supabase/schema.sql'); await sb.auth.signOut(); return; }
      try { await reload(); } catch (e) { setAviso('Error al cargar datos: ' + e.message); await sb.auth.signOut(); return; }
      setAviso(''); setTab('vender'); setPerfil(data);
    })();
  }, [session?.user?.id, reload]);

  const ctx = useMemo(() => ({ ...cat, perfil, user: session?.user, isAdmin: perfil?.rol === 'admin', reload, toast }), [cat, perfil, session, reload, toast]);

  if (session === undefined || (session && !perfil && !aviso)) return <div className="spin" />;
  if (!session || !perfil) return <><Login aviso={aviso} /><Toast t={toastState} /></>;

  const Vista = VISTAS[tab];
  return (
    <AppCtx.Provider value={ctx}>
      <div className="shell">
        <header className="top">
          <span className="brand">🍓 DULCERUTA</span><span className="sp" />
          <span className="who">{perfil.nombre}<br />{perfil.rol}</span>
          <button onClick={() => sb.auth.signOut()}>Salir</button>
        </header>
        <nav className="tabs">
          {TABS.filter(t => !t[3] || ctx.isAdmin).map(t => (
            <button key={t[0]} className={tab === t[0] ? 'on' : ''} onClick={() => setTab(t[0])}>
              <span className="ic">{t[1]}</span>{t[2]}
            </button>
          ))}
        </nav>
        <main id="main"><Vista pos={pos} setPos={setPos} /></main>
      </div>
      <Toast t={toastState} />
    </AppCtx.Provider>
  );
}

function Toast({ t }) {
  return <div id="toast" className={t ? 'show' + (t.bad ? ' bad' : '') : ''}>{t?.msg}</div>;
}
