-- Amis, invitations et tournois privés. À coller une fois dans l'éditeur SQL de Supabase.
-- Les tables sont fermées : l'appli ne passe que par les fonctions dv_*, avec le laissez-passer du téléphone.
create table if not exists dv_users(
  id uuid primary key default gen_random_uuid(),name text not null,key text not null unique,tok text not null unique,
  pic text,pv int not null default 0,prefs jsonb not null default '{"match":true,"friend":true,"cup":true}',seen timestamptz not null default now(),made timestamptz not null default now());
create table if not exists dv_friends(
  a uuid not null references dv_users on delete cascade,b uuid not null references dv_users on delete cascade,ok boolean not null default false,at timestamptz not null default now(),primary key(a,b),check(a<>b));
create index if not exists dv_friends_b on dv_friends(b);
create table if not exists dv_cups(
  id text primary key,name text not null,owner uuid not null references dv_users on delete cascade,cfg jsonb not null,made timestamptz not null default now());
create table if not exists dv_members(
  cup text not null references dv_cups on delete cascade,u uuid not null references dv_users on delete cascade,ok boolean not null default false,at timestamptz not null default now(),primary key(cup,u));
create index if not exists dv_members_u on dv_members(u);
-- Un match par paire. ra / rb : résultat annoncé par chacun, {"m":match,"a":manches de a,"b":manches de b}
create table if not exists dv_results(
  cup text not null references dv_cups on delete cascade,a uuid not null references dv_users on delete cascade,b uuid not null references dv_users on delete cascade,
  ra jsonb,rb jsonb,at timestamptz not null default now(),primary key(cup,a,b),check(a<b));
-- Invitation à jouer. code vide : l'ami n'attend plus.
create table if not exists dv_calls(
  a uuid not null references dv_users on delete cascade,b uuid not null references dv_users on delete cascade,cup text references dv_cups on delete cascade,code text,at timestamptz not null default now(),primary key(a,b));
create index if not exists dv_calls_b on dv_calls(b);

do $$declare t text;begin
  foreach t in array array['dv_users','dv_friends','dv_cups','dv_members','dv_results','dv_calls'] loop
    execute format('alter table %I enable row level security',t);execute format('revoke all on %I from public',t);
    if exists(select 1 from pg_roles where rolname='anon') then execute format('revoke all on %I from anon,authenticated',t);end if;
  end loop;end$$;

