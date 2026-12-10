import { useState } from 'react';
import { sb, configurado } from '../supabase.js';
import logo from '../img/logo.webp';

export default function Login({ aviso, onCliente }) {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState(aviso || '');
  const [busy, setBusy] = useState(false);

  const submit = async e => {
    e.preventDefault();
    setBusy(true); setErr('');
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: pass });
    if (error) { setErr('Correo o contraseña incorrectos'); setBusy(false); }
  };

  return (
    <div className="login-wrap">
    <form className="login" onSubmit={submit}>
      <img className="logo-l" src={logo} alt="DULCERUTA" />
      <p>Punto de venta</p>
      {!configurado && <div className="err">Falta configurar .env (VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY)</div>}
      <label>Correo</label>
      <input type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} />
      <label>Contraseña</label>
      <input type="password" required autoComplete="current-password" value={pass} onChange={e => setPass(e.target.value)} />
      <button disabled={busy}>Ingresar</button>
      <div className="err">{err}</div>
      {onCliente && <button type="button" className="ghost" onClick={onCliente}>← Volver a la tarjeta del cliente</button>}
    </form>
    </div>
  );
}
