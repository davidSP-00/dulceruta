-- Migracion: gastos (solo administrador). Ejecutar una vez en el SQL Editor.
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
