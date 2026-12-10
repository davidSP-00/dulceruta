import { useState, useEffect } from 'react';
import { sb } from '../supabase.js';
import { useApp } from '../context.jsx';
import { FormModal } from '../components/Modal.jsx';
import { money, num } from '../utils.js';

const CATS = [['frapes', 'Frape'], ['fresas', 'Fresas con crema'], ['bebidas', 'Bebidas']];

export default function Productos({ setPos }) {
  const { productos, variantes, toppings, user, reload, toast } = useApp();
  const [users, setUsers] = useState([]);
  const [fm, setFm] = useState(null);

  useEffect(() => { sb.from('profiles').select('*').order('created_at').then(({ data }) => setUsers(data || [])); }, []);

  const ok = async q => { const { error } = await q; if (error) throw error; await reload(); };
  const run = async q => { try { await ok(q); } catch (e) { toast(e.message, true); } };

  // Eliminar producto: sus tamaños y recetas se borran con él; las ventas pasadas se conservan
  // (cada venta guarda el nombre y precio del producto al momento de vender).
  const eliminarProducto = async p => {
    if (!confirm(`¿Eliminar "${p.nombre}" y todos sus tamaños?\n\nLas ventas anteriores se conservan en el historial. Si solo quieres dejar de venderlo, usa "Ocultar".`)) return;
    const vids = variantes.filter(v => v.producto_id === p.id).map(v => v.id);
    try {
      await ok(sb.from('productos').delete().eq('id', p.id));
      setPos?.(s => ({ ...s, cart: s.cart.filter(l => !vids.includes(l.vid)) }));
      toast('Producto eliminado');
    } catch (e) { toast(e.message, true); }
  };

  const nuevoProducto = () => setFm({
    title: 'Nuevo producto',
    campos: [{ k: 'nombre', label: 'Nombre' }, { k: 'categoria', label: 'Categoría', type: 'select', value: 'frapes', options: CATS },
      { k: 'tamano', label: 'Primer tamaño (ej. 12oz)' }, { k: 'precio', label: 'Precio (S/)', type: 'number' }],
    onSave: async f => {
      const { data, error } = await sb.from('productos').insert({ nombre: f.nombre, categoria: f.categoria, orden: productos.length + 1 }).select().single();
      if (error) throw error;
      await ok(sb.from('variantes').insert({ producto_id: data.id, tamano: f.tamano, precio: num(f.precio) }));
    },
  });
  const editarProducto = p => setFm({ title: 'Editar producto', campos: [{ k: 'nombre', label: 'Nombre', value: p.nombre }],
    onSave: f => ok(sb.from('productos').update({ nombre: f.nombre }).eq('id', p.id)) });
  const nuevaVariante = pid => setFm({ title: 'Nuevo tamaño', campos: [{ k: 'tamano', label: 'Tamaño (ej. 12oz)' }, { k: 'precio', label: 'Precio (S/)', type: 'number' }],
    onSave: f => ok(sb.from('variantes').insert({ producto_id: pid, tamano: f.tamano, precio: num(f.precio) })) });
  const editarVariante = v => setFm({
    title: 'Editar tamaño / precio',
    campos: [{ k: 'tamano', label: 'Tamaño', value: v.tamano }, { k: 'precio', label: 'Precio (S/)', type: 'number', value: v.precio },
      { k: 'activo', label: 'Disponible', type: 'select', value: v.activo, options: [[true, 'Sí'], [false, 'No (oculto)']] }],
    onSave: f => ok(sb.from('variantes').update({ tamano: f.tamano, precio: num(f.precio), activo: f.activo === 'true' }).eq('id', v.id)),
  });
  const nuevoTopping = () => setFm({ title: 'Nuevo topping', campos: [{ k: 'nombre', label: 'Nombre' }, { k: 'precio', label: 'Precio (S/)', type: 'number', value: 1 }],
    onSave: f => ok(sb.from('toppings').insert({ nombre: f.nombre, precio: num(f.precio) })) });
  const editarTopping = t => setFm({ title: 'Editar topping', campos: [{ k: 'nombre', label: 'Nombre', value: t.nombre }, { k: 'precio', label: 'Precio (S/)', type: 'number', value: t.precio }],
    onSave: f => ok(sb.from('toppings').update({ nombre: f.nombre, precio: num(f.precio) }).eq('id', t.id)) });

  const cambiarRol = async (u, rol) => {
    const { error } = await sb.from('profiles').update({ rol }).eq('id', u.id);
    if (error) return toast(error.message, true);
    setUsers(us => us.map(x => x.id === u.id ? { ...x, rol } : x));
    toast('Rol actualizado');
  };

  return (
    <>
      <div className="section">
        <h2>Productos y precios</h2>
        <div className="toolbar"><button onClick={nuevoProducto}>+ Nuevo producto</button></div>
        <table className="resp">
          <thead><tr><th>Producto</th><th>Tamaños y precios</th><th /></tr></thead>
          <tbody>
            {productos.map(p => (
              <tr key={p.id} className={p.activo ? '' : 'void'}>
                <td data-label="Producto">{p.nombre} <span className="tag">{p.categoria}</span></td>
                <td data-label="Precios"><div className="filas">
                  {variantes.filter(v => v.producto_id === p.id).map(v => (
                    <button key={v.id} className={'sec ' + (v.activo ? '' : 'void')} style={{ margin: '.1rem' }} onClick={() => editarVariante(v)}>{v.tamano} · {money(v.precio)}</button>
                  ))}
                  <button className="ghost" onClick={() => nuevaVariante(p.id)}>+ tamaño</button>
                </div></td>
                <td className="n" data-label="">
                  <button className="ghost" onClick={() => editarProducto(p)}>Editar</button>{' '}
                  <button className="ghost" onClick={() => run(sb.from('productos').update({ activo: !p.activo }).eq('id', p.id))}>{p.activo ? 'Ocultar' : 'Mostrar'}</button>{' '}
                  <button className="ghost" style={{ color: 'var(--bad)' }} onClick={() => eliminarProducto(p)}>🗑 Eliminar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section">
        <h2>Toppings extra</h2>
        <div className="toolbar"><button onClick={nuevoTopping}>+ Nuevo topping</button></div>
        <table className="resp">
          <thead><tr><th>Topping</th><th className="n">Precio</th><th /></tr></thead>
          <tbody>
            {toppings.map(t => (
              <tr key={t.id} className={t.activo ? '' : 'void'}>
                <td data-label="Topping">{t.nombre}</td><td className="n" data-label="Precio">{money(t.precio)}</td>
                <td className="n" data-label="">
                  <button className="ghost" onClick={() => editarTopping(t)}>Editar</button>{' '}
                  <button className="ghost" onClick={() => run(sb.from('toppings').update({ activo: !t.activo }).eq('id', t.id))}>{t.activo ? 'Ocultar' : 'Mostrar'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section">
        <h2>Usuarios</h2>
        <p style={{ color: 'var(--gris)', marginTop: '-.5rem' }}>Crea usuarios nuevos en Supabase → Authentication → Users → Add user. Aquí defines su rol.</p>
        <table className="resp">
          <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th></tr></thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id}><td data-label="Nombre">{u.nombre}</td><td data-label="Correo">{u.email}</td>
                <td data-label="Rol"><select style={{ width: 'auto' }} disabled={u.id === user.id} value={u.rol} onChange={e => cambiarRol(u, e.target.value)}>
                  <option value="vendedor">vendedor</option><option value="admin">admin</option></select></td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {fm && <FormModal {...fm} onClose={() => setFm(null)} />}
    </>
  );
}
