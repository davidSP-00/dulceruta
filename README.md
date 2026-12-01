# DULCERUTA POS 🍓

Punto de venta para fresas con crema y frapes. React + Vite + Supabase, desplegado en Vercel.

## Stack 100% gratuito
| Capa | Tecnología |
|---|---|
| Frontend | React 18 + Vite |
| Base de datos + Login | Supabase (PostgreSQL + Auth) |
| Hosting | Vercel (plan Hobby) |

## 1. Supabase (una sola vez)
1. Crea un proyecto en supabase.com.
2. *SQL Editor* → pega y ejecuta todo `supabase/schema.sql` (tablas, seguridad, funciones y tu menú con precios).
3. *Authentication → Providers → Email*: desactiva "Confirm email".
4. *Authentication → Users → Add user*: crea tu correo y contraseña. **El primer usuario es Administrador**; los demás son Vendedores.
5. *Project Settings → API*: copia **Project URL** y **anon public key**.

## 2. Correr en tu máquina
```powershell
copy .env.example .env      # y pega tu URL y anon key dentro de .env
npm install
npm run dev                 # abre http://localhost:5173
```

## 3. Subir a GitHub y desplegar en Vercel
```powershell
git init
git add .
git commit -m "DULCERUTA POS"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/dulceruta-pos.git
git push -u origin main
```
En vercel.com: *Add New → Project* → elige el repositorio. Vercel detecta **Vite** solo.
Antes de *Deploy*, abre *Environment Variables* y agrega:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Después, en Supabase → *Authentication → URL Configuration*, pon tu link `*.vercel.app` en *Site URL*.
Cada `git push` vuelve a publicar automáticamente.

> La anon key es pública por diseño; la seguridad la dan las políticas RLS de `schema.sql`. Nunca uses la `service_role` key aquí.

## Qué incluye
- **Vender**: fresas (8/12/16oz → S/8, 12, 15), frapes (12oz S/12, 16oz S/14) de chocolate, vainilla, fresa, moca, café y oreo; topping extra S/1; descuento; efectivo con vuelto, Yape, Plin, transferencia; ticket imprimible.
- **Historial**: ventas por día; el admin puede anular (devuelve stock).
- **Reportes** (admin): por día, método de pago, categoría, más vendidos, ticket promedio, CSV.
- **Inventario** (admin): insumos, alertas de stock bajo, ingresos y recetas que descuentan stock al vender.
- **Productos** (admin): precios, tamaños, toppings, roles de usuarios.
- Los precios se recalculan en el servidor; los vendedores solo ven sus ventas.