-- ---- Interne ----
create or replace function dv__key(n text) returns text language sql immutable as $$select lower(btrim(regexp_replace(n,'\s+',' ','g')))$$;
create or replace function dv__name(n text,mx int) returns text language plpgsql immutable as $$
declare v text:=btrim(regexp_replace(coalesce(n,''),'[[:cntrl:]\s]+',' ','g'));begin if length(v)<1 or length(v)>mx then raise exception 'nom';end if;return v;end$$;
create or replace function dv__hash(t text) returns text language sql immutable as $$select encode(sha256(convert_to(t,'UTF8')),'hex')$$;
create or replace function dv__me(p text) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid;begin update dv_users set seen=now() where tok=dv__hash(coalesce(p,'')) returning id into i;if i is null then raise exception 'inconnu';end if;return i;end$$;
create or replace function dv__who(n text) returns uuid language plpgsql stable security definer set search_path=public,pg_temp as $$
declare i uuid;begin select id into i from dv_users where key=dv__key(coalesce(n,''));if i is null then raise exception 'introuvable';end if;return i;end$$;
create or replace function dv__in(c text,x uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$select exists(select 1 from dv_members where cup=c and u=x and ok)$$;
create or replace function dv__pal(x uuid,y uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$select exists(select 1 from dv_friends where ok and((a=x and b=y)or(a=y and b=x)))$$;
create or replace function dv__own(c text,x uuid) returns void language plpgsql stable security definer set search_path=public,pg_temp as $$
begin if not exists(select 1 from dv_cups where id=c and owner=x) then raise exception 'interdit';end if;end$$;
-- Résultat retenu : les deux d'accord, ou un seul annoncé. Désaccord : rien, à trancher.
create or replace function dv__res(r dv_results) returns jsonb language sql immutable as $$
select case when r.ra is null and r.rb is null then null
 when r.ra is not null and r.rb is not null and(r.ra->'a',r.ra->'b')is distinct from(r.rb->'a',r.rb->'b') then '{"x":true}'::jsonb
 else jsonb_build_object('a',coalesce(r.ra,r.rb)->'a','b',coalesce(r.ra,r.rb)->'b') end$$;

-- ---- Compte ----
create or replace function dv_join(p_name text) returns json language plpgsql security definer set search_path=public,pg_temp as $$
declare n text:=dv__name(p_name,14);t text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');begin
  insert into dv_users(name,key,tok) values(n,dv__key(n),dv__hash(t));return json_build_object('tok',t,'name',n);
exception when unique_violation then raise exception 'pris';end$$;
create or replace function dv_name(p_tok text,p_name text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);n text:=dv__name(p_name,14);begin update dv_users set name=n,key=dv__key(n) where id=i;exception when unique_violation then raise exception 'pris';end$$;
create or replace function dv_prefs(p_tok text,p_prefs jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);begin update dv_users set prefs=jsonb_build_object('match',coalesce(p_prefs->'match'='true',true),'friend',coalesce(p_prefs->'friend'='true',true),'cup',coalesce(p_prefs->'cup'='true',true)) where id=i;end$$;
create or replace function dv_photo(p_tok text,p_pic text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);begin if p_pic is not null and(length(p_pic)>260000 or p_pic!~'^/9j/[A-Za-z0-9+/]+=*$') then raise exception 'photo';end if;update dv_users set pic=p_pic,pv=case when p_pic is null then 0 else 1+(extract(epoch from now())::int) end where id=i;end$$;
-- Photo d'un contact : ami, demande en cours, ou même tournoi
create or replace function dv_pic(p_tok text,p_name text) returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);j uuid:=dv__who(p_name);r text;begin
  if i<>j and not exists(select 1 from dv_friends where(a=i and b=j and ok)or(a=j and b=i)) and not exists(select 1 from dv_members x join dv_members y using(cup) where x.u=i and x.ok and y.u=j and y.ok) then raise exception 'interdit';end if;
  select pic into r from dv_users where id=j;return r;end$$;
create or replace function dv_leave(p_tok text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);begin delete from dv_users where id=i;end$$;

-- ---- Amis ----
create or replace function dv_friend(p_tok text,p_name text) returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);j uuid:=dv__who(p_name);begin
  if i=j then raise exception 'toi';end if;
  update dv_friends set ok=true where a=j and b=i;if found then return 'ok';end if;
  if(select count(*) from dv_friends where a=i)>=200 then raise exception 'plein';end if;
  insert into dv_friends(a,b) values(i,j) on conflict do nothing;return 'out';end$$;
create or replace function dv_unfriend(p_tok text,p_name text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);j uuid:=dv__who(p_name);begin delete from dv_friends where(a=i and b=j)or(a=j and b=i);delete from dv_calls where((a=i and b=j)or(a=j and b=i)) and cup is null;end$$;

-- ---- Invitation à jouer ----
create or replace function dv_call(p_tok text,p_name text,p_code text,p_cup text default null) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);j uuid:=dv__who(p_name);begin
  if p_code!~'^[A-Z0-9]{6}$' then raise exception 'code';end if;
  if p_cup is null then if not dv__pal(i,j) then raise exception 'interdit';end if;elsif not(dv__in(p_cup,i) and dv__in(p_cup,j)) then raise exception 'interdit';end if;
  insert into dv_calls(a,b,cup,code) values(i,j,p_cup,p_code) on conflict(a,b) do update set cup=excluded.cup,code=excluded.code,at=now();end$$;
-- p_mine : je n'attends plus (l'ami verra un appel manqué) ; sinon : j'écarte l'invitation reçue
create or replace function dv_uncall(p_tok text,p_name text,p_mine boolean,p_done boolean default false) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);j uuid:=dv__who(p_name);begin
  if p_mine and not p_done then update dv_calls set code=null where a=i and b=j;elsif p_mine then delete from dv_calls where a=i and b=j;else delete from dv_calls where a=j and b=i;end if;end$$;

