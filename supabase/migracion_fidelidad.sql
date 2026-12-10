-- =====================================================================
-- Migracion: TARJETA DE FIDELIDAD (10 sellos, premio en el 5 y el 10)
-- Ejecutar completo en el SQL Editor de Supabase, DESPUES de las
-- migraciones anteriores (fecha/agua y gastos).
-- Reglas: compra minima S/ 8 · 1 sello por dia · el canje no suma sello
--         premio se canjea desde la visita siguiente · premio vence a los 30 dias
--         tarjeta se reinicia tras 90 dias sin visitas
-- =====================================================================
create extension if not exists pgcrypto;

create table if not exists clientes (
  id bigint generated always as identity primary key,
  nombre text not null,
  celular text not null unique check (celular ~ '^9[0-9]{8}$'),
  pin_hash text not null,
  qr_token uuid not null unique default gen_random_uuid(),
  sellos_ciclo int not null default 0,
  ciclo int not null default 1,
  ultima_visita timestamptz,
  intentos int not null default 0,
  bloqueado_hasta timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists cliente_sesiones (
  token uuid primary key default gen_random_uuid(),
  cliente_id bigint not null references clientes(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table ventas add column if not exists cliente_id bigint references clientes(id);
create index if not exists ventas_cliente_idx on ventas(cliente_id);

create table if not exists sellos (
  id bigint generated always as identity primary key,
  cliente_id bigint not null references clientes(id) on delete cascade,
  venta_id bigint not null unique references ventas(id) on delete cascade,
  dia date not null,
  fecha timestamptz not null default now(),
  ciclo int not null,
  numero int not null,
  unique (cliente_id, dia)
);

create table if not exists premios (
  id bigint generated always as identity primary key,
  cliente_id bigint not null references clientes(id) on delete cascade,
  hito int not null check (hito in (5, 10)),
  descripcion text not null,
  ganado_at timestamptz not null default now(),
  ganado_dia date not null,
  vence_at timestamptz not null,
  venta_ganado_id bigint references ventas(id) on delete set null,
  canjeado_at timestamptz,
  venta_canje_id bigint references ventas(id) on delete set null
);
create index if not exists premios_cliente_idx on premios(cliente_id);

-- ---------- Seguridad ----------
alter table clientes enable row level security;
alter table cliente_sesiones enable row level security;
alter table sellos enable row level security;
alter table premios enable row level security;

revoke all on clientes from anon, authenticated;
revoke all on cliente_sesiones from anon, authenticated;
revoke all on sellos from anon;
revoke all on premios from anon;
-- el personal ve los clientes, pero nunca pin_hash ni token de QR de otros fuera de las funciones
grant select (id, nombre, celular, sellos_ciclo, ciclo, ultima_visita, created_at) on clientes to authenticated;
grant select on sellos, premios to authenticated;
drop policy if exists "clientes ver" on clientes;
drop policy if exists "sellos ver" on sellos;
drop policy if exists "premios ver" on premios;
create policy "clientes ver" on clientes for select to authenticated using (true);
create policy "sellos ver"   on sellos   for select to authenticated using (true);
create policy "premios ver"  on premios  for select to authenticated using (true);

-- ---------- Estado de un cliente (interno) ----------
create or replace function fid_estado(p_cliente bigint) returns jsonb
language plpgsql security definer stable set search_path = public as $$
declare c clientes%rowtype; v_venc boolean; v_sellos int;
begin
  select * into c from clientes where id = p_cliente;
  if not found then return null; end if;
  v_venc := c.ultima_visita is not null and c.ultima_visita < now() - interval '90 days' and c.sellos_ciclo < 10;
  v_sellos := case when v_venc then 0 else c.sellos_ciclo end;
  return jsonb_build_object(
    'id', c.id, 'nombre', c.nombre, 'celular', c.celular, 'qr', c.qr_token,
    'sellos', v_sellos, 'ciclo', c.ciclo, 'tarjeta_vencida', v_venc,
    'ultima_visita', c.ultima_visita,
    'vence_tarjeta', case when c.ultima_visita is not null then c.ultima_visita + interval '90 days' end,
    'hoy', (now() at time zone 'America/Lima')::date,
    'premios', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'hito', p.hito, 'descripcion', p.descripcion, 'vence_at', p.vence_at,
        'desde', p.ganado_dia + 1,
        'canjeable', p.ganado_dia < (now() at time zone 'America/Lima')::date) order by p.vence_at)
      from premios p where p.cliente_id = c.id and p.canjeado_at is null and p.vence_at >= now()), '[]'::jsonb),
    'visitas', coalesce((
      select jsonb_agg(s.fecha order by s.fecha desc)
      from (select fecha from sellos where cliente_id = c.id order by fecha desc limit 10) s), '[]'::jsonb)
  );
