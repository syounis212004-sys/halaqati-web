-- DEC-05: Server-side aggregate attention counters for org/home banner.
-- Avoids client-side multi-query scans and 5000-row limits; returns exact counts.
create or replace function public.org_attention_summary(
  p_today date default current_date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_no_plan integer;
  v_no_guardian integer;
  v_inactive_with_plan integer;
  v_plans_ending_soon integer;
  v_missing_identity integer;
  v_pending_approvals integer;
begin
  select p.role into v_role
  from public.profiles p
  where p.id = auth.uid();

  if v_role not in ('admin', 'supervisor', 'teacher') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select count(*)::integer into v_missing_identity
  from public.students s
  where coalesce(s.active, true) = true
    and (nullif(btrim(coalesce(s.full_name, '')), '') is null
         or nullif(btrim(coalesce(s.national_id, '')), '') is null);

  select count(*)::integer into v_no_guardian
  from public.students s
  where coalesce(s.active, true) = true
    and not exists (
      select 1 from public.student_guardians sg where sg.student_id = s.id
    );

  select count(*)::integer into v_no_plan
  from public.students s
  where coalesce(s.active, true) = true
    and not exists (
      select 1 from public.smart_plans sp
      where sp.student_id = s.id
        and coalesce(sp.status, 'active') = 'active'
        and (sp.end_date is null or sp.end_date >= p_today)
    );

  select count(*)::integer into v_inactive_with_plan
  from public.students s
  where coalesce(s.active, true) = false
    and exists (
      select 1 from public.smart_plans sp
      where sp.student_id = s.id
        and coalesce(sp.status, 'active') = 'active'
        and (sp.end_date is null or sp.end_date >= p_today)
    );

  select count(*)::integer into v_plans_ending_soon
  from public.smart_plans sp
  where coalesce(sp.status, 'active') = 'active'
    and sp.end_date between p_today and (p_today + 7);

  v_pending_approvals := null;
  if v_role in ('admin', 'supervisor') then
    begin
      select coalesce(jsonb_array_length(to_jsonb(public.rc_pending_requests())), 0)::integer
      into v_pending_approvals;
    exception when others then
      v_pending_approvals := null;
    end;
  end if;

  return jsonb_build_object(
    'as_of', p_today,
    'no_plan_count', v_no_plan,
    'no_guardian_count', v_no_guardian,
    'inactive_with_plan_count', v_inactive_with_plan,
    'plans_ending_soon_count', v_plans_ending_soon,
    'missing_identity_count', v_missing_identity,
    'pending_approvals_count', v_pending_approvals
  );
end;
$$;

grant execute on function public.org_attention_summary(date) to authenticated;