-- ---- Tournois ----
create or replace function dv_cup_new(p_tok text,p_name text,p_cfg jsonb) returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);n text:=dv__name(p_name,24);c text;begin
  if(select count(*) from dv_cups where owner=i)>=30 then raise exception 'plein';end if;
  if jsonb_typeof(p_cfg)<>'object' or length(p_cfg::text)>600 then raise exception 'regles';end if;
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',1+(get_byte(b,k)%32),1),'') into c from(select decode(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),'hex') b)q,generate_series(16,23) k where k not in(22);
  c:=c||substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',1+floor(random()*32)::int,1);
  insert into dv_cups(id,name,owner,cfg) values(c,n,i,p_cfg);insert into dv_members(cup,u,ok) values(c,i,true);return c;end$$;
create or replace function dv_cup_add(p_tok text,p_cup text,p_name text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);j uuid:=dv__who(p_name);begin perform dv__own(p_cup,i);
  if(select count(*) from dv_members where cup=p_cup)>=32 then raise exception 'plein';end if;insert into dv_members(cup,u) values(p_cup,j) on conflict do nothing;end$$;
-- Lien ou code du tournoi : entrée directe
create or replace function dv_cup_join(p_tok text,p_cup text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);begin if not exists(select 1 from dv_cups where id=p_cup) then raise exception 'introuvable';end if;
  if not exists(select 1 from dv_members where cup=p_cup and u=i) and(select count(*) from dv_members where cup=p_cup)>=32 then raise exception 'plein';end if;
  insert into dv_members(cup,u,ok) values(p_cup,i,true) on conflict(cup,u) do update set ok=true;end$$;
create or replace function dv_cup_yes(p_tok text,p_cup text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);begin update dv_members set ok=true where cup=p_cup and u=i;end$$;
-- Retirer un joueur (organisateur) ou partir soi-même : ses matchs disparaissent du classement
create or replace function dv_cup_out(p_tok text,p_cup text,p_name text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);j uuid:=dv__who(p_name);begin if i<>j then perform dv__own(p_cup,i);end if;
  if exists(select 1 from dv_cups where id=p_cup and owner=j) then raise exception 'interdit';end if;
  delete from dv_members where cup=p_cup and u=j;delete from dv_results where cup=p_cup and(a=j or b=j);delete from dv_calls where cup=p_cup and(a=j or b=j);end$$;
create or replace function dv_cup_del(p_tok text,p_cup text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);begin perform dv__own(p_cup,i);delete from dv_cups where id=p_cup;end$$;
create or replace function dv_result(p_tok text,p_cup text,p_name text,p_match text,p_mine int,p_theirs int) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);j uuid:=dv__who(p_name);x uuid;y uuid;v jsonb;o dv_results;begin
  if i=j or not(dv__in(p_cup,i) and dv__in(p_cup,j)) then raise exception 'interdit';end if;
  if p_mine is null or p_theirs is null or p_mine=p_theirs or least(p_mine,p_theirs)<0 or greatest(p_mine,p_theirs)>9 or coalesce(length(p_match),99)>12 then raise exception 'score';end if;
  x:=least(i,j);y:=greatest(i,j);v:=jsonb_build_object('m',p_match,'a',case when i=x then p_mine else p_theirs end,'b',case when i=x then p_theirs else p_mine end);
  select * into o from dv_results where cup=p_cup and a=x and b=y for update;
  -- Paire déjà jouée et d'accord : un autre match ne compte pas
  if found and dv__res(o)?'a' and coalesce(o.ra,o.rb)->>'m'<>p_match then return;end if;
  if found and coalesce(o.ra,o.rb)->>'m'<>p_match then update dv_results set ra=null,rb=null where cup=p_cup and a=x and b=y;end if;
  insert into dv_results(cup,a,b,ra,rb) values(p_cup,x,y,case when i=x then v end,case when i=y then v end)
    on conflict(cup,a,b) do update set ra=coalesce(excluded.ra,dv_results.ra),rb=coalesce(excluded.rb,dv_results.rb),at=now();end$$;
