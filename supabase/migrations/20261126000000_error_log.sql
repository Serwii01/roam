-- Errores de la app, sin datos personales: mensaje limpio (errorLog.ts), pantalla sin ids y versión. Sin usuario.
-- Los repetidos del mismo día se cuentan en la misma fila. Se miran en el panel de Supabase; el cron los borra a los 30 días.
create table public.error_log (
  day      date not null default current_date,
  message  text not null check (length(message) <= 200),
  screen   text not null check (length(screen) <= 80),
  version  text not null check (length(version) <= 20),
  times    integer not null default 1,
  last_at  timestamptz not null default now(),
  primary key (day, message, screen, version)
);
-- Sin políticas: solo la clave de servicio lo lee o lo borra.
alter table public.error_log enable row level security;

create function public.log_error(message text, screen text, version text) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Como mucho 500 errores distintos al día: nadie puede llenar la base.
  if (select count(*) from error_log e where e.day = current_date) >= 500 then return; end if;
  insert into error_log (message, screen, version)
  values (left(coalesce($1, ''), 200), left(coalesce($2, ''), 80), left(coalesce($3, ''), 20))
  on conflict on constraint error_log_pkey do update set times = error_log.times + 1, last_at = now();
end $$;
revoke execute on function public.log_error(text, text, text) from public, anon;
grant execute on function public.log_error(text, text, text) to authenticated;
