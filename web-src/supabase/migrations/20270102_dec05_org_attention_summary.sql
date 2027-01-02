-- DEC-05: Server-side aggregate attention counters for org/home banner.
-- Security model:
--   * SECURITY INVOKER: every query runs under the caller's own PostgreSQL RLS policies
--     (preserving organization isolation, supervisor halaqa scope, and teacher halaqa scope).
--   * Explicit authentication & role validation (handles NULL auth.uid() and missing/NULL profile role).
--   * Least-privilege grants: revoked from PUBLIC and anon, granted only to authenticated.
--   * NOT applied automatically — test on a Supabase branch / local PostgreSQL with
--     web-src/supabase/tests/org_attention_summary.test.sql before production rollout.

create or replace function public.org_attention_summary(
  p_today date default current_date
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_today date := coalesce(p_today, current_date);
  v_no_plan integer := 0;
  v_no_guardian integer := 0;
  v_inactive_with_plan integer := 0;
  v_plans_ending_soon integer := 0;
  v_missing_identity integer := 0;
  v_pending_approvals integer := null;
begin
  -- 1. Reject unauthenticated callers explicitly
  if v_uid is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;

  -- 2. Resolve caller role explicitly; NULL (missing profile or unset role) MUST be rejected
  select p.role into v_role
  from public.profiles p
  where p.id = v_uid;

  if v_role is null or v_role not in ('admin', 'supervisor', 'teacher') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- 3. All counters run as SECURITY INVOKER so RLS enforces org & halaqa scope on
  --    public.students, public.student_guardians, and public.smart_plans.
  with visible_students as (
    select s.id, coalesce(s.active, true) as is_active, s.full_name, s.national_id
    from public.students s
  ),
  active_plans as (
    select sp.id, sp.student_id, sp.end_date
    from public.smart_plans sp
    where coalesce(sp.status, 'active') = 'active'
      and exists (select 1 from visible_students vs where vs.id = sp.student_id)
  )
  select
    count(*) filter (
      where vs.is_active
        and (nullif(btrim(coalesce(vs.full_name, '')), '') is null
             or nullif(btrim(coalesce(vs.national_id, '')), '') is null)
    )::integer,
    count(*) filter (
      where vs.is_active
        and not exists (
          select 1 from public.student_guardians sg where sg.student_id = vs.id
        )
    )::integer,
    count(*) filter (
      where vs.is_active
        and not exists (
          select 1 from active_plans ap
          where ap.student_id = vs.id
            and (ap.end_date is null or ap.end_date >= v_today)
        )
    )::integer,
    count(*) filter (
      where not vs.is_active
        and exists (
          select 1 from active_plans ap
          where ap.student_id = vs.id
            and (ap.end_date is null or ap.end_date >= v_today)
        )
    )::integer
  into
    v_missing_identity,
    v_no_guardian,
    v_no_plan,
    v_inactive_with_plan
  from visible_students vs;

  select count(*)::integer into v_plans_ending_soon
  from public.smart_plans sp
  where coalesce(sp.status, 'active') = 'active'
    and sp.end_date between v_today and (v_today + 7)
    and exists (
      select 1 from public.students s where s.id = sp.student_id
    );

  if v_role in ('admin', 'supervisor') then
    begin
      select coalesce(jsonb_array_length(to_jsonb(public.rc_pending_requests())), 0)::integer
      into v_pending_approvals;
    exception when others then
      v_pending_approvals := null;
    end;
  end if;

  return jsonb_build_object(
    'as_of', v_today,
    'no_plan_count', coalesce(v_no_plan, 0),
    'no_guardian_count', coalesce(v_no_guardian, 0),
    'inactive_with_plan_count', coalesce(v_inactive_with_plan, 0),
    'plans_ending_soon_count', coalesce(v_plans_ending_soon, 0),
    'missing_identity_count', coalesce(v_missing_identity, 0),
    'pending_approvals_count', v_pending_approvals
  );
end;
$$;

revoke all on function public.org_attention_summary(date) from public, anon;
grant execute on function public.org_attention_summary(date) to authenticated;