end $$;
revoke all on function fid_estado(bigint) from public, anon, authenticated;

-- ---------- Aplicar sello a una venta (interno) ----------
create or replace function fid_aplicar(p_venta bigint) returns boolean
language plpgsql security definer set search_path = public as $$
declare v ventas%rowtype; c clientes%rowtype; v_dia date; v_num int; v_ciclo int;
begin
  select * into v from ventas where id = p_venta;
  if not found or v.cliente_id is null or v.anulada then return false; end if;
  if v.total < 8 then return false; end if;
  if exists (select 1 from venta_items where venta_id = p_venta and producto like '% (premio)') then return false; end if;

  select * into c from clientes where id = v.cliente_id for update;
  v_dia := (v.fecha at time zone 'America/Lima')::date;
  if exists (select 1 from sellos where cliente_id = c.id and dia = v_dia) then return false; end if;

  v_num := c.sellos_ciclo; v_ciclo := c.ciclo;
  if c.ultima_visita is not null and v.fecha - c.ultima_visita > interval '90 days' and v_num > 0 then
    v_num := 0; v_ciclo := v_ciclo + 1;               -- tarjeta vencida: empieza otra
  end if;
  if v_num >= 10 then v_num := 0; v_ciclo := v_ciclo + 1; end if;   -- tarjeta anterior completa
  v_num := v_num + 1;

  insert into sellos (cliente_id, venta_id, dia, fecha, ciclo, numero)
  values (c.id, p_venta, v_dia, v.fecha, v_ciclo, v_num);

  update clientes set sellos_ciclo = v_num, ciclo = v_ciclo,
         ultima_visita = greatest(coalesce(ultima_visita, v.fecha), v.fecha)
   where id = c.id;

  if v_num = 5 then
    insert into premios (cliente_id, hito, descripcion, ganado_at, ganado_dia, vence_at, venta_ganado_id)
    values (c.id, 5, 'Fresas con crema 8oz gratis', v.fecha, v_dia, v.fecha + interval '30 days', p_venta);
  elsif v_num = 10 then
    insert into premios (cliente_id, hito, descripcion, ganado_at, ganado_dia, vence_at, venta_ganado_id)
    values (c.id, 10, 'Fresas con crema 12oz o Frape 12oz gratis', v.fecha, v_dia, v.fecha + interval '30 days', p_venta);
  end if;
  return true;
end $$;
revoke all on function fid_aplicar(bigint) from public, anon, authenticated;

