-- Arena V0.4: execute em um projeto Supabase dedicado, como postgres.
-- Modelo transitório de documento único; não contém dados de amistosos.
begin;
create table if not exists public.arena_admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table if not exists public.arena_private (id integer primary key check(id=1), revision bigint not null default 0, document jsonb not null);
create table if not exists public.arena_public (id integer primary key check(id=1), revision bigint not null default 0, document jsonb not null);
alter table public.arena_admins enable row level security;
alter table public.arena_private enable row level security;
alter table public.arena_public enable row level security;
revoke all on public.arena_admins,public.arena_private,public.arena_public from public,anon,authenticated;
create or replace function public.arena_is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.arena_admins where user_id=auth.uid());
$$;
revoke all on function public.arena_is_admin() from public,anon,authenticated;
grant execute on function public.arena_is_admin() to authenticated;
grant select on public.arena_private to authenticated;
drop policy if exists arena_private_read on public.arena_private;
create policy arena_private_read on public.arena_private for select to authenticated using (public.arena_is_admin());
grant select on public.arena_public to anon,authenticated;
drop policy if exists arena_public_read on public.arena_public;
create policy arena_public_read on public.arena_public for select to anon,authenticated using (true);
-- Apenas campos expressamente públicos; fila futura e estrelas individuais nunca saem desta projeção.
create or replace function public.arena_project(d jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('name',d->'name', 'players',coalesce((select jsonb_agg(jsonb_build_object('id',p->'id','name',p->'name','photo',p->'photo','rating',0)) from jsonb_array_elements(d->'players') p),'[]'::jsonb), 'teams',coalesce((select jsonb_agg(jsonb_build_object('id',t->'id','name',t->'name','crest',t->'crest')) from jsonb_array_elements(d->'teams') t),'[]'::jsonb), 'evaluatedCount',(select count(*) from jsonb_array_elements(d->'players') p where (p->>'rating')::int between 1 and 5), 'draw',case when d->'draw' is null or d->'draw'='null'::jsonb then 'null'::jsonb else jsonb_build_object('index',(d->'draw'->>'index')::int,'queue',coalesce((select jsonb_agg(jsonb_build_object('player',q->'player','team',q->'team') order by ord) from jsonb_array_elements(d->'draw'->'queue') with ordinality as x(q,ord) where ord <= (d->'draw'->>'index')::int),'[]'::jsonb)) end);
$$;
revoke all on function public.arena_project(jsonb) from public,anon,authenticated;
insert into public.arena_private(id,document) values (1,'{"name":"Copa dos Colaboradores 2026","players":[],"teams":[{"id":"initial-a","name":"Leões Dourados","crest":""},{"id":"initial-b","name":"Leões Brancos","crest":""}],"draw":null}') on conflict do nothing;
insert into public.arena_public(id,revision,document) select id,revision,public.arena_project(document) from public.arena_private on conflict do nothing;
create or replace function public.arena_commit(expected_revision bigint, payload jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare new_revision bigint; d jsonb;
begin
 if not public.arena_is_admin() then raise exception 'Acesso negado' using errcode='42501'; end if;
 if jsonb_typeof(payload->'players') is distinct from 'array' or jsonb_typeof(payload->'teams') is distinct from 'array' or jsonb_typeof(payload->'name') is distinct from 'string' then raise exception 'Documento inválido'; end if;
 if jsonb_array_length(payload->'teams') not between 2 and 16 or jsonb_array_length(payload->'players')>1000 or length(payload->>'name') not between 1 and 100 or octet_length(payload::text)>2000000 then raise exception 'Limites excedidos'; end if;
 d:=jsonb_build_object('name',payload->'name','players',payload->'players','teams',payload->'teams','draw',coalesce(payload->'draw','null'::jsonb));
 update public.arena_private set document=d,revision=revision+1 where id=1 and revision=expected_revision returning revision into new_revision;
 if not found then raise exception 'ARENA_CONFLICT' using errcode='40001'; end if;
 update public.arena_public set document=public.arena_project(d),revision=new_revision where id=1;
 return new_revision;
end;$$;
revoke all on function public.arena_commit(bigint,jsonb) from public,anon,authenticated;
grant execute on function public.arena_commit(bigint,jsonb) to authenticated;
-- Fotos e escudos públicos por URL; escrita somente por administradores autorizados.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('arena-media','arena-media',true,2000000,array['image/png','image/jpeg','image/webp','image/gif']) on conflict(id) do nothing;
drop policy if exists arena_media_insert on storage.objects;
create policy arena_media_insert on storage.objects for insert to authenticated with check(bucket_id='arena-media' and public.arena_is_admin() and (storage.foldername(name))[1]='official');
-- Sem UPDATE/DELETE: novos arquivos usam identificadores únicos. Limpeza de órfãos é administrativa.
do $$ begin if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='arena_public') then alter publication supabase_realtime add table public.arena_public; end if; end $$;
commit;
-- Depois de criar o usuário em Authentication > Users, execute separadamente:
-- insert into public.arena_admins(user_id) values ('UUID-DO-USUARIO');
