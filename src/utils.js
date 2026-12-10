export const money = n => 'S/ ' + Number(n || 0).toFixed(2);
export const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? 0 : n; };
const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const startOf = s => new Date(s + 'T00:00:00');
export const endOf = s => new Date(s + 'T23:59:59.999');
export const hora = iso => new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
export const fechaHora = iso => new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
export const METODOS = { efectivo: 'Efectivo', yape: 'Yape', plin: 'Plin', transferencia: 'Transf.' };

export const ICONOS_PAGO = { efectivo: '💵', yape: '📱', plin: '💜', transferencia: '🏦' };
export const vibrar = (p = 10) => { try { navigator.vibrate?.(p); } catch { /* sin soporte */ } };
export function emojiDe(p) {
  const n = p.nombre.toLowerCase();
  if (p.categoria === 'bebidas') return '💧';
  if (p.categoria === 'fresas' || n.includes('fresa')) return '🍓';
  if (n.includes('chocolate')) return '🍫';
  if (n.includes('vainilla')) return '🍦';
  if (n.includes('moca')) return '☕';
  if (n.includes('caf')) return '☕';
  if (n.includes('oreo')) return '🍪';
  return '🥤';
}

export function downloadCSV(nombre, filas) {
  const csv = filas.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = nombre; a.click();
}

export function sumBy(arr, kf, vf) {
  const m = {};
  arr.forEach(x => { const k = kf(x); m[k] = (m[k] || 0) + vf(x); });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}
