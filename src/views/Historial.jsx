import { useState, useEffect, useCallback } from 'react';
import { sb } from '../supabase.js';
import { useApp } from '../context.jsx';
import ClientePicker from '../components/ClientePicker.jsx';
import { money, ymd, startOf, endOf, hora, METODOS } from '../utils.js';

export default function Historial() {
  const { isAdmin, reload, toast } = useApp();
  const [fecha, setFecha] = useState(ymd(new Date()));
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [asignar, setAsignar] = useState(null);

  const cargar = useCallback(async () => {
    const { data, error } = await sb.from('ventas').select('*, venta_items(*)')
      .gte('fecha', startOf(fecha).toISOString()).lte('fecha', endOf(fecha).toISOString())
      .order('fecha', { ascending: false });
    if (error) setErr(error.message); else { setErr(''); setData(data); }
  }, [fecha]);
  useEffect(() => { setData(null); cargar(); }, [cargar]);

  const anular = async id => {
    if (!confirm(`¿Anular la venta #${id}? Se devolverá el stock.`)) return;
    const { error } = await sb.rpc('anular_venta', { p_id: id });
    if (error) return toast(error.message, true);
    toast('Venta anulada'); await reload(); cargar();
  };

  const asignarCliente = async c => {
    const id = asignar; setAsignar(null);
    const { data, error } = await sb.rpc('fid_asignar_venta', { p_venta: id, p_cliente: c.id });
    if (error) return toast(error.message, true);
    toast(data.sello_venta ? `Sello sumado a ${data.nombre}: ${data.sellos}/10` : 'Cliente asignado (no suma sello: compra menor a S/ 8 o ya tiene sello ese día)');
    cargar();
  };

  const validas = (data || []).filter(v => !v.anulada);
  return (
    <>
      <h2>Historial de ventas</h2>
      <div className="toolbar">
        <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} />
        <span>{validas.length} ventas · {money(validas.reduce((a, v) => a + Number(v.total), 0))}</span>
      </div>
      {err && <div className="err">{err}</div>}
      {!data && !err && <div className="empty">Cargando…</div>}
      {data && !data.length && <div className="empty">Sin ventas este día</div>}
      {data?.length > 0 && (
        <table className="resp">
          <thead><tr><th>#</th><th>Hora</th><th>Detalle</th><th>Pago</th><th className="n">Total</th><th /></tr></thead>
          <tbody>
            {data.map(v => (
              <tr key={v.id} className={v.anulada ? 'void' : ''}>
                <td data-label="Venta">#{v.id}</td><td data-label="Hora">{hora(v.fecha)}</td>
                <td data-label="Detalle">
                  {v.venta_items.map(i => <div key={i.id}>{i.cantidad}× {i.producto} {i.tamano}{i.toppings.length ? ` (+${i.toppings.length} top.)` : ''}</div>)}
                  {v.nota && <small>📝 {v.nota}</small>}
                </td>
                <td data-label="Pago"><span className="tag">{METODOS[v.metodo_pago]}</span> {v.cliente_id && <span className="tag ok">🍓</span>}</td>
                <td className="n" data-label="Total"><b>{money(v.total)}</b></td>
                <td data-label="">{v.anulada ? <span className="tag bad">Anulada</span> : <>
                  {!v.cliente_id && <button className="ghost" onClick={() => setAsignar(v.id)}>＋ Cliente</button>}
                  {isAdmin && <button className="ghost" onClick={() => anular(v.id)}>Anular</button>}
                </>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {asignar && <ClientePicker onClose={() => setAsignar(null)} onSelect={asignarCliente} />}
    </>
  );
}
