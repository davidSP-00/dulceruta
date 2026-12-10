import { useState, useEffect, useCallback } from 'react';
import QRCode from 'qrcode';
import { sb } from '../supabase.js';
import { useApp } from '../context.jsx';

export default function Clientes() {
  const { isAdmin, toast } = useApp();
  const [data, setData] = useState(null);
  const [pend, setPend] = useState({});
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [qr, setQr] = useState('');
  const enlace = `${location.origin}/#cliente`;

  const cargar = useCallback(async () => {
    const [c, p] = await Promise.all([
      sb.from('clientes').select('id,nombre,celular,sellos_ciclo,ciclo,ultima_visita,created_at').order('nombre'),
      sb.from('premios').select('cliente_id').is('canjeado_at', null).gte('vence_at', new Date().toISOString()),
    ]);
    if (c.error) return setErr(c.error.message);
    setErr(''); setData(c.data);
    const m = {}; (p.data || []).forEach(x => { m[x.cliente_id] = (m[x.cliente_id] || 0) + 1; });
    setPend(m);
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { QRCode.toDataURL(enlace, { width: 360, margin: 1 }).then(setQr).catch(() => { }); }, [enlace]);

  const resetPin = async c => {
    const pin = prompt(`Nueva contraseña (mínimo 6 caracteres) para ${c.nombre}:`);
    if (pin === null) return;
    const { error } = await sb.rpc('fid_reset_pin', { p_cliente: c.id, p_pin: pin });
    toast(error ? error.message : 'Contraseña actualizada', !!error);
  };

  const lista = (data || []).filter(c => {
    const s = q.trim().toLowerCase();
    return !s || c.nombre.toLowerCase().includes(s) || c.celular.includes(s);
  });
  const venc = c => c.ultima_visita && new Date(c.ultima_visita) < new Date(Date.now() - 90 * 864e5) && c.sellos_ciclo < 10;

  return (
    <>
      <h2>Clientes · fidelidad</h2>
      <div className="card" style={{ marginBottom: '1rem', display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
        {qr && <img src={qr} alt="QR de la tarjeta" style={{ width: 120, borderRadius: 8 }} />}
        <div style={{ flex: 1, minWidth: 200 }}>
          <b>Enlace para que el cliente cree su tarjeta</b>
          <p className="hint" style={{ margin: '.3rem 0' }}>Imprime este QR en el mostrador: el cliente lo escanea con su cámara, se registra con su celular e instala la app.</p>
          <button className="sec" onClick={() => navigator.clipboard?.writeText(enlace).then(() => toast('Enlace copiado'))}>📋 Copiar enlace</button>
        </div>
      </div>
      <div className="toolbar">
        <input placeholder="Buscar por nombre o celular" value={q} onChange={e => setQ(e.target.value)} />
        <span>{data ? `${lista.length} clientes` : ''}</span>
      </div>
      {err && <div className="err">{err}</div>}
      {!data && !err && <div className="empty">Cargando…</div>}
      {data && !lista.length && <div className="empty">Sin clientes</div>}
      {lista.length > 0 && (
        <table className="resp">
          <thead><tr><th>Cliente</th><th>Celular</th><th>Sellos</th><th>Premios</th><th>Última visita</th><th /></tr></thead>
          <tbody>
            {lista.map(c => (
              <tr key={c.id}>
                <td data-label="Cliente"><b>{c.nombre}</b></td>
                <td data-label="Celular">{c.celular}</td>
                <td data-label="Sellos">🍓 {venc(c) ? 0 : c.sellos_ciclo}/10 {c.ciclo > 1 && <small>(tarjeta {c.ciclo})</small>}</td>
                <td data-label="Premios">{pend[c.id] ? <span className="tag ok">🎁 {pend[c.id]}</span> : '—'}</td>
                <td data-label="Última visita">{c.ultima_visita ? new Date(c.ultima_visita).toLocaleDateString('es-PE') : '—'}</td>
                <td data-label="">{isAdmin && <button className="ghost" onClick={() => resetPin(c)}>Cambiar contraseña</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
