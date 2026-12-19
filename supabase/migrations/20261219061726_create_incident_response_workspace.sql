/*
# Create the Smart Incident Reporting workspace

1. New Tables
- `incidents` stores the minimal public case record needed for reporting, tracking, routing, and response metrics.
- `incident_updates` stores each status change and action as an append-only audit event.

2. Incident columns
- `id` is the internal UUID primary key.
- `case_id` is the human-facing traceable case identifier.
- `incident_type`, `location`, and `description` describe the report.
- `latitude` and `longitude` preserve optional location context when a valid fix is available.
- `source` identifies a public report or IoT alert.
- `priority` records the operational priority used for review.
- `status` follows the lifecycle: received, validated, assigned, in_progress, resolved, or escalated.
- `assigned_team`, `next_action`, `reported_at`, `updated_at`, and `resolved_at` support accountable response metrics.

3. Audit columns
- `incident_id` links an audit event to its case.
- `status`, `action`, `note`, `actor_role`, and `created_at` record what happened and when.

4. Security
- Enable row-level security on both tables.
- This prototype is intentionally single-tenant and uses minimal, non-sensitive demo data, so the public demo can submit, read, update, and delete shared case records.
- Grant only the CRUD operations required by the browser client to `anon` and `authenticated`.
- Add separate policies for each CRUD verb on both tables.

5. Important notes
- The app is a prototype concept, not certified emergency dispatch software.
- Real deployments must replace the shared demo access model with approved authentication, authority routing, retention rules, and a security review before connecting real incidents.
*/

CREATE TABLE IF NOT EXISTS public.incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id text NOT NULL UNIQUE,
  incident_type text NOT NULL,
  location text NOT NULL,
  description text NOT NULL,
  latitude numeric,
  longitude numeric,
  source text NOT NULL DEFAULT 'public_report' CHECK (source IN ('public_report', 'iot_alert')),
  priority text NOT NULL DEFAULT 'standard' CHECK (priority IN ('standard', 'high', 'critical')),
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'validated', 'assigned', 'in_progress', 'resolved', 'escalated')),
  assigned_team text,
  next_action text NOT NULL DEFAULT 'Verify location',
  reported_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.incident_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('received', 'validated', 'assigned', 'in_progress', 'resolved', 'escalated')),
  action text NOT NULL,
  note text NOT NULL DEFAULT '',
  actor_role text NOT NULL DEFAULT 'response coordinator',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS incidents_status_idx ON public.incidents(status);
CREATE INDEX IF NOT EXISTS incidents_reported_at_idx ON public.incidents(reported_at DESC);
CREATE INDEX IF NOT EXISTS incident_updates_incident_id_idx ON public.incident_updates(incident_id, created_at DESC);

ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_updates ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.incidents TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.incident_updates TO anon, authenticated;

DROP POLICY IF EXISTS "Public demo can read incidents" ON public.incidents;
CREATE POLICY "Public demo can read incidents" ON public.incidents FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Public demo can create incidents" ON public.incidents;
CREATE POLICY "Public demo can create incidents" ON public.incidents FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Public demo can update incidents" ON public.incidents;
CREATE POLICY "Public demo can update incidents" ON public.incidents FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Public demo can delete incidents" ON public.incidents;
CREATE POLICY "Public demo can delete incidents" ON public.incidents FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public demo can read incident updates" ON public.incident_updates;
CREATE POLICY "Public demo can read incident updates" ON public.incident_updates FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Public demo can create incident updates" ON public.incident_updates;
CREATE POLICY "Public demo can create incident updates" ON public.incident_updates FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Public demo can update incident updates" ON public.incident_updates;
CREATE POLICY "Public demo can update incident updates" ON public.incident_updates FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Public demo can delete incident updates" ON public.incident_updates;
CREATE POLICY "Public demo can delete incident updates" ON public.incident_updates FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.incidents (case_id, incident_type, location, description, source, priority, status, assigned_team, next_action, reported_at, updated_at)
VALUES
  ('JF-0241', 'Collision', 'Road junction A', 'Two-vehicle collision reported near the east crossing.', 'iot_alert', 'high', 'received', NULL, 'Verify location', now() - interval '2 minutes', now() - interval '2 minutes'),
  ('JF-0240', 'Obstruction', 'Highway sector B', 'Debris is blocking the left lane after a reported impact.', 'public_report', 'standard', 'assigned', 'Road safety unit', 'Dispatch follow-up', now() - interval '8 minutes', now() - interval '5 minutes'),
  ('JF-0238', 'Collision', 'Town centre C', 'Minor collision with traffic slowing through the centre.', 'public_report', 'high', 'in_progress', 'Traffic response team', 'Update case status', now() - interval '21 minutes', now() - interval '9 minutes'),
  ('JF-0232', 'Hazard', 'Ring road D', 'Unmarked road hazard reported by multiple witnesses.', 'iot_alert', 'critical', 'escalated', 'Emergency coordination', 'Review escalation rule', now() - interval '46 minutes', now() - interval '3 minutes')
