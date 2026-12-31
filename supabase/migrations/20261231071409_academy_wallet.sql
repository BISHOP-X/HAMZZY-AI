begin;
set local lock_timeout = '5s';
lock table public.academy_receipts, public.academy_orders in access exclusive mode;

alter table public.academy_orders
  add column deposited_kobo bigint not null default 0,
  add column paid_kobo bigint not null default 0,
  add column card_kobo bigint check (card_kobo > 0),
  add column purchased_at timestamptz,
  add constraint academy_wallet_valid check (
    deposited_kobo between 0 and 9007199254740991 and
    paid_kobo between 0 and deposited_kobo and
    (paid_kobo > 0) = (purchased_at is not null)
  );

-- Preserve the actual first purchase price, including pre-launch purchases.
with prior as (
  select student, sum(kobo) as total,
    (array_agg(kobo order by confirmed_at,reference) filter (where admitted))[1] as cost,
    min(confirmed_at) filter (where admitted) as bought
  from public.academy_receipts group by student
)
update public.academy_orders o set
  deposited_kobo = prior.total,
  paid_kobo = coalesce(prior.cost, case when prior.total >= 3000000 then 3000000 else 0 end),
  purchased_at = coalesce(prior.bought, case when prior.total >= 3000000 then now() end)
from prior where o.student = prior.student;

update public.academy_orders set card_kobo = 3000000 where card_id is not null;

-- Serialize on the student before testing the threshold. No credit until AFTER INSERT.
create function public.academy_apply_credit() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_when = 'BEFORE' then
    select paid_kobo = 0 and deposited_kobo + new.kobo >= 3000000
      into strict new.admitted from public.academy_orders
      where student = new.student for no key update;
  else
    update public.academy_orders set
      deposited_kobo = deposited_kobo + new.kobo,
      paid_kobo = case when paid_kobo = 0 and deposited_kobo + new.kobo >= 3000000 then 3000000 else paid_kobo end,
      purchased_at = case when paid_kobo = 0 and deposited_kobo + new.kobo >= 3000000 then new.confirmed_at else purchased_at end
    where student = new.student;
    if not found then raise exception 'Missing academy order'; end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.academy_apply_credit() from public, anon, authenticated;
create trigger academy_check_purchase before insert on public.academy_receipts
for each row execute function public.academy_apply_credit();
create trigger academy_credit_wallet after insert on public.academy_receipts
for each row execute function public.academy_apply_credit();
notify pgrst, 'reload schema';
commit;
