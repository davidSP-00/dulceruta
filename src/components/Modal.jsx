import { useState } from 'react';
import { useApp } from '../context.jsx';

export function Modal({ onClose, children }) {
  return (
    <div className="modal-bg" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">{children}</div>
    </div>
  );
}

// campos: [{k,label,type,value,options:[[valor,texto]]}]
export function FormModal({ title, campos, onSave, onClose }) {
  const { toast } = useApp();
  const [vals, setVals] = useState(() => Object.fromEntries(campos.map(c => [c.k, c.value ?? ''])));
  const [busy, setBusy] = useState(false);

  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    try { await onSave(vals); onClose(); }
    catch (err) { toast(err.message, true); setBusy(false); }
  };

  return (
    <Modal onClose={onClose}>
      <h3>{title}</h3>
      <form onSubmit={submit}>
        {campos.map((c, i) => (
          <div key={c.k}>
            <label>{c.label}</label>
            {c.type === 'select' ? (
              <select value={String(vals[c.k])} onChange={e => setVals({ ...vals, [c.k]: e.target.value })}>
                {c.options.map(o => <option key={String(o[0])} value={String(o[0])}>{o[1]}</option>)}
              </select>
            ) : (
              <input autoFocus={i === 0} type={c.type || 'text'} step="any" value={vals[c.k]}
                onChange={e => setVals({ ...vals, [c.k]: e.target.value })} />
            )}
          </div>
        ))}
        <div className="acts">
          <button type="button" className="sec" onClick={onClose}>Cancelar</button>
          <button disabled={busy}>Guardar</button>
        </div>
      </form>
    </Modal>
  );
}

export function Bars({ items, fmt }) {
  const max = Math.max(...items.map(i => i[1]), 1);
  if (!items.length) return <div className="empty">Sin datos</div>;
  return items.map(([l, v]) => (
    <div className="bar" key={l}>
      <span className="l" title={l}>{l}</span>
      <i style={{ width: `${(v / max) * 100}%` }} />
      <span className="v">{fmt ? fmt(v) : 'S/ ' + Number(v).toFixed(2)}</span>
    </div>
  ));
}