-- ---------- Cliente (app del cliente, sin cuenta de personal) ----------
create or replace function cliente_registrar(p_nombre text, p_celular text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_id bigint; v_tok uuid; v_cel text := regexp_replace(coalesce(p_celular,''), '\D', '', 'g');
begin
  if length(trim(coalesce(p_nombre,''))) < 2 then return jsonb_build_object('ok', false, 'error', 'Escribe tu nombre'); end if;
  if v_cel !~ '^9[0-9]{8}$' then return jsonb_build_object('ok', false, 'error', 'Celular invalido (9 digitos, empieza con 9)'); end if;
  if length(coalesce(p_pin,'')) not between 6 and 72 then return jsonb_build_object('ok', false, 'error', 'La contrasena debe tener al menos 6 caracteres'); end if;
  if exists (select 1 from clientes where celular = v_cel) then
    return jsonb_build_object('ok', false, 'error', 'Ese celular ya esta registrado. Usa "Ya tengo tarjeta".');
  end if;
  insert into clientes (nombre, celular, pin_hash) values (trim(p_nombre), v_cel, crypt(p_pin, gen_salt('bf')))
  returning id into v_id;
  insert into cliente_sesiones (cliente_id) values (v_id) returning token into v_tok;
  return jsonb_build_object('ok', true, 'token', v_tok);
end $$;

create or replace function cliente_login(p_celular text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c clientes%rowtype; v_tok uuid; v_cel text := regexp_replace(coalesce(p_celular,''), '\D', '', 'g');
begin
  select * into c from clientes where celular = v_cel for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'Celular o contrasena incorrectos'); end if;
  if c.bloqueado_hasta is not null and c.bloqueado_hasta > now() then
    return jsonb_build_object('ok', false, 'error', 'Demasiados intentos. Intenta de nuevo en unos minutos.');
  end if;
  if c.pin_hash <> crypt(coalesce(p_pin,''), c.pin_hash) then
    update clientes set
      bloqueado_hasta = case when intentos + 1 >= 5 then now() + interval '15 minutes' end,
      intentos = case when intentos + 1 >= 5 then 0 else intentos + 1 end
     where id = c.id;
    return jsonb_build_object('ok', false, 'error', 'Celular o contrasena incorrectos');
  end if;
  update clientes set intentos = 0, bloqueado_hasta = null where id = c.id;
  insert into cliente_sesiones (cliente_id) values (c.id) returning token into v_tok;
  return jsonb_build_object('ok', true, 'token', v_tok);
end $$;

create or replace function cliente_tarjeta(p_token uuid) returns jsonb
language plpgsql security definer stable set search_path = public as $$
declare v_id bigint;
begin
  select cliente_id into v_id from cliente_sesiones where token = p_token;
  if v_id is null then return null; end if;
  return fid_estado(v_id) - 'id';
end $$;

create or replace function cliente_cerrar_sesion(p_token uuid) returns void
language sql security definer set search_path = public as $$
  delete from cliente_sesiones where token = p_token;
$$;

grant execute on function cliente_registrar(text, text, text) to anon, authenticated;
grant execute on function cliente_login(text, text) to anon, authenticated;
grant execute on function cliente_tarjeta(uuid) to anon, authenticated;
grant execute on function cliente_cerrar_sesion(uuid) to anon, authenticated;

-- ---------- Personal (vendedor / admin) ----------
create or replace function fid_por_qr(p_qr uuid) returns jsonb
language plpgsql security definer stable set search_path = public as $$
declare v_id bigint;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select id into v_id from clientes where qr_token = p_qr;
  if v_id is null then return null; end if;
  return fid_estado(v_id) - 'qr';
end $$;

create or replace function fid_estado_staff(p_cliente bigint, p_venta bigint default null) returns jsonb
language plpgsql security definer stable set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  return (fid_estado(p_cliente) - 'qr')
    || jsonb_build_object('sello_venta', p_venta is not null and exists (select 1 from sellos where venta_id = p_venta));
end $$;

create or replace function fid_buscar(p_q text) returns jsonb
language plpgsql security definer stable set search_path = public as $$
declare v_q text := trim(coalesce(p_q,''));
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  if length(v_q) < 2 then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(fid_estado(x.id) - 'qr')
    from (select id from clientes
           where celular like '%' || regexp_replace(v_q, '\D', '', 'g') || '%' and regexp_replace(v_q, '\D', '', 'g') <> ''
              or nombre ilike '%' || v_q || '%'
           order by nombre limit 15) x), '[]'::jsonb);
end $$;

