import { useState, useEffect } from 'react';
import { sb } from '../supabase.js';
import { Bars } from '../components/Modal.jsx';
import { money, ymd, startOf, endOf, METODOS, sumBy } from '../utils.js';
import { exportarExcel } from '../excel.js';
import { useApp } from '../context.jsx';

export default function Reportes() {
  const { variantes } = useApp();
  const [fid, setFid] = useState({ sellos: 0, nuevos: 0 });
  const hoy = ymd(new Date());
  const [rep, setRep] = useState({ desde: hoy, hasta: hoy });
  const [data, setData] = useState(null);
  const [gastos, setGastos] = useState([]);
  const [err, setErr] = useState('');

  const rango = tipo => {
    const d = new Date(), h = ymd(d);
    if (tipo === '7') d.setDate(d.getDate() - 6);
    if (tipo === 'mes') d.setDate(1);
    setRep({ desde: ymd(d), hasta: h });
  };

  useEffect(() => {
    setData(null);
    sb.from('ventas').select('*, venta_items(*)')
      .gte('fecha', startOf(rep.desde).toISOString()).lte('fecha', endOf(rep.hasta).toISOString())
      .eq('anulada', false).order('fecha')
      .then(({ data, error }) => error ? setErr(error.message) : (setErr(''), setData(data)));
    sb.from('gastos').select('*').gte('fecha', rep.desde).lte('fecha', rep.hasta).order('fecha')
      .then(({ data, error }) => error ? setErr(error.message) : setGastos(data));
    const d0 = startOf(rep.desde).toISOString(), d1 = endOf(rep.hasta).toISOString();
    Promise.all([
      sb.from('sellos').select('id', { count: 'exact', head: true }).gte('fecha', d0).lte('fecha', d1),
      sb.from('clientes').select('id', { count: 'exact', head: true }).gte('created_at', d0).lte('created_at', d1),
    ]).then(([s, c]) => setFid({ sellos: s.count || 0, nuevos: c.count || 0 }));
  }, [rep]);

  const premiosItems = (data || []).flatMap(v => v.venta_items).filter(i => i.producto.endsWith('(premio)'));
  const premiosVal = premiosItems.reduce((a, i) => a + Number(variantes.find(x => x.id === i.variante_id)?.precio || 0), 0);
  const fidelidad = { ...fid, premiosN: premiosItems.length, premiosVal };

  let body = err ? <div className="err">{err}</div> : <div className="empty">Cargando…</div>;
  if (data) {
    const total = data.reduce((a, v) => a + Number(v.total), 0);
    const items = data.flatMap(v => v.venta_items);
    const porDia = sumBy(data, v => ymd(new Date(v.fecha)), v => Number(v.total)).sort((a, b) => a[0] < b[0] ? -1 : 1);
    const porMetodo = sumBy(data, v => METODOS[v.metodo_pago], v => Number(v.total));
    const porProd = sumBy(items, i => `${i.producto} ${i.tamano}`, i => i.cantidad);
    const porCat = sumBy(items, i => ({ frapes: 'Frapes', bebidas: 'Bebidas' })[i.categoria] || 'Fresas con crema', i => Number(i.total));
    const nTop = items.reduce((a, i) => a + i.toppings.length * i.cantidad, 0);
    const tops = items.reduce((a, i) => a + Number(i.topping_total) * i.cantidad, 0);
    const totGastos = gastos.reduce((a, g) => a + Number(g.monto), 0);
    const neto = total - totGastos;
    const gastosPorConcepto = sumBy(gastos, g => g.concepto, g => Number(g.monto));
    const desc = data.reduce((a, v) => a + Number(v.descuento), 0);

    body = <>
      <div className="kpis">
        <div className="kpi"><small>Ventas totales</small><div>{money(total)}</div></div>
        <div className="kpi"><small>Gastos</small><div>{money(totGastos)}</div></div>
        <div className="kpi"><small>Ganancia neta (ventas − gastos)</small><div style={{ color: neto < 0 ? '#c92a2a' : '#2b8a3e' }}>{money(neto)}</div></div>
        <div className="kpi"><small>N° de ventas</small><div>{data.length}</div></div>
        <div className="kpi"><small>Ticket promedio</small><div>{money(data.length ? total / data.length : 0)}</div></div>
        <div className="kpi"><small>Toppings ({nTop})</small><div>{money(tops)}</div></div>
        <div className="kpi"><small>Descuentos</small><div>{money(desc)}</div></div>
        <div className="kpi"><small>Sellos entregados</small><div>{fid.sellos}</div></div>
        <div className="kpi"><small>Clientes nuevos</small><div>{fid.nuevos}</div></div>
        <div className="kpi"><small>Premios canjeados ({premiosItems.length})</small><div>{money(premiosVal)}</div></div>
      </div>
      <div className="cols">
        <div className="card"><h3>Ventas por día</h3><Bars items={porDia} /></div>
        <div className="card"><h3>Gastos por concepto</h3>{gastos.length ? <Bars items={gastosPorConcepto} /> : <div className="empty">Sin gastos</div>}</div>
        <div className="card"><h3>Por método de pago</h3><Bars items={porMetodo} /></div>
        <div className="card"><h3>Por categoría</h3><Bars items={porCat} /></div>
        <div className="card"><h3>Más vendidos (unidades)</h3><Bars items={porProd.slice(0, 12)} fmt={v => v + ' u.'} /></div>
      </div>
    </>;
  }

  const exportar = async () => {
    if (!data) return;
    try { await exportarExcel({ ventas: data, gastos, fidelidad, desde: rep.desde, hasta: rep.hasta }); }
    catch (e) { setErr('No se pudo generar el Excel: ' + e.message); }
  };

  return (
    <>
      <h2>Reportes</h2>
      <div className="toolbar">
        <button className="sec" onClick={() => rango('hoy')}>Hoy</button>
        <button className="sec" onClick={() => rango('7')}>7 días</button>
        <button className="sec" onClick={() => rango('mes')}>Este mes</button>
        <input type="date" value={rep.desde} onChange={e => setRep({ ...rep, desde: e.target.value })} /> –
        <input type="date" value={rep.hasta} onChange={e => setRep({ ...rep, hasta: e.target.value })} />
        <button className="sec" onClick={exportar}>⬇ Exportar Excel</button>
      </div>
      {body}
    </>
  );
}
