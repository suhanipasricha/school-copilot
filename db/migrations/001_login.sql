-- Migration 001: email + password login.
-- Run once in Supabase (SQL Editor) on a database created from the older db/schema.sql.
-- Safe to re-run. Does not touch Row-Level Security, search_chunks() or any grant.
--
-- password_hash holds scrypt hashes of the shared demo password (see data/demo.ts), never the password itself.
-- Each hash has its own random salt. To change the password later, run `npm run db:seed` after editing data/demo.ts.

begin;

alter table users add column if not exists email text;
alter table users add column if not exists password_hash text;

update users u set email = v.email, password_hash = v.hash
from (values
  ('principal', 'meera.kapoor@school.example', 'scrypt$16384$8$1$L4e8q6MU60jV4cjEw1Fneg==$w1HnfylvfecUpajGWoA1Ee936SbD3nmYiUaDdWFcipu6ZPVtF7oTHj14q+rLuLR69RatgQq//e4y7V+IwI0ubw=='),
  ('t-sci', 'arjun.rao@school.example', 'scrypt$16384$8$1$wNHDIAlMv8oquAWYMxeglQ==$BUBXGiHTEkLHE65U6dOvpjyU0y3MhaylN2Fr09jLBiPGTdYPe6GOFAh1fh8XO425fex4guxqn/fq45HtAh2YiA=='),
  ('t-math', 'priya.nair@school.example', 'scrypt$16384$8$1$bRNoxPnjNDGojK4r5OllOQ==$5jerym9qbhjYrhaCDKRXRu3nL1yTIoI37PtexNGiSvxlH7stor/Ph4MUdIdax6HnsBvLcoTus0CYAZ4S5iB0GQ=='),
  ('t-eng', 'kavya.menon@school.example', 'scrypt$16384$8$1$kIO+XUsAEdmJk6664FD5ug==$iEpo+0cLAW9OVeZELeoXLMm7eBe1ZobOTr7V9V2FBwPCK+EEY/jkgUuIiVMZL+wVekQxIS/1gei7iPZuaRbAeA=='),
  ('s-sci', 'aarav.shah@school.example', 'scrypt$16384$8$1$WHDRdRI2mq77ZVBBgNDhkg==$deg0hum7FWzZ3/WfcsS6H8dCSztUF+a0/VKqzUb+s9SC+cP83LcvBKBQA32TTFh1oQSsPZJnJJN+9BYkcav3Rw=='),
  ('s-math', 'diya.mehta@school.example', 'scrypt$16384$8$1$LA/22KLM+wCwXopHTagTEQ==$7MQET/59ESMI+wVNm9A9nUzXoFwknRnhT4H2lIrvXvTMacn3DYhtjyU/9nfKdyAMIpr22BKxv/wls2k+3OEudQ=='),
  ('s-eng', 'rohan.iyer@school.example', 'scrypt$16384$8$1$GpVUHD2Az6je8McXgbPewg==$HZn8RKQXvHm70nW5mUpJK0b+x3vofKq6EXU+vtkxKMx3+4y+RzEpRv0/2hwS0A1RiaJwi+PJgRZ6HQtoPVwVPw==')
) as v(id, email, hash)
where u.id = v.id;

alter table users alter column email set not null;
create unique index if not exists users_email_key on users (lower(email));

commit;

-- Check: every account should show has_password = true.
select id, email, password_hash is not null as has_password from users order by id;