-- registrar a un cliente desde el mostrador (el cliente elige su contrasena)
create or replace function fid_registrar_staff(p_nombre text, p_celular text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r jsonb;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  r := cliente_registrar(p_nombre, p_celular, p_pin);
  if (r->>'ok')::boolean then
    delete from cliente_sesiones where token = (r->>'token')::uuid;  -- no deja sesion abierta en el equipo del local
    return jsonb_build_object('ok', true, 'cliente',
      (select fid_estado(id) - 'qr' from clientes where celular = regexp_replace(p_celular, '\D', '', 'g')));
  end if;
  return r;
end $$;

-- asignar un cliente a una venta olvidada (suma sello si cumple reglas)
create or replace function fid_asignar_venta(p_venta bigint, p_cliente bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v ventas%rowtype; v_ok boolean;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into v from ventas where id = p_venta for update;
  if not found then raise exception 'Venta no existe'; end if;
  if not (es_admin() or v.usuario_id = auth.uid()) then raise exception 'Sin permiso'; end if;
  if v.anulada then raise exception 'La venta esta anulada'; end if;
  if v.cliente_id is not null then raise exception 'La venta ya tiene cliente'; end if;
  update ventas set cliente_id = p_cliente where id = p_venta;
  v_ok := fid_aplicar(p_venta);
  return (fid_estado(p_cliente) - 'qr') || jsonb_build_object('sello_venta', v_ok);
end $$;

create or replace function fid_reset_pin(p_cliente bigint, p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not es_admin() then raise exception 'Solo el administrador'; end if;
  if length(coalesce(p_pin,'')) not between 6 and 72 then raise exception 'La contrasena debe tener al menos 6 caracteres'; end if;
  update clientes set pin_hash = crypt(p_pin, gen_salt('bf')), intentos = 0, bloqueado_hasta = null where id = p_cliente;
  delete from cliente_sesiones where cliente_id = p_cliente;
end $$;

revoke all on function fid_por_qr(uuid), fid_estado_staff(bigint, bigint), fid_buscar(text),
  fid_registrar_staff(text, text, text), fid_asignar_venta(bigint, bigint), fid_reset_pin(bigint, text) from public, anon;
grant execute on function fid_por_qr(uuid), fid_estado_staff(bigint, bigint), fid_buscar(text),
  fid_registrar_staff(text, text, text), fid_asignar_venta(bigint, bigint), fid_reset_pin(bigint, text) to authenticated;

-- ---------- crear_venta con cliente y canje de premios ----------
-- p_items: [{"variante_id":1,"cantidad":2,"toppings":[1],"premio_id":null}]
drop function if exists crear_venta(jsonb, numeric, text, numeric, text, timestamptz);
create or replace function crear_venta(
  p_items jsonb, p_descuento numeric, p_metodo text, p_recibido numeric, p_nota text,
  p_fecha timestamptz default null, p_cliente_id bigint default null
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_id bigint; it jsonb; v record; t record; pr record; tid bigint;
  v_cant int; v_top numeric; v_tops jsonb; v_line numeric;
  v_subtotal numeric := 0; v_desc numeric; v_total numeric;
  v_fecha timestamptz := least(coalesce(p_fecha, now()), now());
  v_dia date;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'Carrito vacio'; end if;
  if p_cliente_id is not null and not exists (select 1 from clientes where id = p_cliente_id) then
    raise exception 'Cliente no existe';
  end if;
  v_dia := (v_fecha at time zone 'America/Lima')::date;

  insert into ventas (usuario_id, metodo_pago, nota, fecha, cliente_id)
  values (auth.uid(), p_metodo, nullif(trim(coalesce(p_nota,'')), ''), v_fecha, p_cliente_id)
  returning id into v_id;

  for it in select value from jsonb_array_elements(p_items) loop
    select va.id, va.tamano, va.precio, p.nombre, p.categoria into v
      from variantes va join productos p on p.id = va.producto_id
     where va.id = (it->>'variante_id')::bigint and va.activo and p.activo;
    if not found then raise exception 'Producto no disponible'; end if;

    if nullif(it->>'premio_id', '') is not null then
      if p_cliente_id is null then raise exception 'Premio sin cliente'; end if;
      select * into pr from premios
       where id = (it->>'premio_id')::bigint and cliente_id = p_cliente_id
         and canjeado_at is null and vence_at >= now() and ganado_dia < v_dia
       for update;
      if not found then raise exception 'Premio no disponible (se canjea desde la visita siguiente y antes de vencer)'; end if;
      if not ((pr.hito = 5 and v.categoria = 'fresas' and v.tamano = '8oz')
           or (pr.hito = 10 and v.tamano = '12oz' and v.categoria in ('fresas','frapes'))) then
        raise exception 'Ese producto no corresponde al premio';
      end if;
      v_cant := 1;
      insert into venta_items (venta_id, variante_id, producto, categoria, tamano, precio_unit, cantidad, toppings, topping_total, total)
      values (v_id, v.id, v.nombre || ' (premio)', v.categoria, v.tamano, 0, 1, '[]', 0, 0);
      update premios set canjeado_at = now(), venta_canje_id = v_id where id = pr.id;
    else
      v_cant := greatest(coalesce((it->>'cantidad')::int, 1), 1);
      v_top := 0; v_tops := '[]'::jsonb;
      for tid in select e::bigint from jsonb_array_elements_text(coalesce(it->'toppings','[]'::jsonb)) as e loop
        select * into t from toppings where id = tid and activo;
        if found then
          v_top := v_top + t.precio;
          v_tops := v_tops || jsonb_build_object('id', t.id, 'nombre', t.nombre, 'precio', t.precio);
        end if;
      end loop;

      v_line := (v.precio + v_top) * v_cant;
      insert into venta_items (venta_id, variante_id, producto, categoria, tamano, precio_unit, cantidad, toppings, topping_total, total)
      values (v_id, v.id, v.nombre, v.categoria, v.tamano, v.precio, v_cant, v_tops, v_top, v_line);
      v_subtotal := v_subtotal + v_line;
    end if;

    update insumos i set stock = i.stock - r.cantidad * v_cant
      from recetas r where r.insumo_id = i.id and r.variante_id = v.id;
  end loop;

  v_desc := least(greatest(coalesce(p_descuento, 0), 0), v_subtotal);
  v_total := v_subtotal - v_desc;

  update ventas set
    subtotal = v_subtotal, descuento = v_desc, total = v_total,
    recibido = case when p_metodo = 'efectivo' then coalesce(p_recibido, v_total) end,
    vuelto   = case when p_metodo = 'efectivo' then greatest(coalesce(p_recibido, v_total) - v_total, 0) end
  where id = v_id;

  if p_cliente_id is not null then perform fid_aplicar(v_id); end if;
  return v_id;
end $$;
grant execute on function crear_venta(jsonb, numeric, text, numeric, text, timestamptz, bigint) to authenticated;

-- ---------- anular_venta: revierte sello y premios ----------
create or replace function anular_venta(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare v_cli bigint;
begin
  if not es_admin() then raise exception 'Solo el administrador puede anular'; end if;
  if (select anulada from ventas where id = p_id) then return; end if;
  update ventas set anulada = true where id = p_id;
  update insumos i set stock = i.stock + r.cantidad * vi.cantidad
    from venta_items vi join recetas r on r.variante_id = vi.variante_id
   where vi.venta_id = p_id and r.insumo_id = i.id;

  select cliente_id into v_cli from ventas where id = p_id;
  if v_cli is not null then
    if exists (select 1 from sellos where venta_id = p_id) then
      delete from sellos where venta_id = p_id;
      update clientes set sellos_ciclo = greatest(sellos_ciclo - 1, 0) where id = v_cli;
      delete from premios where venta_ganado_id = p_id and canjeado_at is null;
    end if;
    update premios set canjeado_at = null, venta_canje_id = null where venta_canje_id = p_id;
  end if;
end $$;
