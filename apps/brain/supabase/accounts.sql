-- Fyxable accounts, for a Supabase project OF THEIR OWN (not the one with the counts).
--
-- Run this once in that project's dashboard: SQL Editor > New query > paste > Run.
-- Running it again is safe: it only creates what is missing and replaces the functions.
--
-- What is kept: a name, an email address, how the person signs in, and the projects they made while signed in. No
-- passwords, no API keys, no GitHub or Google tokens. Only our server can read it: row-level security is on with no
-- policies, and the functions run only with the project's secret key. Deleting a person deletes everything of theirs.

create table if not exists public.account_people (
    id uuid primary key default gen_random_uuid(),
    name text not null default '',
    email text not null,
    -- They ticked "Help improve Fyxable". Off until they do.
    improve boolean not null default false,
    -- Changes to sign someone out everywhere: every cookie carries the one it was made with.
    version integer not null default 1,
    created_at timestamptz not null default now(),
    seen_at timestamptz not null default now()
);
create unique index if not exists account_people_email on public.account_people (lower(email));

create table if not exists public.account_logins (
    provider text not null check (provider in ('github', 'google')),
    provider_id text not null,
    person uuid not null references public.account_people (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (provider, provider_id)
);
create index if not exists account_logins_person on public.account_logins (person);

create table if not exists public.account_projects (
    person uuid not null references public.account_people (id) on delete cascade,
    id text not null check (id ~ '^[A-Za-z0-9_-]{1,40}$'),
    name text not null default '',
    -- When it last changed, in the person's browser (milliseconds).
    changed bigint not null,
    -- The project as JSON, packed with gzip, in base64.
    content text not null check (length(content) <= 4000000),
    created_at timestamptz not null default now(),
    primary key (person, id)
);

alter table public.account_people enable row level security;
alter table public.account_logins enable row level security;
alter table public.account_projects enable row level security;
revoke all on public.account_people, public.account_logins, public.account_projects from anon, authenticated;

-- One person for a GitHub and a Google sign-in with the same address: both have proved it is theirs.
create or replace function public.account_sign_in(p_provider text, p_provider_id text, p_email text, p_name text)
returns setof public.account_people
language plpgsql
security invoker
set search_path = ''
as $$
declare
    found uuid;
begin
    select l.person into found from public.account_logins l where l.provider = p_provider and l.provider_id = p_provider_id;
    if found is null then
        insert into public.account_people (name, email) values (left(p_name, 120), p_email)
            on conflict ((lower(email))) do update set seen_at = now()
            returning account_people.id into found;
        insert into public.account_logins (provider, provider_id, person) values (p_provider, p_provider_id, found)
            on conflict (provider, provider_id) do nothing;
    end if;
    return query update public.account_people p set seen_at = now() where p.id = found returning p.*;
end;
$$;

-- 'saved'; 'full' when the person keeps as many projects as they may; 'newer' when the one here was changed by another
-- computer since: p_seen holds the versions the sender knows, so nobody's work is written over without a word.
create or replace function public.account_save_project(p_person uuid, p_id text, p_name text, p_changed bigint, p_content text, p_seen bigint[], p_most integer)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
    here bigint;
begin
    select changed into here from public.account_projects where person = p_person and id = p_id for update;
    if not found then
        if (select count(*) from public.account_projects where person = p_person) >= p_most then
            return 'full';
        end if;
        insert into public.account_projects (person, id, name, changed, content) values (p_person, p_id, left(p_name, 120), p_changed, p_content)
            on conflict (person, id) do nothing;
        return case when found then 'saved' else 'newer' end;
    end if;
    if here <> p_changed and not (here = any (p_seen)) then
        return 'newer';
    end if;
    update public.account_projects set name = left(p_name, 120), changed = p_changed, content = p_content where person = p_person and id = p_id;
    return 'saved';
end;
$$;

revoke execute on function public.account_sign_in(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.account_save_project(uuid, text, text, bigint, text, bigint[], integer) from public, anon, authenticated;
grant execute on function public.account_sign_in(text, text, text, text) to service_role;
grant execute on function public.account_save_project(uuid, text, text, bigint, text, bigint[], integer) to service_role;
grant select, insert, update, delete on public.account_people, public.account_logins, public.account_projects to service_role;

-- What "Help improve Fyxable" allows us to read: titles alone, with no word of whose they are, from those who ticked it.
create or replace view public.account_titles with (security_invoker = true) as
    select pr.name as title, to_timestamp(pr.changed / 1000) as changed
    from public.account_projects pr join public.account_people pe on pe.id = pr.person
    where pe.improve;
revoke all on public.account_titles from anon, authenticated;
grant select on public.account_titles to service_role;
