-- Add one client, or change their name, colour or pictures. Change the four values, then Run.
-- First add the person's email: Authentication > Users > Add user > Create new user, with "Auto Confirm User" ticked.
do $$
declare
  v_slug   text := 'client-name';          -- the end of their link, small letters and dashes
  v_name   text := 'Client Name';
  v_accent text := '#1B1B1A';               -- their Sigstyle colour
  v_email  text := 'client@example.com';
  v_client uuid;
  v_user   uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(v_email);
  if v_user is null then raise exception 'No user with the email %. Add them under Authentication > Users first.', v_email; end if;
  insert into public.clients (slug, name, accent) values (v_slug, v_name, v_accent)
    on conflict (slug) do update set name = excluded.name, accent = excluded.accent returning id into v_client;
  insert into public.members (user_id, client_id) values (v_user, v_client) on conflict do nothing;
end $$;
