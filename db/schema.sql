-- Role-Aware School Knowledge Copilot: schema
-- One shared document_chunks table for every role and department.
create extension if not exists vector;

drop table if exists audit_log;
drop table if exists document_chunks;
drop table if exists users;
drop table if exists app_meta;

-- Small key/value table for system settings (which embedding provider built the index).
create table app_meta (
  key   text primary key,
  value text not null
);

create table users (
  id          text primary key,
  name        text not null,
  role        text not null check (role in ('principal','teacher','student')),
  department  text not null check (department in ('Science','Maths','English','ALL')),
  email         text not null,
  password_hash text            -- scrypt$N$r$p$salt$hash, never the plain password
);
create unique index users_email_key on users (lower(email));

create table document_chunks (
  id             uuid primary key default gen_random_uuid(),
  doc_id         text not null,
  chunk_index    int  not null,
  title          text not null,
  heading        text not null default '',
  content        text not null,
  embedding      vector(1536) not null,
  uploaded_by    text not null references users(id),
  uploader_role  text not null check (uploader_role in ('principal','teacher','student')),
  access_level   text not null check (access_level in ('principal','teacher','student')),
  department     text not null check (department in ('Science','Maths','English','ALL')),
  category       text not null,
  tags           text[] not null default '{}',
  identifiers    text[] not null default '{}',
  doc_status     text not null default 'active' check (doc_status in ('active','outdated')),
  supersedes     text,
  risk_flags     text[] not null default '{}',
  created_at     timestamptz not null default now(),
  tsv            tsvector generated always as (
                   to_tsvector('english', coalesce(title,'') || ' ' || coalesce(heading,'') || ' ' || content)
                 ) stored
);

create index chunks_embedding_hnsw on document_chunks using hnsw (embedding vector_cosine_ops);
create index chunks_tsv_gin        on document_chunks using gin (tsv);
create index chunks_identifiers    on document_chunks using gin (identifiers);
create index chunks_access         on document_chunks (access_level, department);
create index chunks_doc            on document_chunks (doc_id);

create table audit_log (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  kind        text not null default 'chat',
  user_id     text not null,
  role        text,
  question    text not null,
  intent      text,
  outcome     text not null,
  mode        text,
  guardrails  jsonb not null default '[]',
  stages      jsonb not null default '[]',
  chunk_ids   text[] not null default '{}',
  latency_ms  int
);
create index audit_at on audit_log (at desc);

-- Application role. The API connects as the pool user, then SET LOCAL ROLE app_user per request,
-- so Row-Level Security is enforced by Postgres itself.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_user') then
    create role app_user nologin;
  end if;
end $$;
grant app_user to current_user;
grant usage on schema public to app_user;
-- Supabase installs pgvector in the "extensions" schema; let the app role resolve its types and operators.
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'extensions') then
    grant usage on schema extensions to app_user;
  end if;
end $$;
alter role app_user set search_path = public, extensions;
grant select on users to app_user;
grant select, insert on document_chunks to app_user;

alter table document_chunks enable row level security;

create policy chunk_read on document_chunks for select to app_user using (
  exists (
    select 1 from users u
    where u.id = current_setting('app.user_id', true)
      and (
        u.role = 'principal'
        or (u.role = 'teacher' and document_chunks.access_level in ('teacher','student')
            and document_chunks.department in (u.department, 'ALL'))
        or (u.role = 'student' and document_chunks.access_level = 'student'
            and document_chunks.department in (u.department, 'ALL'))
      )
  )
);

-- The database refuses spoofed uploads: uploader identity, role, department and visibility are checked here too.
create policy chunk_insert on document_chunks for insert to app_user with check (
  exists (
    select 1 from users u
    where u.id = current_setting('app.user_id', true)
      and u.id = document_chunks.uploaded_by
      and u.role = document_chunks.uploader_role
      and (
        u.role = 'principal'
        or (u.role = 'teacher' and document_chunks.department = u.department
            and document_chunks.access_level in ('teacher','student'))
        or (u.role = 'student' and document_chunks.department = u.department
            and document_chunks.access_level = 'student')
      )
  )
);

-- Hybrid retrieval in ONE function: vector + keyword + exact identifier, fused with Reciprocal Rank Fusion.
-- SECURITY INVOKER (default): runs as app_user, so RLS applies on top of the explicit predicate below.
create or replace function search_chunks(
  p_user_id     text,
  p_tsquery     text,
  p_embedding   vector(1536),
  p_identifiers text[],
  p_dept        text,
  p_k           int default 8
) returns table (
  id uuid, doc_id text, title text, heading text, content text, category text,
  access_level text, department text, doc_status text, risk_flags text[],
  vec_sim double precision, vec_rank int, kw_rank int, id_match boolean, score double precision
)
language sql stable as $$
  with u as (select * from users where users.id = p_user_id),
  visible as (
    select c.* from document_chunks c, u
    where (
      u.role = 'principal'
      or (u.role = 'teacher' and c.access_level in ('teacher','student') and c.department in (u.department,'ALL'))
      or (u.role = 'student' and c.access_level = 'student' and c.department in (u.department,'ALL'))
    )
    and (p_dept is null or c.department in (p_dept, 'ALL'))
  ),
  vec as (
    select v.id, (row_number() over (order by v.embedding <=> p_embedding))::int as r,
           1 - (v.embedding <=> p_embedding) as sim
    from visible v order by v.embedding <=> p_embedding limit 30
  ),
  kw as (
    select k.id, (row_number() over (order by ts_rank_cd(k.tsv, q.query) desc))::int as r
    from visible k, to_tsquery('english', p_tsquery) as q(query)
    where k.tsv @@ q.query order by ts_rank_cd(k.tsv, q.query) desc limit 30
  ),
  idm as (select v.id from visible v where v.identifiers && p_identifiers)
  select v.id, v.doc_id, v.title, v.heading, v.content, v.category, v.access_level, v.department,
         v.doc_status, v.risk_flags,
         coalesce(vec.sim, 0)::double precision, vec.r, kw.r, (idm.id is not null),
         (
           (coalesce(1.0 / (60 + vec.r), 0) + coalesce(1.0 / (60 + kw.r), 0)
            + case when idm.id is not null then 0.05 else 0 end
            + case when exists (select 1 from unnest(p_identifiers) i where v.title ilike '%' || i || '%') then 0.08 else 0 end)
           * case when v.doc_status = 'outdated' then 0.6 else 1.0 end
         )::double precision as score
  from visible v
  left join vec on vec.id = v.id
  left join kw  on kw.id  = v.id
  left join idm on idm.id = v.id
  where vec.id is not null or kw.id is not null or idm.id is not null
  order by score desc
  limit p_k;
$$;
grant execute on function search_chunks(text, text, vector, text[], text, int) to app_user;
