import { useState, useEffect, useCallback } from 'react';
import QRCode from 'qrcode';
import { sb } from '../supabase.js';
import { useInstall } from '../pwa.js';
import logo from '../img/logo.webp';
import { Modal } from '../components/Modal.jsx';
import { QR_PREFIX } from '../components/ClientePicker.jsx';

const KEY = 'dr_cli_token', CACHE = 'dr_cli_cache';
const dia = iso => new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });
const diaYmd = s => new Date(s + 'T12:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });

export default function ClienteApp({ onPersonal }) {
  const [token, setToken] = useState(() => localStorage.getItem(KEY));
  const [t, setT] = useState(() => { try { return JSON.parse(localStorage.getItem(CACHE)); } catch { return null; } });
  const [off, setOff] = useState(false);
  const [qrImg, setQrImg] = useState('');
  const [iosHelp, setIosHelp] = useState(false);
  const inst = useInstall();

  const cargar = useCallback(async () => {
    if (!token) return;
    const { data, error } = await sb.rpc('cliente_tarjeta', { p_token: token });
    if (error) { setOff(true); return; }
    if (!data) { localStorage.removeItem(KEY); localStorage.removeItem(CACHE); setToken(null); setT(null); return; }
    setOff(false); setT(data); localStorage.setItem(CACHE, JSON.stringify(data));
  }, [token]);

  useEffect(() => {
    cargar();
    const iv = setInterval(() => { if (!document.hidden) cargar(); }, 15000);
    const vis = () => { if (!document.hidden) cargar(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, [cargar]);

  useEffect(() => {
    if (t?.qr) QRCode.toDataURL(QR_PREFIX + t.qr, { width: 520, margin: 1 }).then(setQrImg).catch(() => { });
  }, [t?.qr]);

  const salir = async () => {
    if (token) sb.rpc('cliente_cerrar_sesion', { p_token: token }).then(() => { }, () => { });
    localStorage.removeItem(KEY); localStorage.removeItem(CACHE); setToken(null); setT(null);
  };

  if (!token) return <Acceso onOk={tk => { localStorage.setItem(KEY, tk); setToken(tk); }} onPersonal={onPersonal} />;
  if (!t) return <div className="spin" />;

  const n = t.sellos;
  const faltan = n < 5 ? 5 - n : n < 10 ? 10 - n : 0;
  const meta = n < 5 ? 'tu Fresas con crema 8oz gratis' : 'tu Fresas con crema 12oz o Frape 12oz gratis';

  return (
    <div className="cli">
      <header className="cli-top">
        <img src={logo} alt="DULCERUTA" />
        <div><small>Hola,</small><b>{t.nombre}</b></div>
        {inst.puede && <button className="instalar" onClick={() => inst.ios ? setIosHelp(true) : inst.instalar()}>⬇ Instalar</button>}
      </header>
      {off && <div className="offline">📡 Sin conexión · mostrando tu último avance</div>}

      <section className="card cli-card">
        <h3>Tu tarjeta de fidelidad</h3>
        <div className="slots">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className={'slot' + (i < n ? ' on' : '') + ((i === 4 || i === 9) ? ' gift' : '')}>
              {i < n ? '🍓' : (i === 4 || i === 9) ? '🎁' : i + 1}
              {(i === 4 || i === 9) && i < n && <span className="gb">🎁</span>}
            </div>
          ))}
        </div>
        <div className="cli-meta">
          <b>{n}/10 sellos</b>
          {n >= 10 ? <span>¡Tarjeta completa! 🎉 Tu próxima compra empieza una nueva.</span>
            : <span>Te {faltan === 1 ? 'falta' : 'faltan'} <b>{faltan}</b> {faltan === 1 ? 'visita' : 'visitas'} para {meta}.</span>}
        </div>
        {t.tarjeta_vencida && <div className="err">Tu tarjeta venció por 90 días sin visitas. Tu próxima compra empieza una nueva.</div>}
        {!t.tarjeta_vencida && t.vence_tarjeta && n < 10 && n > 0 && <small className="hint">Tu tarjeta vence el {dia(t.vence_tarjeta)} si no vuelves.</small>}
      </section>

      {t.premios.length > 0 && (
        <section className="card cli-card">
          <h3>🎁 Tus premios</h3>
          {t.premios.map(p => (
            <div className="prem" key={p.id}>
              <b>{p.descripcion}</b>
              <small>{p.canjeable ? '¡Pídelo en tu próxima visita o hoy mismo en caja!' : `Canjeable desde el ${diaYmd(p.desde)}`} · vence el {dia(p.vence_at)}</small>
            </div>
          ))}
        </section>
      )}

      <section className="card cli-card qrbox">
        <h3>Tu código</h3>
        {qrImg ? <img src={qrImg} alt="Código QR" /> : <div className="spin" style={{ margin: '2rem auto' }} />}
        <p className="hint">Muéstralo en caja para sumar tu sello o canjear tu premio.</p>
      </section>

      <section className="card cli-card">
        <h3>Cómo funciona</h3>
        <ul className="reglas">
          <li>Compra desde <b>S/ 8</b> y suma 1 sello (máximo 1 por día).</li>
          <li><b>Sello 5:</b> Fresas con crema 8oz gratis.</li>
          <li><b>Sello 10:</b> Fresas con crema 12oz o Frape 12oz gratis.</li>
          <li>Los premios se canjean desde tu visita siguiente y duran 30 días.</li>
          <li>El canje no suma sello. Tu tarjeta se reinicia tras 90 días sin visitas.</li>
        </ul>
        {t.visitas.length > 0 && <small className="hint">Últimas visitas: {t.visitas.map(dia).join(' · ')}</small>}
      </section>

      <div className="cli-foot">
        <button className="ghost" onClick={salir}>Cerrar sesión</button>
        <button className="ghost corner-s" onClick={onPersonal}>Personal</button>
      </div>

      {iosHelp && (
        <Modal onClose={() => setIosHelp(false)}>
          <h3>Instalar en iPhone</h3>
          <p>1. Abre esta página en <b>Safari</b>.<br />2. Toca <b>Compartir</b> (⬆️).<br />3. Elige <b>Agregar a pantalla de inicio</b>.</p>
          <div className="acts"><button onClick={() => setIosHelp(false)}>Entendido</button></div>
        </Modal>
      )}
    </div>
  );
}

function Acceso({ onOk, onPersonal }) {
  const [modo, setModo] = useState('login');
  const [f, setF] = useState({ nombre: '', celular: '', pin: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const enviar = async e => {
    e.preventDefault();
    setBusy(true); setErr('');
    const { data, error } = modo === 'login'
      ? await sb.rpc('cliente_login', { p_celular: f.celular, p_pin: f.pin })
      : await sb.rpc('cliente_registrar', { p_nombre: f.nombre, p_celular: f.celular, p_pin: f.pin });
    setBusy(false);
    if (error) return setErr('No se pudo conectar. Revisa tu internet.');
    if (!data.ok) return setErr(data.error);
    onOk(data.token);
  };

  return (
    <div className="login-wrap">
      <button type="button" className="ghost corner" onClick={onPersonal}>Personal</button>
      <form className="login" onSubmit={enviar}>
        <img className="logo-l" src={logo} alt="DULCERUTA" />
        <p>{modo === 'login' ? 'Entra a tu tarjeta de fidelidad' : 'Crea tu tarjeta · 10 sellos y 2 premios 🍓'}</p>
        {modo === 'registro' && <>
          <label>Tu nombre</label>
          <input required autoComplete="name" value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} />
        </>}
        <label>Celular</label>
        <input required inputMode="numeric" autoComplete="tel" maxLength={9} placeholder="9XXXXXXXX" value={f.celular}
          onChange={e => setF({ ...f, celular: e.target.value.replace(/\D/g, '') })} />
        <label>{modo === 'login' ? 'Contraseña' : 'Elige una contraseña (mínimo 6 caracteres)'}</label>
        <input required type="password" minLength={modo === 'login' ? undefined : 6} maxLength={72} autoComplete={modo === 'login' ? 'current-password' : 'new-password'}
          value={f.pin} onChange={e => setF({ ...f, pin: e.target.value })} />
        <div className="priv">
          <span className="lock">🔒</span>
          <div>
            <b>Tus datos están protegidos</b>
            <small>Tu celular solo sirve para identificar tu tarjeta de fidelidad: no lo compartimos con terceros y solo lo ve el personal autorizado de DULCERUTA. Tu contraseña se guarda cifrada y nadie puede verlo. Tu código QR no contiene tu número.</small>
          </div>
        </div>
        <button disabled={busy}>{busy ? 'Un momento…' : modo === 'login' ? 'Entrar' : 'Crear mi tarjeta'}</button>
        <div className="err">{err}</div>
        <button type="button" className="ghost" onClick={() => { setModo(modo === 'login' ? 'registro' : 'login'); setErr(''); }}>
          {modo === 'login' ? 'Aún no tengo tarjeta · Registrarme' : 'Ya tengo tarjeta · Entrar'}
        </button>
      </form>
    </div>
  );
}
