// Genera los iconos PWA desde src/img/logo.webp  ->  npm i --no-save sharp && node scripts/generate-icons.mjs
import sharp from 'sharp';
const src = 'src/img/logo.webp';
const CREMA = { r: 251, g: 245, b: 234, alpha: 1 };
const plain = (size, out) => sharp(src).resize(size, size).png().toFile(`public/${out}`);
const maskable = async (size, out) => {
  const inner = Math.round(size * 0.78);
  const logo = await sharp(src).resize(inner, inner).toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: CREMA } })
    .composite([{ input: logo, gravity: 'center' }]).png().toFile(`public/${out}`);
};
await plain(192, 'icon-192.png');
await plain(512, 'icon-512.png');
await plain(180, 'apple-touch-icon.png');
await plain(48, 'favicon.png');
await maskable(512, 'icon-maskable-512.png');
console.log('Iconos generados en public/');
