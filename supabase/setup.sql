-- Coding Workbook: Supabase setup
-- Paste this whole file into Supabase → SQL Editor → New query, then Run.
-- It is safe to run again later (it replaces the functions, keeps your data).
--
-- Design: the two tables are closed to the public key (row level security on,
-- no policies). Students and the tutor reach data only through the functions
-- below, which check a student's PIN or the tutor password.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.classes (
  code        text primary key,
  tutor_hash  text not null,
  locks       jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create table if not exists public.workbooks (
  class_code  text not null references public.classes(code) on delete cascade,
  name_key    text not null,
  name        text not null,
  pin_hash    text not null,
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (class_code, name_key)
);

alter table public.classes   enable row level security;
alter table public.workbooks enable row level security;
revoke all on public.classes, public.workbooks from anon, authenticated;

-- helpers ------------------------------------------------------------------------
create or replace function public._name_key(p_name text) returns text
language sql immutable as $$ select lower(regexp_replace(trim(p_name), '\s+', ' ', 'g')) $$;

create or replace function public._tutor_ok(p_class text, p_pass text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from classes where code = upper(trim(p_class))
                 and tutor_hash = crypt(coalesce(p_pass, ''), tutor_hash))
$$;

-- student: open (or check) a workbook --------------------------------------------------
create or replace function public.wb_open(p_class text, p_name text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare c classes; w workbooks;
begin
  select * into c from classes where code = upper(trim(p_class));
  if not found then return jsonb_build_object('status', 'no_class'); end if;
  select * into w from workbooks where class_code = c.code and name_key = _name_key(p_name);
  if not found then return jsonb_build_object('status', 'new', 'locks', c.locks); end if;
  if w.pin_hash <> crypt(coalesce(p_pin, ''), w.pin_hash) then
    perform pg_sleep(0.5);  -- slow down PIN guessing
    return jsonb_build_object('status', 'bad_pin');
  end if;
  return jsonb_build_object('status', 'ok', 'data', w.data, 'updated_at', w.updated_at, 'locks', c.locks);
end $$;

-- student: save (first save creates the workbook and sets the PIN) -----------------------
create or replace function public.wb_save(p_class text, p_name text, p_pin text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare c classes; w workbooks; k text := _name_key(p_name);
begin
  if p_pin is null or length(p_pin) < 4 then return jsonb_build_object('status', 'bad_pin'); end if;
  if length(trim(coalesce(p_name, ''))) = 0 then return jsonb_build_object('status', 'bad_name'); end if;
  if pg_column_size(p_data) > 3000000 then return jsonb_build_object('status', 'too_big'); end if;
  select * into c from classes where code = upper(trim(p_class));
  if not found then return jsonb_build_object('status', 'no_class'); end if;
  select * into w from workbooks where class_code = c.code and name_key = k for update;
  if not found then
    insert into workbooks (class_code, name_key, name, pin_hash, data)
    values (c.code, k, trim(p_name), crypt(p_pin, gen_salt('bf')), p_data);
    return jsonb_build_object('status', 'ok');
  end if;
  if w.pin_hash <> crypt(p_pin, w.pin_hash) then
    perform pg_sleep(0.5);
    return jsonb_build_object('status', 'bad_pin');
  end if;
  update workbooks set data = p_data, name = trim(p_name), updated_at = now()
   where class_code = c.code and name_key = k;
  return jsonb_build_object('status', 'ok');
end $$;

-- anyone in the class: which parts are open ---------------------------------------------
create or replace function public.class_locks(p_class text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('status', 'ok', 'locks', locks) from classes where code = upper(trim(p_class))),
                  jsonb_build_object('status', 'no_class'))
$$;

-- tutor ----------------------------------------------------------------------------------------
create or replace function public.tutor_list(p_class text, p_pass text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _tutor_ok(p_class, p_pass) then perform pg_sleep(0.5); return jsonb_build_object('status', 'bad_pass'); end if;
  return jsonb_build_object(
    'status', 'ok',
    'locks', (select locks from classes where code = upper(trim(p_class))),
    'workbooks', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'data', data, 'updated_at', updated_at) order by name)
                           from workbooks where class_code = upper(trim(p_class))), '[]'::jsonb));
end $$;

create or replace function public.tutor_set_locks(p_class text, p_pass text, p_locks jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _tutor_ok(p_class, p_pass) then return jsonb_build_object('status', 'bad_pass'); end if;
  update classes set locks = coalesce(p_locks, '{}'::jsonb) where code = upper(trim(p_class));
  return jsonb_build_object('status', 'ok');
end $$;

create or replace function public.tutor_reset_pin(p_class text, p_pass text, p_name text, p_new_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _tutor_ok(p_class, p_pass) then return jsonb_build_object('status', 'bad_pass'); end if;
  if p_new_pin is null or length(p_new_pin) < 4 then return jsonb_build_object('status', 'bad_pin'); end if;
  update workbooks set pin_hash = crypt(p_new_pin, gen_salt('bf'))
   where class_code = upper(trim(p_class)) and name_key = _name_key(p_name);
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  return jsonb_build_object('status', 'ok');
end $$;

create or replace function public.tutor_delete(p_class text, p_pass text, p_name text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _tutor_ok(p_class, p_pass) then return jsonb_build_object('status', 'bad_pass'); end if;
  delete from workbooks where class_code = upper(trim(p_class)) and name_key = _name_key(p_name);
  return jsonb_build_object('status', 'ok');
end $$;

-- who may call what ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.wb_open(text, text, text)                 to anon, authenticated;
grant execute on function public.wb_save(text, text, text, jsonb)          to anon, authenticated;
grant execute on function public.class_locks(text)                         to anon, authenticated;
grant execute on function public.tutor_list(text, text)                    to anon, authenticated;
grant execute on function public.tutor_set_locks(text, text, jsonb)        to anon, authenticated;
grant execute on function public.tutor_reset_pin(text, text, text, text)   to anon, authenticated;
grant execute on function public.tutor_delete(text, text, text)            to anon, authenticated;

-- ===================================================================================
-- Create your class. Change the class code and tutor password, then run just
-- this statement (select it and press Run). Run it again for each new class.
-- Parts 3, 4 and 5 start locked; open them from the tutor page.
-- ===================================================================================
-- insert into public.classes (code, tutor_hash, locks)
-- values ('EDUC6530', extensions.crypt('change-this-password', extensions.gen_salt('bf')),
--         '{"3": true, "4": true, "5": true}')
-- on conflict (code) do update set tutor_hash = excluded.tutor_hash;
