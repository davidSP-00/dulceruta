import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

// Abre la camara trasera y llama onResult(texto) al leer un QR (una sola vez).
export default function QrScanner({ onResult }) {
  const vref = useRef();
  const cb = useRef(onResult);
  cb.current = onResult;
  const [err, setErr] = useState('');

  useEffect(() => {
    let stop = false, stream, raf;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stop) { stream.getTracks().forEach(t => t.stop()); return; }
        const v = vref.current;
        v.srcObject = stream;
        await v.play();
        const tick = () => {
          if (stop) return;
          if (v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth) {
            const w = Math.min(v.videoWidth, 640), h = Math.round(v.videoHeight * w / v.videoWidth);
            canvas.width = w; canvas.height = h;
            ctx.drawImage(v, 0, 0, w, h);
            const img = ctx.getImageData(0, 0, w, h);
            const r = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
            if (r?.data) { stop = true; cb.current(r.data); return; }
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch (e) {
        setErr(window.isSecureContext
          ? 'No se pudo abrir la cámara. Da permiso de cámara a la app o usa "Buscar".'
          : 'La cámara requiere conexión segura (https).');
      }
    })();
    return () => { stop = true; cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); };
  }, []);

  if (err) return <div className="err">{err}</div>;
  return (
    <div className="scan">
      <video ref={vref} playsInline muted />
      <div className="frame" />
    </div>
  );
}
