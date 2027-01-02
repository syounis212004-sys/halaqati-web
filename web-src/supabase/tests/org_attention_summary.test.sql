-- Integration test for DEC-05 public.org_attention_summary(date)
-- Verifies:
--   T1: Unauthenticated caller (auth.uid() IS NULL) is rejected (42501)
--   T2: Caller with missing profile / NULL role is rejected (42501)
--   T3: Caller with student/guardian role is rejected (42501)
--   T4: Admin of Org A sees ONLY Org A counters (strict isolation from Org B)
--   T5: Admin of Org B sees ONLY Org B counters (strict isolation from Org A)
--   T6: Teacher of Halaqa A1 sees ONLY Halaqa A1 counters (isolated from A2 & Org B)
--   T7: anon role has NO execute privilege on org_attention_summary(date)
--
-- Run on a disposable local PostgreSQL instance:
--   psql -v ON_ERROR_STOP=1 -f web-src/supabase/tests/org_attention_summary.test.sql

begin;

-- Minimal auth.uid() harness for local PostgreSQL
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end $$;

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create temp table if not exists _marker (ok boolean);

-- Schema fixture mirroring org/halaqa RLS isolation
create table if not exists public.profiles (
  id uuid primary key,
  org_id uuid not null,
  role text
);
create table if not exists public.halaqa_teachers (
  halaqa_id uuid not null,
  teacher_id uuid not null,
  primary key (halaqa_id, teacher_id)
);
create table if not exists public.students (
  id uuid primary key,
  org_id uuid not null,
  halaqa_id uuid not null,
  full_name text,
  national_id text,
  active boolean default true
);
create table if not exists public.student_guardians (
  student_id uuid not null,
  guardian_id uuid not null,
  primary key (student_id, guardian_id)
);
create table if not exists public.smart_plans (
  id uuid primary key,
  org_id uuid not null,
  student_id uuid not null,
  status text default 'active',
  end_date date
);

grant select on public.profiles, public.halaqa_teachers, public.students, public.student_guardians, public.smart_plans to authenticated;

alter table public.students enable row level security;
alter table public.smart_plans enable row level security;
alter table public.student_guardians enable row level security;

drop policy if exists test_students_rls on public.students;
create policy test_students_rls on public.students for select to authenticated using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.org_id = students.org_id
      and (
        p.role in ('admin', 'supervisor')
        or (p.role = 'teacher' and exists (
          select 1 from public.halaqa_teachers ht
          where ht.halaqa_id = students.halaqa_id and ht.teacher_id = p.id
        ))
      )
  )
);

drop policy if exists test_plans_rls on public.smart_plans;
create policy test_plans_rls on public.smart_plans for select to authenticated using (
  exists (select 1 from public.students s where s.id = smart_plans.student_id)
);

drop policy if exists test_guardians_rls on public.student_guardians;
create policy test_guardians_rls on public.student_guardians for select to authenticated using (
  exists (select 1 from public.students s where s.id = student_guardians.student_id)
);

\i web-src/supabase/migrations/20270102_dec05_org_attention_summary.sql

-- Seed two isolated organizations: Org A and Org B
-- Org A: admin_a, teacher_a1 (halaqa a1), student_a1 (no identity, no guardian, no plan), student_a2 (halaqa a2, active plan ending in 3 days)
-- Org B: admin_b, student_b1 (inactive with active plan), student_b2 (no guardian, active plan ending in 2 days)
insert into public.profiles(id, org_id, role) values
  ('10000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'admin'),
  ('10000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'teacher'),
  ('10000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', 'student'),
  ('20000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'admin');

insert into public.halaqa_teachers(halaqa_id, teacher_id) values
  ('aaaa0001-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002');

insert into public.students(id, org_id, halaqa_id, full_name, national_id, active) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaa0001-0000-4000-8000-000000000001', 'طالب أ1', null, true),
  ('a2000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaa0002-0000-4000-8000-000000000002', 'طالب أ2', '123456789', true),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'bbbb0001-0000-4000-8000-000000000001', 'طالب ب1', '987654321', false),
  ('b2000000-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'bbbb0001-0000-4000-8000-000000000001', 'طالب ب2', '987654322', true);

insert into public.student_guardians(student_id, guardian_id) values
  ('a2000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-000000000001');

insert into public.smart_plans(id, org_id, student_id, status, end_date) values
  ('aa000001-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002', 'active', date '2027-01-05'),
  ('bb000001-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'b1000000-0000-4000-8000-000000000001', 'active', date '2027-01-20'),
  ('bb000002-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'b2000000-0000-4000-8000-000000000002', 'active', date '2027-01-04');

-- T7: anon cannot execute
do $$ begin
  if has_function_privilege('anon', 'public.org_attention_summary(date)', 'EXECUTE') then
    raise exception 'T7 FAIL: anon must not have EXECUTE on org_attention_summary';
  end if;
end $$;

set local role authenticated;

-- T1: unauthenticated (no sub claim) -> 42501
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  perform public.org_attention_summary(date '2027-01-02');
  raise exception 'T1 FAIL: unauthenticated call should have raised 42501';
exception when insufficient_privilege then null;
end $$;

-- T2: missing profile -> 42501 (guards against SQL NULL NOT IN trap)
select set_config('request.jwt.claim.sub', '99999999-0000-4000-8000-000000000099', true);
do $$ begin
  perform public.org_attention_summary(date '2027-01-02');
  raise exception 'T2 FAIL: missing profile should have raised 42501';
exception when insufficient_privilege then null;
end $$;

-- T3: student role -> 42501
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
do $$ begin
  perform public.org_attention_summary(date '2027-01-02');
  raise exception 'T3 FAIL: student role should have raised 42501';
exception when insufficient_privilege then null;
end $$;

-- T4: Org A admin sees ONLY Org A (missing_identity=1, no_guardian=1, no_plan=1, inactive_with_plan=0, ending_soon=1)
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
do $$
declare r jsonb := public.org_attention_summary(date '2027-01-02');
begin
  if (r->>'missing_identity_count')::int <> 1
     or (r->>'no_guardian_count')::int <> 1
     or (r->>'no_plan_count')::int <> 1
     or (r->>'inactive_with_plan_count')::int <> 0
     or (r->>'plans_ending_soon_count')::int <> 1 then
    raise exception 'T4 FAIL: Org A admin got unexpected counts: %', r;
  end if;
end $$;

-- T5: Org B admin sees ONLY Org B (missing_identity=0, no_guardian=1, no_plan=0, inactive_with_plan=1, ending_soon=1)
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000001', true);
do $$
declare r jsonb := public.org_attention_summary(date '2027-01-02');
begin
  if (r->>'missing_identity_count')::int <> 0
     or (r->>'no_guardian_count')::int <> 1
     or (r->>'no_plan_count')::int <> 0
     or (r->>'inactive_with_plan_count')::int <> 1
     or (r->>'plans_ending_soon_count')::int <> 1 then
    raise exception 'T5 FAIL: Org B admin got unexpected counts: %', r;
  end if;
end $$;

-- T6: Teacher of Halaqa A1 sees ONLY Halaqa A1 (student_a1 only -> ending_soon=0, no_plan=1)
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
do $$
declare r jsonb := public.org_attention_summary(date '2027-01-02');
begin
  if (r->>'missing_identity_count')::int <> 1
     or (r->>'no_guardian_count')::int <> 1
     or (r->>'no_plan_count')::int <> 1
     or (r->>'plans_ending_soon_count')::int <> 0 then
    raise exception 'T6 FAIL: Teacher A1 got unexpected counts: %', r;
  end if;
end $$;

rollback;
