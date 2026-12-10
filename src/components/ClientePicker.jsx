import { useState, useEffect } from 'react';
import { sb } from '../supabase.js';
import { useApp } from '../context.jsx';
import { Modal } from './Modal.jsx';
import QrScanner from './QrScanner.jsx';

export const QR_PREFIX = 'DULCERUTA:';

// Elegir un cliente: escanear su QR, buscar por celular/nombre o registrarlo.
// onSelect(cliente) recibe el estado: {id, nombre, celular, sellos, premios, ...}
export default function ClientePicker({ onSelect, onClose }) {
  const { toast } = useApp();
  const [tab, setTab] = useState('qr');
  const [scanKey, setScanKey] = useState(0);
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [f, setF] = useState({ nombre: '', celular: '', pin: '' });
  const [busy, setBusy] = useState(false);

  const leido = async txt => {
    const m = String(txt).startsWith(QR_PREFIX) ? String(txt).slice(QR_PREFIX.length).trim() : '';
    const { data, error } = m ? await sb.rpc('fid_por_qr', { p_qr: m }) : { data: null, error: null };
    if (error || !data) { toast('QR no reconocido', true); setScanKey(k => k + 1); return; }
    onSelect(data);
  };

  useEffect(() => {
    if (tab !== 'buscar' || q.trim().length < 2) { setRes(null); return; }
    const t = setTimeout(async () => {
      const { data, error } = await sb.rpc('fid_buscar', { p_q: q });
      if (error) toast(error.message, true); else setRes(data || []);
    }, 300);
    return () => clearTimeout(t);
  }, [q, tab, toast]);

  const registrar = async e => {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await sb.rpc('fid_registrar_staff', { p_nombre: f.nombre, p_celular: f.celular, p_pin: f.pin });
    setBusy(false);
    if (error) return toast(error.message, true);
    if (!data.ok) return toast(data.error, true);
    toast('Cliente registrado');
    onSelect(data.cliente);
  };

  return (
    <Modal onClose={onClose}>
      <h3>Cliente · tarjeta de fidelidad</h3>
      <div className="seg">
        <button className={tab === 'qr' ? 'on' : ''} onClick={() => setTab('qr')}>📷 Escanear</button>
        <button className={tab === 'buscar' ? 'on' : ''} onClick={() => setTab('buscar')}>🔎 Buscar</button>
        <button className={tab === 'nuevo' ? 'on' : ''} onClick={() => setTab('nuevo')}>＋ Nuevo</button>
      </div>
      {tab === 'qr' && <>
        <QrScanner key={scanKey} onResult={leido} />
        <p className="hint">Pide al cliente que abra su tarjeta y apunta al código QR.</p>
      </>}
      {tab === 'buscar' && <>
        <input autoFocus placeholder="Celular o nombre" value={q} onChange={e => setQ(e.target.value)} />
        <div className="plist">
          {res?.map(c => (
            <button key={c.id} className="sec prow" onClick={() => onSelect(c)}>
              <span><b>{c.nombre}</b><small>{c.celular}</small></span>
              <span>🍓 {c.sellos}/10{c.premios.length > 0 && ` · 🎁${c.premios.length}`}</span>
            </button>
          ))}
          {res && !res.length && <div className="empty">Sin resultados</div>}
        </div>
      </>}
      {tab === 'nuevo' && (
        <form onSubmit={registrar}>
          <label>Nombre</label>
          <input value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} required />
          <label>Celular (9 dígitos)</label>
          <input inputMode="numeric" maxLength={9} value={f.celular} onChange={e => setF({ ...f, celular: e.target.value.replace(/\D/g, '') })} required />
          <label>Contraseña (mínimo 6 caracteres, la elige el cliente)</label>
          <input type="password" minLength={6} maxLength={72} autoComplete="new-password" value={f.pin} onChange={e => setF({ ...f, pin: e.target.value })} required />
          <div className="acts"><button disabled={busy}>{busy ? 'Registrando…' : 'Registrar y usar'}</button></div>
        </form>
      )}
      <div className="acts"><button type="button" className="sec" onClick={onClose}>Cancelar</button></div>
    </Modal>
  );
}
