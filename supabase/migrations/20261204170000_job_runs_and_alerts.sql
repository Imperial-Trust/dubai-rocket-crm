-- Build failure alerting for scheduled jobs.
-- 1. job_runs: one row per run of a process-* edge function (written by _shared/job-run.ts).
-- 2. system_alerts: open problems for admins. One open alert per (source, title); a repeat
--    bumps occurrences / last_seen_at instead of adding rows.
-- 3. job_http_requests + cron_http_post(): lets a pg_cron job record which pg_net request
--    belongs to which job, so check_job_health() can read the responses in net._http_response
--    (that table has no URL column). See docs/security-hardening-deploy.md, section 5.
-- 4. check_job_health(), run by pg_cron every 5 minutes: raises, refreshes and resolves alerts,
--    and keeps 14 days of job_runs.

-- ---------- 1. job_runs ----------
CREATE TABLE public.job_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL CHECK (status IN ('ok', 'error')),
  duration_ms integer,
  summary jsonb,
  error text
);
CREATE INDEX job_runs_job_started_at_idx ON public.job_runs (job, started_at DESC);

REVOKE ALL ON public.job_runs FROM anon, authenticated;
GRANT SELECT ON public.job_runs TO authenticated;
GRANT ALL ON public.job_runs TO service_role;
ALTER TABLE public.job_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins and managers view job runs" ON public.job_runs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
-- No INSERT / UPDATE / DELETE policies: only the service role (edge functions) and
-- check_job_health() write here.

-- ---------- 2. system_alerts ----------
CREATE TABLE public.system_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  title text NOT NULL,
  detail text,
  resolved_at timestamptz,
  resolved_by uuid,
  occurrences integer NOT NULL DEFAULT 1 CHECK (occurrences >= 1),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  -- When a Telegram message last went out for this alert (at most once an hour).
  last_notified_at timestamptz
);
CREATE UNIQUE INDEX system_alerts_open_source_title_key ON public.system_alerts (source, title) WHERE resolved_at IS NULL;
CREATE INDEX system_alerts_open_idx ON public.system_alerts (severity, last_seen_at DESC) WHERE resolved_at IS NULL;

REVOKE ALL ON public.system_alerts FROM anon, authenticated;
GRANT SELECT ON public.system_alerts TO authenticated;
-- Admins may only mark an alert resolved; every other column stays as the backend wrote it.
GRANT UPDATE (resolved_at, resolved_by) ON public.system_alerts TO authenticated;
GRANT ALL ON public.system_alerts TO service_role;
ALTER TABLE public.system_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins and managers view system alerts" ON public.system_alerts FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
CREATE POLICY "Admins resolve system alerts" ON public.system_alerts FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') AND resolved_at IS NULL)
  WITH CHECK (public.has_role(auth.uid(), 'admin') AND resolved_at IS NOT NULL AND resolved_by = auth.uid());

