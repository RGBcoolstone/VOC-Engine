# VOC Mixer persistence

Each row in `public.instrumental_arrangements` stores its own mixer configuration in the `mix_settings` JSONB column.

The column was added with:

```sql
alter table public.instrumental_arrangements
add column if not exists mix_settings jsonb not null default '{}'::jsonb;
```

The React studio reads this field for the signed-in owner of the saved arrangement. The **Save mixer settings** action updates only the matching arrangement ID and authenticated user's row. Existing row-level security remains responsible for authorizing the update; no service-role key is used in the browser.

The JSON stores the per-track instrument, volume, and mute values for lead, chords, bass, and drums. The solo selection remains a temporary listening/export control and is not persisted.

New and existing arrangements receive an empty JSON object by default, so they continue to use the default mixer until the user saves custom settings.

This persistence covers mixer configuration only. It does not persist generated audio or turn the sampled renderer into the planned AI generation engine.
