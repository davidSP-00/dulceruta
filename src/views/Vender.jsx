import { useState } from 'react';
import { sb } from '../supabase.js';
import logo from '../img/logo.webp';
import { useApp } from '../context.jsx';
import { Modal } from '../components/Modal.jsx';
import { money, num, METODOS, ICONOS_PAGO, emojiDe, vibrar, fechaHora, ymd } from '../utils.js';

export default function Vender({ pos, setPos }) {
  const { productos, variantes, toppings, reload, toast, online } = useApp();
  const { cart, cat, metodo, descuento, recibido, nota, fecha = '' } = pos;
  const hoy = ymd(new Date());
  const esPasada = fecha !== '' && fecha < hoy;
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [open, setOpen] = useState(false);   // panel del pedido (movil)
  const [popId, setPopId] = useState(null);
  const set = patch => setPos(p => ({ ...p, ...(typeof patch === 'function' ? patch(p) : patch) }));

  const tops = toppings.filter(t => t.activo);
  const precioTop = id => Number(toppings.find(t => t.id === id)?.precio || 0);
  const lineaTotal = l => (l.precio + l.toppings.reduce((a, id) => a + precioTop(id), 0)) * l.cant;
  const subtotal = cart.reduce((a, l) => a + lineaTotal(l), 0);
  const desc = Math.min(Math.max(num(descuento), 0), subtotal);
  const total = subtotal - desc;
  const vuelto = Math.max(num(recibido) - total, 0);
  const unidades = cart.reduce((a, l) => a + l.cant, 0);
  const enCarrito = vid => cart.filter(l => l.vid === vid).reduce((a, l) => a + l.cant, 0);

  const updLine = (i, fn) => set(p => ({ cart: p.cart.map((l, k) => k === i ? fn(l) : l).filter(l => l.cant > 0) }));

  const agregar = v => {
    const p = productos.find(x => x.id === v.producto_id);
    vibrar(); setPopId(v.id); setTimeout(() => setPopId(null), 260);
    set(s => {
      const i = s.cart.findIndex(l => l.vid === v.id && l.toppings.length === 0);
      if (i >= 0) return { cart: s.cart.map((l, k) => k === i ? { ...l, cant: l.cant + 1 } : l) };
      return { cart: [...s.cart, { vid: v.id, nombre: p.nombre, tamano: v.tamano, precio: Number(v.precio), cant: 1, toppings: [] }] };
    });
  };

  const cobrar = async () => {
    if (!online) return toast('Sin conexión: no se puede registrar la venta', true);
    if (metodo === 'efectivo' && recibido !== '' && num(recibido) < total) return toast('El monto recibido es menor al total', true);
    setBusy(true);
    const { data, error } = await sb.rpc('crear_venta', {
      p_items: cart.map(l => ({ variante_id: l.vid, cantidad: l.cant, toppings: l.toppings })),
      p_descuento: desc, p_metodo: metodo,
      p_recibido: metodo === 'efectivo' ? (recibido === '' ? total : num(recibido)) : null, p_nota: nota,
      p_fecha: esPasada ? new Date(fecha + 'T12:00:00').toISOString() : null,
    });
    setBusy(false);
    if (error) return toast('Error: ' + error.message, true);
    vibrar([20, 40, 20]);
    setTicket({ id: data, items: cart, sub: subtotal, desc, total, metodo, rec: num(recibido) || total, fecha: esPasada ? new Date(fecha + 'T12:00:00').toISOString() : new Date().toISOString() });
    setPos(p => ({ ...p, cart: [], descuento: '', recibido: '', nota: '', metodo: 'efectivo', fecha: '' }));
    setOpen(false);
    reload().catch(() => { });
  };

  const prods = productos.filter(p => p.activo && p.categoria === cat);
  const rapidos = [5, 10, 20, 50, 100].filter(m => m >= total && total > 0).slice(0, 4);

  return (
    <div className="pos">
      <section>
        <div className="seg">
          <button className={cat === 'frapes' ? 'on' : ''} onClick={() => set({ cat: 'frapes' })}>🥤 Frapes</button>
          <button className={cat === 'fresas' ? 'on' : ''} onClick={() => set({ cat: 'fresas' })}>🍓 Fresas con crema</button>
          <button className={cat === 'bebidas' ? 'on' : ''} onClick={() => set({ cat: 'bebidas' })}>💧 Bebidas</button>
        </div>
        <div className="grid">
          {prods.map(p => (
            <div className="card pcard" key={p.id}>
              <div className="phead">
                <div className="pemoji">{emojiDe(p)}</div>
                <div className="pname">{p.nombre}</div>
              </div>
              <div className="sizes">
                {variantes.filter(v => v.producto_id === p.id && v.activo).map(v => (
                  <button key={v.id} className={'size' + (popId === v.id ? ' pop' : '')} onClick={() => agregar(v)}>
                    <small>{v.tamano}</small><b>{money(v.precio)}</b>
                    {enCarrito(v.id) > 0 && <span className="badge">{enCarrito(v.id)}</span>}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {!prods.length && <div className="empty">Sin productos</div>}
        </div>
        {unidades > 0 && (
          <button className="cartbar" onClick={() => setOpen(true)}>
            <span><span className="n">{unidades}</span>Ver pedido</span><b>{money(total)} ›</b>
          </button>
        )}
      </section>

      {open && <div className="backdrop" onClick={() => setOpen(false)} />}
      <aside className={'panel' + (open ? ' open' : '')}>
        <div className="grab" />
        <div className="ph">
          <h3>Pedido {unidades > 0 && <span className="tag">{unidades}</span>}</h3>
          <button className="ghost closebtn" onClick={() => setOpen(false)}>Cerrar ✕</button>
        </div>
        <div className="cart">
          {cart.map((l, i) => (
            <div className="line" key={i}>
              <div className="row">
                <span className="nm">{l.nombre}<small>{l.tamano} · {money(l.precio)}</small></span>
                <div className="qty">
                  <button onClick={() => { vibrar(); updLine(i, x => ({ ...x, cant: x.cant - 1 })); }}>−</button>
                  <b>{l.cant}</b>
                  <button onClick={() => { vibrar(); updLine(i, x => ({ ...x, cant: x.cant + 1 })); }}>+</button>
                </div>
                <b className="lt">{money(lineaTotal(l))}</b>
              </div>
              <div className="chips">
                {l.toppings.map((id, k) => {
                  const t = toppings.find(x => x.id === id);
                  return <span className="chip" key={k}>{t?.nombre} +{money(t?.precio)}
                    <b onClick={() => updLine(i, x => ({ ...x, toppings: x.toppings.filter((_, j) => j !== k) }))}>×</b></span>;
                })}
                {tops.length === 1 && (
                  <button className="sec" onClick={() => { vibrar(); updLine(i, x => ({ ...x, toppings: [...x.toppings, tops[0].id] })); }}>
                    + {tops[0].nombre} ({money(tops[0].precio)})
                  </button>
                )}
                {tops.length > 1 && (
                  <select value="" onChange={e => e.target.value && updLine(i, x => ({ ...x, toppings: [...x.toppings, Number(e.target.value)] }))}>
                    <option value="">+ Topping…</option>
                    {tops.map(t => <option key={t.id} value={t.id}>{t.nombre} ({money(t.precio)})</option>)}
                  </select>
                )}
              </div>
            </div>
          ))}
          {!cart.length && <div className="empty">Toca un producto para agregarlo 🍓</div>}
        </div>

        <div className="totals">
          <details className="extra" open={desc > 0 || nota !== '' || esPasada}>
            <summary>＋ Fecha / descuento / nota</summary>
            <div style={{ marginBottom: '.4rem' }}>
              <label>Fecha de la venta {esPasada && <b style={{ color: '#c0392b' }}>(venta anterior)</b>}</label>
              <input type="date" max={hoy} value={fecha || hoy} onChange={e => set({ fecha: e.target.value >= hoy ? '' : e.target.value })} />
            </div>
            <div className="two">
              <div><label>Descuento (S/)</label><input inputMode="decimal" placeholder="0.00" value={descuento} onChange={e => set({ descuento: e.target.value })} /></div>
              <div><label>Nota</label><input placeholder="Opcional" value={nota} onChange={e => set({ nota: e.target.value })} /></div>
            </div>
          </details>
          {desc > 0 && <div className="r"><span>Subtotal</span><span>{money(subtotal)}</span></div>}
          {desc > 0 && <div className="r"><span>Descuento</span><span>-{money(desc)}</span></div>}
          <div className="r big"><span>TOTAL</span><span>{money(total)}</span></div>
          <div className="pay">
            {Object.entries(METODOS).map(([k, v]) => (
              <button key={k} className={metodo === k ? 'on' : ''} onClick={() => set({ metodo: k })}><span className="ic">{ICONOS_PAGO[k]}</span>{v}</button>
            ))}
          </div>
          {metodo === 'efectivo' && cart.length > 0 && <>
            <div className="quick">
              <button className={recibido === '' ? 'on' : ''} onClick={() => set({ recibido: '' })}>Exacto</button>
              {rapidos.map(m => <button key={m} className={num(recibido) === m ? 'on' : ''} onClick={() => set({ recibido: String(m) })}>S/ {m}</button>)}
            </div>
            <div className="two">
              <div><label>Recibido (S/)</label><input inputMode="decimal" placeholder={total.toFixed(2)} value={recibido} onChange={e => set({ recibido: e.target.value })} /></div>
              <div><label>Vuelto</label><div className="vuelto">{money(vuelto)}</div></div>
            </div>
          </>}
          <button className="cobrar" disabled={!cart.length || busy || !online} onClick={cobrar}>{busy ? 'Registrando…' : !online ? 'Sin conexión' : `Cobrar ${money(total)}`}</button>
          {cart.length > 0 && <button className="ghost" style={{ width: '100%', marginTop: '.3rem' }}
            onClick={() => set({ cart: [], descuento: '', recibido: '', nota: '', fecha: '' })}>Vaciar pedido</button>}
        </div>
      </aside>

      {ticket && <Ticket c={ticket} toppings={toppings} lineaTotal={lineaTotal} onClose={() => setTicket(null)} />}
    </div>
  );
}

function Ticket({ c, toppings, lineaTotal, onClose }) {
  return (
    <Modal onClose={onClose}>
      <div className="okmark">✓</div>
      <h3 style={{ textAlign: 'center', margin: 0 }}>¡Venta registrada!</h3>
      <div className="ticket">
        <div className="c"><img src={logo} alt="" style={{ width: 90, display: 'block', margin: '0 auto' }} /><b>DULCERUTA</b><br />Ticket #{c.id}<br />{fechaHora(c.fecha)}</div><hr />
        {c.items.map((l, i) => (
          <div key={i}>
            <div className="l"><span>{l.cant} x {l.nombre} {l.tamano}</span><span>{money(lineaTotal(l))}</span></div>
            {l.toppings.map((id, k) => <div className="l" key={k}><span>&nbsp;&nbsp;+ {toppings.find(t => t.id === id)?.nombre}</span><span /></div>)}
          </div>
        ))}
        <hr />
        <div className="l"><span>Subtotal</span><span>{money(c.sub)}</span></div>
        {c.desc > 0 && <div className="l"><span>Descuento</span><span>-{money(c.desc)}</span></div>}
        <div className="l"><b>TOTAL</b><b>{money(c.total)}</b></div>
        <div className="l"><span>Pago</span><span>{METODOS[c.metodo]}</span></div>
        {c.metodo === 'efectivo' && <>
          <div className="l"><span>Recibido</span><span>{money(c.rec)}</span></div>
          <div className="l"><span>Vuelto</span><span>{money(Math.max(c.rec - c.total, 0))}</span></div>
        </>}
        <hr /><div className="c">¡Gracias por tu compra!</div>
      </div>
      <div className="acts"><button className="sec" onClick={() => window.print()}>🖨 Imprimir</button><button onClick={onClose}>Nueva venta</button></div>
    </Modal>
  );
}
