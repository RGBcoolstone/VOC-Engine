# VOC Orchestrator Edge Function

This authenticated Supabase Edge Function validates ownership of a saved project and audio input, then returns a proposed multi-engine pipeline plan.

## Deploy target
- Function: `voc-orchestrator`
- JWT verification: enabled
- Method: POST
- No provider credentials are read or called.

## Request
```json
{
  "projectId": "saved-project-uuid",
  "audioInputId": "saved-audio-input-uuid",
  "genre": "Trap",
  "mood": "Dark",
  "direction": "Preserve the main melody; atmospheric and rhythmic.",
  "durationSeconds": 30
}
```

Call through `supabase.functions.invoke('voc-orchestrator', { body })` from an authenticated client.

## Current behaviour
- Verifies the caller's JWT using Supabase Auth.
- Queries projects and audio_inputs with the caller's JWT, preserving RLS.
- Confirms both records belong to the caller and the audio belongs to the selected project.
- Validates genre, mood, direction length, and requested duration.
- Returns a pipeline plan and candidate engine roles.
- Explicitly reports `generationAvailable: false` and `mode: planning_only`.

It does not insert a generation row, invoke a model, or spend credits. A worker and a qualified provider adapter must be implemented before actual generation is enabled.