ON CONFLICT (case_id) DO NOTHING;

INSERT INTO public.incident_updates (incident_id, status, action, note, actor_role, created_at)
SELECT id, 'received', 'Report received', 'System confirmed the incident submission.', 'intake system', reported_at FROM public.incidents WHERE case_id = 'JF-0241'
ON CONFLICT DO NOTHING;
INSERT INTO public.incident_updates (incident_id, status, action, note, actor_role, created_at)
SELECT id, 'received', 'Report received', 'Public report entered into the response queue.', 'intake system', reported_at FROM public.incidents WHERE case_id = 'JF-0240'
ON CONFLICT DO NOTHING;
INSERT INTO public.incident_updates (incident_id, status, action, note, actor_role, created_at)
SELECT id, 'assigned', 'Team assigned', 'Road safety unit accepted the follow-up.', 'dispatch coordinator', updated_at FROM public.incidents WHERE case_id = 'JF-0240'
ON CONFLICT DO NOTHING;
INSERT INTO public.incident_updates (incident_id, status, action, note, actor_role, created_at)
SELECT id, 'received', 'Report received', 'Public report entered into the response queue.', 'intake system', reported_at FROM public.incidents WHERE case_id = 'JF-0238'
ON CONFLICT DO NOTHING;
INSERT INTO public.incident_updates (incident_id, status, action, note, actor_role, created_at)
SELECT id, 'assigned', 'Team assigned', 'Traffic response team accepted the case.', 'dispatch coordinator', reported_at + interval '7 minutes' FROM public.incidents WHERE case_id = 'JF-0238'
ON CONFLICT DO NOTHING;
INSERT INTO public.incident_updates (incident_id, status, action, note, actor_role, created_at)
SELECT id, 'in_progress', 'Response started', 'Team is assessing the scene and coordinating traffic flow.', 'traffic response team', updated_at FROM public.incidents WHERE case_id = 'JF-0238'
ON CONFLICT DO NOTHING;
INSERT INTO public.incident_updates (incident_id, status, action, note, actor_role, created_at)
SELECT id, 'received', 'Report received', 'Sensor alert entered the response queue.', 'intake system', reported_at FROM public.incidents WHERE case_id = 'JF-0232'
ON CONFLICT DO NOTHING;
INSERT INTO public.incident_updates (incident_id, status, action, note, actor_role, created_at)
SELECT id, 'assigned', 'Team assigned', 'Emergency coordination accepted the review.', 'dispatch coordinator', reported_at + interval '6 minutes' FROM public.incidents WHERE case_id = 'JF-0232'
ON CONFLICT DO NOTHING;
INSERT INTO public.incident_updates (incident_id, status, action, note, actor_role, created_at)
SELECT id, 'escalated', 'Escalation review', 'Case exceeded the configured review window.', 'accountability monitor', updated_at FROM public.incidents WHERE case_id = 'JF-0232'
ON CONFLICT DO NOTHING;