CREATE OR REPLACE FUNCTION public.alert_severity_rank(_severity text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE _severity WHEN 'critical' THEN 3 WHEN 'warning' THEN 2 ELSE 1 END
$$;

-- Opens an alert, or refreshes the open one with the same source and title (occurrences + 1,
-- last_seen_at, latest detail; severity only ever goes up). Returns the row.
CREATE OR REPLACE FUNCTION public.raise_system_alert(_source text, _severity text, _title text, _detail text DEFAULT NULL)
RETURNS public.system_alerts
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.system_alerts AS a (source, severity, title, detail)
  VALUES (_source, _severity, _title, _detail)
  ON CONFLICT (source, title) WHERE resolved_at IS NULL DO UPDATE
    SET occurrences = a.occurrences + 1,
        last_seen_at = now(),
        detail = coalesce(EXCLUDED.detail, a.detail),
        severity = CASE
          WHEN public.alert_severity_rank(EXCLUDED.severity) > public.alert_severity_rank(a.severity) THEN EXCLUDED.severity
          ELSE a.severity
        END
  RETURNING a.*
$$;
REVOKE ALL ON FUNCTION public.raise_system_alert(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.raise_system_alert(text, text, text, text) TO service_role;

-- Closes the open alert with this source and title, if any (the problem went away).
CREATE OR REPLACE FUNCTION public.auto_resolve_system_alert(_source text, _title text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.system_alerts SET resolved_at = now()
  WHERE source = _source AND title = _title AND resolved_at IS NULL
$$;
REVOKE ALL ON FUNCTION public.auto_resolve_system_alert(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_resolve_system_alert(text, text) TO service_role;

-- ---------- 3. Which pg_net request belongs to which job ----------
CREATE TABLE public.job_http_requests (
  request_id bigint PRIMARY KEY,
  job text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_http_requests_job_created_at_idx ON public.job_http_requests (job, created_at DESC);
REVOKE ALL ON public.job_http_requests FROM anon, authenticated;
GRANT ALL ON public.job_http_requests TO service_role;
ALTER TABLE public.job_http_requests ENABLE ROW LEVEL SECURITY;
-- No policies: internal bookkeeping, read only by check_job_health().

-- Calls a job's edge function from pg_cron and records the request id. Use it in the cron
-- command instead of a bare net.http_post (docs/security-hardening-deploy.md, section 5).
-- The timeout is long on purpose: pg_net stops waiting after it, and a run that takes longer
-- than the default 5 seconds would otherwise count as a timed-out call.
CREATE OR REPLACE FUNCTION public.cron_http_post(_job text, _url text, _secret_name text, _timeout_ms integer DEFAULT 55000)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _secret text;
  _id bigint;
BEGIN
  SELECT decrypted_secret INTO _secret FROM vault.decrypted_secrets WHERE name = _secret_name;
  IF _secret IS NULL THEN
    RAISE EXCEPTION 'cron_http_post: vault secret % is missing', _secret_name;
  END IF;
  _id := net.http_post(
    url := _url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', _secret),
    timeout_milliseconds := _timeout_ms
  );
  INSERT INTO public.job_http_requests (request_id, job) VALUES (_id, _job) ON CONFLICT (request_id) DO NOTHING;
  RETURN _id;
END;
$$;
REVOKE ALL ON FUNCTION public.cron_http_post(text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cron_http_post(text, text, text, integer) TO service_role;

-- ---------- 4. Health check ----------
-- Alert titles are fixed strings so a repeat refreshes the same open alert (the app translates them).
CREATE OR REPLACE FUNCTION public.check_job_health()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _jobs constant text[] := ARRAY[
    'process-campaign-calls', 'process-ready-to-call', 'process-email-queue',
    'process-meeting-reminders', 'process-event-reminders'
  ];
  _fail_streak constant integer := 3;               -- this many failed calls in a row raise an alert
  _stale_after constant interval := interval '10 minutes';
  _keep_runs constant interval := interval '14 days';
  _has_http boolean := to_regclass('net._http_response') IS NOT NULL;
  _has_cron boolean := to_regclass('cron.job') IS NOT NULL AND to_regclass('cron.job_run_details') IS NOT NULL;
  _job text;
  _n integer;
  _bad integer;
  _latest_ok boolean;
  _last_detail text;
  _scheduled boolean;
  _any_runs boolean;
  _last_ok timestamptz;
  _latest_status text;
  _raised integer := 0;
  _deleted integer;
BEGIN
  FOREACH _job IN ARRAY _jobs LOOP
    -- Last successful run (job_runs) and whether this job has run at all lately.
    SELECT max(started_at) FILTER (WHERE status = 'ok'), count(*) > 0
      INTO _last_ok, _any_runs
      FROM job_runs WHERE job = _job AND started_at > now() - _keep_runs;

    -- a) HTTP responses pg_net received for this job's recent calls (via cron_http_post).
    _n := 0; _bad := 0; _latest_ok := NULL; _last_detail := NULL;
    IF _has_http THEN
      EXECUTE $q$
        WITH recent AS (
          SELECT r.status_code, r.timed_out, r.error_msg, r.created,
                 (coalesce(r.timed_out, false) OR r.status_code IS NULL OR r.status_code NOT BETWEEN 200 AND 299) AS bad
          FROM public.job_http_requests q
          JOIN net._http_response r ON r.id = q.request_id
          WHERE q.job = $1
          ORDER BY r.created DESC
          LIMIT $2
        )
        SELECT count(*)::int,
               (count(*) FILTER (WHERE bad))::int,
               (SELECT NOT bad FROM recent ORDER BY created DESC LIMIT 1),
               (SELECT CASE
                         WHEN coalesce(timed_out, false) THEN 'timed out'
                         WHEN status_code IS NULL THEN coalesce(error_msg, 'no response')
                         ELSE 'HTTP ' || status_code
                       END
                  FROM recent ORDER BY created DESC LIMIT 1)
        FROM recent
      $q$ INTO _n, _bad, _latest_ok, _last_detail USING _job, _fail_streak;
    END IF;
    IF _n >= _fail_streak AND _bad = _n THEN
      PERFORM raise_system_alert(_job, 'critical', 'HTTP calls failing',
        format('The last %s scheduled calls failed. Latest: %s.', _n, _last_detail));
      _raised := _raised + 1;
    ELSIF _latest_ok OR (_n = 0 AND _last_ok > now() - _stale_after) THEN
      PERFORM auto_resolve_system_alert(_job, 'HTTP calls failing');
    END IF;

    -- b) The pg_cron command itself failing (for example a missing vault secret).
    _scheduled := NULL;
    IF _has_cron THEN
      SELECT bool_or(j.active) INTO _scheduled
        FROM cron.job j WHERE j.command ILIKE '%/functions/v1/' || _job || '%';
      SELECT count(*)::int, (count(*) FILTER (WHERE status = 'failed'))::int,
             (array_agg(status ORDER BY start_time DESC))[1] = 'succeeded',
             (array_agg(left(return_message, 300) ORDER BY start_time DESC))[1]
        INTO _n, _bad, _latest_ok, _last_detail
        FROM (
          SELECT d.status, d.return_message, d.start_time
          FROM cron.job_run_details d
          JOIN cron.job j ON j.jobid = d.jobid
          WHERE j.command ILIKE '%/functions/v1/' || _job || '%'
            AND d.status IN ('succeeded', 'failed')
          ORDER BY d.start_time DESC
          LIMIT _fail_streak
        ) s;
      IF _n >= _fail_streak AND _bad = _n THEN
        PERFORM raise_system_alert(_job, 'critical', 'Scheduler command failing',
          format('The last %s scheduler runs failed. Latest: %s', _n, coalesce(_last_detail, 'no message')));
        _raised := _raised + 1;
      ELSIF _latest_ok OR _scheduled IS NOT TRUE THEN
        PERFORM auto_resolve_system_alert(_job, 'Scheduler command failing');
      END IF;
    END IF;

    -- c) No successful run for too long. Only for jobs that have run in the last 14 days and,
    --    when pg_cron can be read, are still scheduled (a switched-off job is not an outage).
    IF _any_runs AND (_scheduled IS TRUE OR NOT _has_cron)
       AND (_last_ok IS NULL OR _last_ok < now() - _stale_after) THEN
      PERFORM raise_system_alert(_job, 'critical', 'No successful run',
        CASE WHEN _last_ok IS NULL THEN 'No successful run in the last 14 days.'
             ELSE 'Last successful run: ' || to_char(_last_ok AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC.' END);
      _raised := _raised + 1;
    ELSE
      PERFORM auto_resolve_system_alert(_job, 'No successful run');
    END IF;

    -- d) The run-level alert from _shared/job-run.ts closes once the latest run succeeded.
    SELECT status INTO _latest_status FROM job_runs WHERE job = _job ORDER BY started_at DESC LIMIT 1;
    IF _latest_status = 'ok' THEN
      PERFORM auto_resolve_system_alert(_job, 'Job run failed');
    END IF;
  END LOOP;

  -- Retention.
  DELETE FROM job_runs WHERE started_at < now() - _keep_runs;
  GET DIAGNOSTICS _deleted = ROW_COUNT;
  DELETE FROM job_http_requests WHERE created_at < now() - interval '1 day';

  RETURN jsonb_build_object('alerts_raised', _raised, 'job_runs_deleted', _deleted);
END;
$$;
REVOKE ALL ON FUNCTION public.check_job_health() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_job_health() TO service_role;

-- Every 5 minutes. cron.schedule replaces a job with the same name, so re-running is safe.
DO $$
BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN
    PERFORM cron.schedule('check-job-health', '*/5 * * * *', 'SELECT public.check_job_health()');
  END IF;
END;
$$;
