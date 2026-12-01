import { useState } from 'react';
import { sb } from '../supabase.js';
import { useApp } from '../context.jsx';
import { FormModal } from '../components/Modal.jsx';
import { num } from '../utils.js';

export default function Inventario() {
  const { insumos, variantes, productos, recetas, reload, toast } = useApp();
  const [fm, setFm] = useState(null);

  const guardar = async q => { const { error } = await q; if (error) throw error; await reload(); };
  const recDe = vid => recetas.filter(r => r.variante_id === vid)
    .map(r => `${insumos.find(i => i.id === r.insumo_id)?.nombre} ×${r.cantidad}`).join(', ') || '—';

  const camposInsumo = i => [
    { k: 'nombre', label: 'Nombre', value: i?.nombre },
    { k: 'unidad', label: 'Unidad (und, kg, L…)', value: i?.unidad ?? 'und' },
    { k: 'stock', label: 'Stock actual', type: 'number', value: i?.stock ?? 0 },
    { k: 'stock_minimo', label: 'Stock mínimo (alerta)', type: 'number', value: i?.stock_minimo ?? 0 },
  ];
  const payload = f => ({ nombre: f.nombre, unidad: f.unidad, stock: num(f.stock), stock_minimo: num(f.stock_minimo) });

  const nuevo = () => setFm({ title: 'Nuevo insumo', campos: camposInsumo(), onSave: f => guardar(sb.from('insumos').insert(payload(f))) });
  const editar = i => setFm({ title: 'Editar insumo', campos: camposInsumo(i), onSave: f => guardar(sb.from('insumos').update(payload(f)).eq('id', i.id)) });
  const ingreso = i => setFm({
    title: `Ingreso de ${i.nombre}`, campos: [{ k: 'c', label: `Cantidad comprada (${i.unidad})`, type: 'number' }],
    onSave: f => guardar(sb.from('insumos').update({ stock: Number(i.stock) + num(f.c) }).eq('id', i.id)),
  });
  const borrar = async i => {
    if (!confirm('¿Eliminar insumo y sus recetas?')) return;
    try { await guardar(sb.from('insumos').delete().eq('id', i.id)); } catch (e) { toast(e.message, true); }
  };
  const receta = vid => setFm({
    title: 'Receta (0 = no usa)',
    campos: insumos.map(i => ({ k: 'i' + i.id, label: `${i.nombre} (${i.unidad}) por unidad vendida`, type: 'number',
      value: recetas.find(r => r.variante_id === vid && r.insumo_id === i.id)?.cantidad ?? 0 })),
    onSave: async f => {
      for (const i of insumos) {
        const c = num(f['i' + i.id]);
        const { error } = c > 0
          ? await sb.from('recetas').upsert({ variante_id: vid, insumo_id: i.id, cantidad: c }, { onConflict: 'variante_id,insumo_id' })
          : await sb.from('recetas').delete().eq('variante_id', vid).eq('insumo_id', i.id);
        if (error) throw error;
      }
      await reload();
    },
  });

  return (
    <>
      <div className="section">
        <h2>Insumos</h2>
        <div className="toolbar"><button onClick={nuevo}>+ Nuevo insumo</button></div>
        <table className="resp">
          <thead><tr><th>Insumo</th><th className="n">Stock</th><th className="n">Mínimo</th><th /></tr></thead>
          <tbody>
            {insumos.map(i => {
              const bajo = Number(i.stock) <= Number(i.stock_minimo);
              return (
                <tr key={i.id} className={bajo ? 'low' : ''}>
                  <td data-label="Insumo">{i.nombre} {bajo && <span className="tag bad">Stock bajo</span>}</td>
                  <td className="n" data-label="Stock"><b>{Number(i.stock)}</b> {i.unidad}</td>
                  <td className="n" data-label="Mínimo">{Number(i.stock_minimo)}</td>
                  <td className="n" data-label="">
                    <button className="sec" onClick={() => ingreso(i)}>+ Ingreso</button>{' '}
                    <button className="ghost" onClick={() => editar(i)}>Editar</button>{' '}
                    <button className="ghost" onClick={() => borrar(i)}>🗑</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="section">
        <h2>Recetas (consumo por venta)</h2>
        <p style={{ color: 'var(--gris)', marginTop: '-.5rem' }}>Define cuánto insumo gasta cada producto; el stock baja solo al vender.</p>
        <table className="resp">
          <thead><tr><th>Producto</th><th>Consume</th><th /></tr></thead>
          <tbody>
            {variantes.filter(v => v.activo).map(v => (
              <tr key={v.id}>
                <td data-label="Producto">{productos.find(p => p.id === v.producto_id)?.nombre} {v.tamano}</td>
                <td data-label="Consume">{recDe(v.id)}</td>
                <td className="n" data-label=""><button className="ghost" onClick={() => receta(v.id)}>Editar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {fm && <FormModal {...fm} onClose={() => setFm(null)} />}
    </>
  );
}
