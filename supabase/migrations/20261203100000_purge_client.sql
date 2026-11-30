-- Permanently removes one client account that has no deals or orders (an admin's "Delete client"), with its contacts,
-- occasions, follow-ups, people and groups. One call is one transaction: it removes everything or nothing.
-- Returns the stored photos, which the server removes afterwards.
create or replace function public.purge_client(p_company_id uuid, p_dry_run boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    v_files jsonb;
begin
    perform 1 from public.companies where id = p_company_id for update;
    if not found then
        return jsonb_build_object('found', false, 'files', '[]'::jsonb);
    end if;
    -- A deal that was already deleted (a mistake) does not count; an order always does.
    if exists (select 1 from public.leads where company_id = p_company_id and deleted_at is null)
       or exists (select 1 from public.orders o where o.company_id = p_company_id
                  or o.lead_id in (select id from public.leads where company_id = p_company_id)) then
        raise exception 'client_has_business' using errcode = 'P0001';
    end if;

    select coalesce(jsonb_agg(path), '[]'::jsonb) into v_files from (
        select photo_path as path from public.contacts where company_id = p_company_id
        union all select photo_path from public.recipients where company_id = p_company_id
    ) photos where path is not null;
    if p_dry_run then
        return jsonb_build_object('found', true, 'files', v_files);
    end if;

    -- People history can otherwise never be changed. The switch is part of this transaction.
    alter table public.recipient_audit disable trigger recipient_audit_no_change;
    delete from public.recipient_groups where company_id = p_company_id;
    delete from public.recipients where company_id = p_company_id;
    delete from public.leads where company_id = p_company_id;
    delete from public.companies where id = p_company_id;
    alter table public.recipient_audit enable trigger recipient_audit_no_change;

    return jsonb_build_object('found', true, 'files', v_files);
end; $$;

revoke all on function public.purge_client(uuid, boolean) from public, anon, authenticated;
grant execute on function public.purge_client(uuid, boolean) to service_role;
notify pgrst, 'reload schema';
