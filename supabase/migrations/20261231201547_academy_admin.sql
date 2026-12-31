-- Account ownership is assigned by UUID out of band. No self-service role writes.
create schema academy_private;
revoke all on schema academy_private from public, anon, authenticated;
grant usage on schema academy_private to authenticated;
create table academy_private.administrator (
  singleton boolean primary key default true check (singleton),
  account uuid not null unique references auth.users(id) on delete restrict
);
create table academy_private.test_purchases (
  student uuid primary key references public.academy_orders(student)
);
alter table academy_private.administrator enable row level security;
alter table academy_private.test_purchases enable row level security;
revoke all on academy_private.administrator, academy_private.test_purchases from public, anon, authenticated;

-- The one confirmed prelaunch purchase. Never classify payments by amount alone.
insert into academy_private.test_purchases(student)
select student from public.academy_orders
where paid_kobo=10000 and purchased_at >= '2026-12-31 00:25:00+00'
  and purchased_at < '2026-12-31 00:30:00+00';

create function academy_private.is_owner() returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from academy_private.administrator a
    join auth.users u on u.id=a.account
    join auth.sessions s on s.user_id=a.account
    where a.account=auth.uid() and s.id::text=auth.jwt()->>'session_id'
      and (s.not_after is null or s.not_after>now())
      and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
  )
$$;

create function public.academy_is_admin() returns boolean
language sql stable security invoker set search_path='' as $$
  select academy_private.is_owner()
$$;

create function academy_private.report(section text, period text, search_term text, category text, page_no integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  today date := (now() at time zone 'Africa/Lagos')::date;
  first_day date;
  last_day date;
  start_time timestamptz;
  end_time timestamptz;
  needle text := lower(left(trim(coalesce(search_term,'')),120));
  skip_rows bigint := greatest(0,coalesce(page_no,0))::bigint*25;
  data jsonb;
begin
  if not academy_private.is_owner() then
    raise insufficient_privilege using message='Access denied';
  end if;
  if period is null or period not in ('today','yesterday','week','month','all') then
    raise exception 'Invalid period';
  end if;
  first_day := case period when 'today' then today when 'yesterday' then today-1
    when 'week' then today-6 when 'month' then date_trunc('month',today)::date end;
  last_day := case when period='yesterday' then today-1 else today end;
  start_time := coalesce(first_day::timestamp at time zone 'Africa/Lagos','-infinity'::timestamptz);
  end_time := (last_day+1)::timestamp at time zone 'Africa/Lagos';

  if section='overview' then
    with students as (
      select u.created_at, coalesce(o.deposited_kobo,0) as deposits,
        coalesce(o.paid_kobo,0) as paid, o.purchased_at, t.student is not null as test
      from auth.users u left join public.academy_orders o on o.student=u.id
      left join academy_private.test_purchases t on t.student=u.id
      where u.deleted_at is null and not u.is_anonymous
        and (coalesce(o.deposited_kobo,0)>0 or not exists (select 1 from academy_private.administrator a where a.account=u.id))
    ), sales as (
      select purchased_at,paid from students
      where paid>0 and not test and purchased_at>=start_time and purchased_at<end_time
    ), series as (
      select (purchased_at at time zone 'Africa/Lagos')::date as day, sum(paid) as amount
      from sales group by 1
    )
    select jsonb_build_object(
      'today',today,'until',last_day,'since',first_day,
      'users',count(*),'joined',count(*) filter(where created_at>=start_time and created_at<end_time),
      'joinedToday',count(*) filter(where (created_at at time zone 'Africa/Lagos')::date=today),
      'paid',count(*) filter(where paid>0 and not test),
      'tests',count(*) filter(where test),
      'partial',count(*) filter(where paid=0 and deposits>0),
      'unpaid',count(*) filter(where deposits=0),
      'wallets',coalesce(sum(deposits-paid),0),
      'outstanding',coalesce(sum(3000000-deposits) filter(where paid=0 and deposits>0),0),
      'sales',(select count(*) from sales),'revenue',(select coalesce(sum(paid),0) from sales),
      'deposits',(select coalesce(sum(kobo),0) from public.academy_receipts
        where confirmed_at>=start_time and confirmed_at<end_time),
      'series',(select coalesce(jsonb_agg(jsonb_build_array(day,amount) order by day),'[]') from series)
    ) into data from students;
  elsif section='students' then
    with students as (
      select u.email,u.created_at as joined,o.purchased_at as purchased,
        coalesce(o.deposited_kobo,0) as deposited, coalesce(o.paid_kobo,0) as spent,
        case when t.student is not null then 'test' when o.paid_kobo>0 then 'paid'
          when o.deposited_kobo>0 then 'partial' else 'unpaid' end as status
      from auth.users u left join public.academy_orders o on o.student=u.id
      left join academy_private.test_purchases t on t.student=u.id
      where u.deleted_at is null and not u.is_anonymous
        and (coalesce(o.deposited_kobo,0)>0 or not exists (select 1 from academy_private.administrator a where a.account=u.id))
        and u.created_at>=start_time and u.created_at<end_time
        and (needle='' or strpos(lower(u.email),needle)>0)
    ), matches as (select * from students where category='all' or status=category),
    batch as (select * from matches order by joined desc,email limit 25 offset skip_rows)
    select jsonb_build_object('total',(select count(*) from matches),
      'rows',coalesce(jsonb_agg(to_jsonb(batch) order by joined desc,email),'[]')) into data from batch;
  elsif section='transactions' then
    with matches as (
      select u.email,r.kobo,r.channel,r.reference,r.confirmed_at as received,
        (t.student is not null and r.admitted and r.confirmed_at=o.purchased_at) as test
      from public.academy_receipts r join auth.users u on u.id=r.student
      join public.academy_orders o on o.student=r.student
      left join academy_private.test_purchases t on t.student=r.student
      where r.confirmed_at>=start_time and r.confirmed_at<end_time
        and (category='all' or r.channel=category)
        and (needle='' or strpos(lower(u.email),needle)>0 or strpos(lower(r.reference),needle)>0)
    ), batch as (select * from matches order by received desc,reference limit 25 offset skip_rows)
    select jsonb_build_object('total',(select count(*) from matches),
      'rows',coalesce(jsonb_agg(to_jsonb(batch) order by received desc,reference),'[]')) into data from batch;
  else
    raise exception 'Invalid report';
  end if;
  return data;
end;
$$;

create function public.academy_report(section text, period text default 'all', search_term text default '',
  category text default 'all', page_no integer default 0)
returns jsonb language sql stable security invoker set search_path='' as $$
  select academy_private.report(section,period,search_term,category,page_no)
$$;
revoke all on function academy_private.is_owner(), academy_private.report(text,text,text,text,integer),
  public.academy_is_admin(), public.academy_report(text,text,text,text,integer) from public,anon,authenticated;
grant execute on function academy_private.is_owner(), academy_private.report(text,text,text,text,integer),
  public.academy_is_admin(), public.academy_report(text,text,text,text,integer) to authenticated;
notify pgrst,'reload schema';
