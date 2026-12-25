-- Fills one client's Home with made-up videos, to try it. Change the short name if it isn't yours, then Run.
-- Running it again starts the sample over: it DELETES every batch and video of that client first. Never use it on a real client.
do $$
declare
  v_slug   text := 'taiyi';
  v_client uuid;
  v_batch  uuid;
begin
  select id into v_client from public.clients where slug = v_slug;
  if v_client is null then raise exception 'No client called %. Run add-client.sql first.', v_slug; end if;
  delete from public.batches where client_id = v_client;
  insert into public.batches (client_id, film_by) values (v_client, current_date + 14) returning id into v_batch;
  insert into public.topics (client_id, batch_id, title, stage, position, stage_at, still) values
    (v_client, v_batch, 'Building isn''t the hard part', 'check', 1, now(), v_slug || '/building.jpg'),
    (v_client, v_batch, 'Why editing took longer than building', 'check', 2, now() - interval '1 day', v_slug || '/editing.jpg'),
    (v_client, v_batch, 'What I would tell myself a year ago', 'voice', 3, now(), null),
    (v_client, v_batch, 'The tool I stopped using', 'voice', 4, now(), null),
    (v_client, v_batch, 'One question I ask every client', 'film', 5, now(), null),
    (v_client, v_batch, 'My whole setup in 30 seconds', 'editing', 6, now(), null);
end $$;
