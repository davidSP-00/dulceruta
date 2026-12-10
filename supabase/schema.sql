-- =====================================================================
-- DULCERUTA POS - Esquema Supabase (ejecutar completo en SQL Editor)
-- =====================================================================

-- ---------- Perfiles / roles ----------
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text,
  email text,
  rol text not null default 'vendedor' check (rol in ('admin','vendedor')),
  created_at timestamptz not null default now()
);

create or replace function es_admin() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and rol = 'admin');
$$;

-- El PRIMER usuario registrado es admin; los demas son vendedor.
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, nombre, email, rol)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
    new.email,
    case when exists (select 1 from profiles) then 'vendedor' else 'admin' end
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- Catalogo ----------
create table if not exists productos (
  id bigint generated always as identity primary key,
  nombre text not null,
  categoria text not null check (categoria in ('fresas','frapes','bebidas')),
  activo boolean not null default true,
  orden int not null default 0
);

create table if not exists variantes (
  id bigint generated always as identity primary key,
  producto_id bigint not null references productos(id) on delete cascade,
  tamano text not null,
  precio numeric(10,2) not null check (precio >= 0),
  activo boolean not null default true
);

create table if not exists toppings (
  id bigint generated always as identity primary key,
  nombre text not null,
  precio numeric(10,2) not null default 1 check (precio >= 0),
  activo boolean not null default true
);

-- ---------- Inventario ----------
create table if not exists insumos (
  id bigint generated always as identity primary key,
  nombre text not null,
  unidad text not null default 'und',
  stock numeric(12,2) not null default 0,
  stock_minimo numeric(12,2) not null default 0
);

-- Cuanto insumo consume cada unidad vendida de una variante
create table if not exists recetas (
  id bigint generated always as identity primary key,
  variante_id bigint not null references variantes(id) on delete cascade,
  insumo_id bigint not null references insumos(id) on delete cascade,
  cantidad numeric(12,3) not null check (cantidad > 0),
  unique (variante_id, insumo_id)
);

-- ---------- Ventas ----------
create table if not exists ventas (
  id bigint generated always as identity primary key,
  fecha timestamptz not null default now(),
  usuario_id uuid references auth.users(id),
  subtotal numeric(10,2) not null default 0,
  descuento numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  metodo_pago text not null check (metodo_pago in ('efectivo','yape','plin','transferencia')),
  recibido numeric(10,2),
  vuelto numeric(10,2),
  nota text,
  anulada boolean not null default false
);
create index if not exists ventas_fecha_idx on ventas(fecha);

create table if not exists venta_items (
  id bigint generated always as identity primary key,
  venta_id bigint not null references ventas(id) on delete cascade,
  variante_id bigint references variantes(id) on delete set null,
  producto text not null,
  categoria text not null,
  tamano text not null,
  precio_unit numeric(10,2) not null,
  cantidad int not null check (cantidad > 0),
  toppings jsonb not null default '[]',
  topping_total numeric(10,2) not null default 0,
  total numeric(10,2) not null
);
create index if not exists venta_items_venta_idx on venta_items(venta_id);

-- ---------- Seguridad (RLS) ----------
alter table profiles    enable row level security;
alter table productos   enable row level security;
alter table variantes   enable row level security;
alter table toppings    enable row level security;
alter table insumos     enable row level security;
alter table recetas     enable row level security;
alter table ventas      enable row level security;
alter table venta_items enable row level security;

create policy "perfiles ver"   on profiles for select to authenticated using (id = auth.uid() or es_admin());
create policy "perfiles admin" on profiles for update to authenticated using (es_admin()) with check (es_admin());

create policy "productos leer"  on productos for select to authenticated using (true);
create policy "productos admin" on productos for all to authenticated using (es_admin()) with check (es_admin());
create policy "variantes leer"  on variantes for select to authenticated using (true);
create policy "variantes admin" on variantes for all to authenticated using (es_admin()) with check (es_admin());
create policy "toppings leer"   on toppings  for select to authenticated using (true);
create policy "toppings admin"  on toppings  for all to authenticated using (es_admin()) with check (es_admin());
create policy "insumos leer"    on insumos   for select to authenticated using (true);
create policy "insumos admin"   on insumos   for all to authenticated using (es_admin()) with check (es_admin());
create policy "recetas leer"    on recetas   for select to authenticated using (true);
create policy "recetas admin"   on recetas   for all to authenticated using (es_admin()) with check (es_admin());

-- Ventas: el vendedor ve solo las suyas; el admin todas. Escritura solo via funciones.
create policy "ventas ver" on ventas for select to authenticated
  using (es_admin() or usuario_id = auth.uid());
create policy "items ver" on venta_items for select to authenticated
  using (exists (select 1 from ventas v where v.id = venta_id and (es_admin() or v.usuario_id = auth.uid())));

