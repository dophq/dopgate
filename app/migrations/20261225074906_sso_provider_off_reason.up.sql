-- Why a provider was last turned off, so the dashboard can keep warning
-- about one that new credentials turned off. The audit log has it too, but
-- only until retention removes the record. Null while a provider is on, and
-- for one that never was.
ALTER TABLE sso_providers
  ADD COLUMN off_reason TEXT CHECK (off_reason IN ('requested', 'credentials_changed'));

-- Providers that are off already take the reason from their last record.
-- `\u0000` is valid in the stored text and refused by jsonb.
UPDATE sso_providers SET off_reason = (
  SELECT replace(metadata, '\u0000', '\ufffd')::jsonb->>'reason' FROM audit_events
  WHERE action = 'sso_provider.disabled' AND resource_id = sso_providers.id
  ORDER BY created_at DESC, id DESC LIMIT 1
) WHERE NOT enabled;
