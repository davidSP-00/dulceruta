import { useState, useEffect, useCallback } from 'react';
import { sb } from '../supabase.js';
import { useApp } from '../context.jsx';
import { money, num, ymd } from '../utils.js';

export default function Gastos() {
  const { toast } = useApp();
  const hoy = ymd(new Date());
  const d0 = new Date(); d0.setDate(1);
  const [rango, setRango] = useState({ desde: ymd(d0), hasta: hoy });
  const [f, setF] = useState({ fecha: hoy, concepto: '', monto: '', nota: '' });
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const cargar = useCallback(async () => {
    const { data, error } = await sb.from('gastos').select('*')
      .gte('fecha', rango.desde).lte('fecha', rango.hasta).order('fecha', { ascending: false }).order('id', { ascending: false });
    if (error) setErr(error.message); else { setErr(''); setData(data); }
  }, [rango]);
  useEffect(() => { setData(null); cargar(); }, [cargar]);

  const guardar = async e => {
    e.preventDefault();
    const monto = num(f.monto);
    if (!f.concepto.trim() || monto <= 0) return toast('Ingresa concepto y monto', true);
    setBusy(true);
    const { error } = await sb.from('gastos').insert({ fecha: f.fecha || hoy, concepto: f.concepto.trim(), monto, nota: f.nota.trim() || null });
    setBusy(false);
    if (error) return toast('Error: ' + error.message, true);
    toast('Gasto registrado');
    setF({ ...f, concepto: '', monto: '', nota: '' });
    cargar();
  };

  const borrar = async g => {
    if (!confirm(`¿Eliminar el gasto "${g.concepto}" (${money(g.monto)})?`)) return;
    const { error } = await sb.from('gastos').delete().eq('id', g.id);
    if (error) return toast(error.message, true);
    toast('Gasto eliminado'); cargar();
  };

  return (
    <>
      <h2>Gastos</h2>
      <form className="card" onSubmit={guardar} style={{ marginBottom: '1rem' }}>
        <div className="two">
          <div><label>Fecha</label><input type="date" max={hoy} value={f.fecha} onChange={e => setF({ ...f, fecha: e.target.value })} /></div>
          <div><label>Monto (S/)</label><input inputMode="decimal" placeholder="0.00" value={f.monto} onChange={e => setF({ ...f, monto: e.target.value })} /></div>
        </div>
        <div className="two">
          <div><label>Concepto</label><input placeholder="Ej: Fresas, vasos, pasajes…" value={f.concepto} onChange={e => setF({ ...f, concepto: e.target.value })} /></div>
          <div><label>Nota</label><input placeholder="Opcional" value={f.nota} onChange={e => setF({ ...f, nota: e.target.value })} /></div>
        </div>
        <button disabled={busy} style={{ marginTop: '.6rem', width: '100%' }}>{busy ? 'Guardando…' : '＋ Agregar gasto'}</button>
      </form>
      <div className="toolbar">
        <input type="date" value={rango.desde} onChange={e => setRango({ ...rango, desde: e.target.value })} /> –
        <input type="date" value={rango.hasta} onChange={e => setRango({ ...rango, hasta: e.target.value })} />
        <span>{data ? `${data.length} gastos · ${money(data.reduce((a, g) => a + Number(g.monto), 0))}` : ''}</span>
      </div>
      {err && <div className="err">{err}</div>}
      {!data && !err && <div className="empty">Cargando…</div>}
      {data && !data.length && <div className="empty">Sin gastos en este rango</div>}
      {data?.length > 0 && (
        <table className="resp">
          <thead><tr><th>Fecha</th><th>Concepto</th><th className="n">Monto</th><th /></tr></thead>
          <tbody>
            {data.map(g => (
              <tr key={g.id}>
                <td data-label="Fecha">{g.fecha.split('-').reverse().join('/')}</td>
                <td data-label="Concepto">{g.concepto}{g.nota && <><br /><small>📝 {g.nota}</small></>}</td>
                <td className="n" data-label="Monto"><b>{money(g.monto)}</b></td>
                <td data-label=""><button className="ghost" onClick={() => borrar(g)}>Eliminar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