-- ---------- Funciones ----------
-- p_items: [{"variante_id":1,"cantidad":2,"toppings":[1,1]}]
-- Los precios se recalculan en el servidor (no se confia en el navegador).
create or replace function crear_venta(
  p_items jsonb, p_descuento numeric, p_metodo text, p_recibido numeric, p_nota text,
  p_fecha timestamptz default null
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_id bigint; it jsonb; v record; t record; tid bigint;
  v_cant int; v_top numeric; v_tops jsonb; v_line numeric;
  v_subtotal numeric := 0; v_desc numeric; v_total numeric;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'Carrito vacio'; end if;

  insert into ventas (usuario_id, metodo_pago, nota, fecha)
  values (auth.uid(), p_metodo, nullif(trim(coalesce(p_nota,'')), ''), least(coalesce(p_fecha, now()), now()))
  returning id into v_id;

  for it in select value from jsonb_array_elements(p_items) loop
    select va.id, va.tamano, va.precio, p.nombre, p.categoria into v
      from variantes va join productos p on p.id = va.producto_id
     where va.id = (it->>'variante_id')::bigint and va.activo and p.activo;
    if not found then raise exception 'Producto no disponible'; end if;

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

    update insumos i set stock = i.stock - r.cantidad * v_cant
      from recetas r where r.insumo_id = i.id and r.variante_id = v.id;

    v_subtotal := v_subtotal + v_line;
  end loop;

  v_desc := least(greatest(coalesce(p_descuento, 0), 0), v_subtotal);
  v_total := v_subtotal - v_desc;

  update ventas set
    subtotal = v_subtotal, descuento = v_desc, total = v_total,
    recibido = case when p_metodo = 'efectivo' then coalesce(p_recibido, v_total) end,
    vuelto   = case when p_metodo = 'efectivo' then greatest(coalesce(p_recibido, v_total) - v_total, 0) end
  where id = v_id;

  return v_id;
end $$;

create or replace function anular_venta(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'Solo el administrador puede anular'; end if;
  if (select anulada from ventas where id = p_id) then return; end if;
  update ventas set anulada = true where id = p_id;
  update insumos i set stock = i.stock + r.cantidad * vi.cantidad
    from venta_items vi join recetas r on r.variante_id = vi.variante_id
   where vi.venta_id = p_id and r.insumo_id = i.id;
end $$;

grant execute on function crear_venta(jsonb, numeric, text, numeric, text, timestamptz) to authenticated;
grant execute on function anular_venta(bigint) to authenticated;

-- ---------- Datos iniciales DULCERUTA ----------
insert into productos (nombre, categoria, orden) values
  ('Fresas con crema', 'fresas', 1),
  ('Frape de Chocolate', 'frapes', 2),
  ('Frape de Vainilla',  'frapes', 3),
  ('Frape de Fresa',     'frapes', 4),
  ('Frape de Moca',      'frapes', 5),
  ('Frape de Cafe',      'frapes', 6),
  ('Frape de Oreo',      'frapes', 7),
  ('Agua',               'bebidas', 8);

insert into variantes (producto_id, tamano, precio)
  select id, t.tamano, t.precio from productos,
  (values ('8oz', 8), ('12oz', 12), ('16oz', 15)) as t(tamano, precio)
  where categoria = 'fresas';

insert into variantes (producto_id, tamano, precio)
  select id, t.tamano, t.precio from productos,
  (values ('12oz', 12), ('16oz', 14)) as t(tamano, precio)
  where categoria = 'frapes';

insert into variantes (producto_id, tamano, precio)
  select id, 'Botella', 2.50 from productos where categoria = 'bebidas';

insert into toppings (nombre, precio) values ('Topping extra', 1);

insert into insumos (nombre, unidad, stock, stock_minimo) values
  ('Vaso 8oz', 'und', 0, 20), ('Vaso 12oz', 'und', 0, 20), ('Vaso 16oz', 'und', 0, 20),
  ('Fresas', 'kg', 0, 2), ('Crema', 'L', 0, 1), ('Leche', 'L', 0, 2), ('Hielo', 'kg', 0, 3);

-- Cada venta descuenta 1 vaso del tamano correspondiente
insert into recetas (variante_id, insumo_id, cantidad)
  select va.id, i.id, 1
    from variantes va join insumos i on i.nombre = 'Vaso ' || va.tamano;

-- ---------- Gastos (solo admin) ----------
create table if not exists gastos (
  id bigint generated always as identity primary key,
  fecha date not null default current_date,
  concepto text not null,
  monto numeric(10,2) not null check (monto > 0),
  nota text,
  usuario_id uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists gastos_fecha_idx on gastos(fecha);
alter table gastos enable row level security;
create policy "gastos admin" on gastos for all to authenticated using (es_admin()) with check (es_admin());

-- ---------- Fidelidad: ver supabase/migracion_fidelidad.sql (ejecutar despues de este esquema) ----------
