-- =====================================================================
-- Migracion: ventas con fecha anterior + categoria 'bebidas' (Agua S/ 2.50)
-- Ejecutar en el SQL Editor de Supabase (una sola vez).
-- =====================================================================
alter table productos drop constraint if exists productos_categoria_check;
alter table productos add constraint productos_categoria_check
  check (categoria in ('fresas','frapes','bebidas'));

insert into productos (nombre, categoria, orden)
  select 'Agua', 'bebidas', 8
  where not exists (select 1 from productos where nombre = 'Agua' and categoria = 'bebidas');

insert into variantes (producto_id, tamano, precio)
  select p.id, 'Botella', 2.50 from productos p
  where p.nombre = 'Agua' and p.categoria = 'bebidas'
    and not exists (select 1 from variantes v where v.producto_id = p.id);

drop function if exists crear_venta(jsonb, numeric, text, numeric, text);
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

grant execute on function crear_venta(jsonb, numeric, text, numeric, text, timestamptz) to authenticated;
