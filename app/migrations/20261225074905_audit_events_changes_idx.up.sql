-- The dashboard lists the newest five changes made by admins, setup and the
-- command line. Among millions of sign-ins those are rare, so finding them
-- by time read most of the log. This index holds only them. The conditions
-- are the ones in `latest_changes`, word for word: Postgres uses a partial
-- index only when the query repeats what it was built with.
CREATE INDEX audit_events_changes_idx ON audit_events(created_at DESC, id DESC)
  WHERE actor_type IN ('root', 'admin', 'service', 'system')
    AND NOT (actor_type = 'service' AND resource_type IS NOT DISTINCT FROM 'user');
