drop policy if exists "Allow public insert of sensor readings"
  on public.sensor_readings;

revoke insert on public.sensor_readings from public, anon, authenticated;
grant select on public.sensor_readings to anon, authenticated;
grant select, insert on public.sensor_readings to service_role;
grant usage, select on sequence public.sensor_readings_id_seq to service_role;