-- L'organisateur annule un résultat : la partie est de nouveau à jouer
create or replace function dv_replay(p_tok text,p_cup text,p_a text,p_b text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);x uuid:=dv__who(p_a);y uuid:=dv__who(p_b);begin perform dv__own(p_cup,i);delete from dv_results where cup=p_cup and a=least(x,y) and b=greatest(x,y);end$$;

-- ---- Tout ce que l'écran affiche, en une lecture ----
create or replace function dv_all(p_tok text) returns json language plpgsql security definer set search_path=public,pg_temp as $$
declare i uuid:=dv__me(p_tok);r json;begin
  select json_build_object(
    'me',(select json_build_object('n',name,'pv',pv,'prefs',prefs) from dv_users where id=i),
    'friends',coalesce((select json_agg(json_build_object('n',u.name,'pv',case when f.ok or f.b=i then u.pv else 0 end,'s',case when f.ok then 'ok' when f.b=i then 'in' else 'out' end,'on',f.ok and u.seen>now()-interval '45 seconds') order by f.ok,u.key) from dv_friends f join dv_users u on u.id=case when f.a=i then f.b else f.a end where f.a=i or f.b=i),'[]'),
    'calls',coalesce((select json_agg(json_build_object('n',u.name,'pv',u.pv,'cup',c.cup,'cn',k.name,'at',extract(epoch from c.at)::bigint,'code',case when u.seen>now()-interval '60 seconds' then c.code end) order by c.at desc) from dv_calls c join dv_users u on u.id=c.a left join dv_cups k on k.id=c.cup where c.b=i and c.at>now()-interval '2 days'),'[]'),
    'cups',coalesce((select json_agg(json_build_object('id',k.id,'n',k.name,'own',k.owner=i,'by',(select name from dv_users where id=k.owner),'cfg',k.cfg,'s',case when m.ok then 'ok' else 'in' end,
      'players',(select json_agg(json_build_object('n',u.name,'pv',case when z.ok and m.ok then u.pv else 0 end,'ok',z.ok) order by z.ok desc,z.at) from dv_members z join dv_users u on u.id=z.u where z.cup=k.id),
      'results',case when m.ok then coalesce((select json_agg(json_build_object('a',x.name,'b',y.name,'r',dv__res(q))) from dv_results q join dv_users x on x.id=q.a join dv_users y on y.id=q.b where q.cup=k.id),'[]') else '[]' end) order by m.ok,k.made desc) from dv_members m join dv_cups k on k.id=m.cup where m.u=i),'[]')) into r;return r;end$$;
-- Pour le téléphone, appli fermée : ce qui mérite une notification, selon les choix du joueur
create or replace function dv_news(p_tok text) returns json language sql stable security definer set search_path=public,pg_temp as $$
  with me as(select id,prefs from dv_users where tok=dv__hash(coalesce(p_tok,'')))
  select coalesce(json_agg(json_build_object('id',id,'t',t,'k',k)),'[]') from(
    select 'c'||u.name||extract(epoch from c.at)::bigint id,u.name||coalesce(' · '||x.name,'') t,'match' k from dv_calls c join me on c.b=me.id join dv_users u on u.id=c.a left join dv_cups x on x.id=c.cup where(me.prefs->>'match')::boolean and c.at>now()-interval '1 day'
    union all select 'f'||u.name,u.name,'friend' from dv_friends f join me on f.b=me.id join dv_users u on u.id=f.a where not f.ok and(me.prefs->>'friend')::boolean
    union all select 't'||x.id,x.name,'cup' from dv_members m join me on m.u=me.id join dv_cups x on x.id=m.cup where not m.ok and(me.prefs->>'cup')::boolean)q$$;

-- Seules les fonctions publiques sont appelables par l'appli
do $$declare f record;begin
  for f in select p.oid::regprocedure s,p.proname n from pg_proc p join pg_namespace z on z.oid=p.pronamespace where z.nspname='public' and p.proname like 'dv\_%' loop
    execute format('revoke all on function %s from public',f.s);
    if exists(select 1 from pg_roles where rolname='anon') then execute format('revoke all on function %s from anon,authenticated',f.s);if f.n not like 'dv\_\_%' then execute format('grant execute on function %s to anon,authenticated',f.s);end if;end if;
  end loop;end$$;
