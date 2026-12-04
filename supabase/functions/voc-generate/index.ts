import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("VOC_APP_ORIGIN") ?? "https://voc-engine.vercel.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const workerUrl = Deno.env.get("VOC_GENERATION_WORKER_URL");
  const workerToken = Deno.env.get("VOC_GENERATION_WORKER_TOKEN");

  if (!supabaseUrl || !anonKey || !serviceRoleKey) return json(500, { error: "Generation service is not configured correctly." });
  if (!workerUrl || !workerToken) return json(503, {
    code: "GENERATION_WORKER_NOT_CONFIGURED",
    error: "The instrumental generation worker is not connected yet. Your melody has not been queued.",
  });

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json(401, { error: "Sign in before generating a beat." });

  let body: { projectId?: string; transcriptionId?: string; genre?: string; mood?: string; tempoBpm?: number };
  try { body = await req.json(); } catch { return json(400, { error: "Request body must be valid JSON." }); }
  if (!body.projectId || !body.transcriptionId) return json(400, { error: "A project and reviewed melody transcription are required." });
  if (body.tempoBpm !== undefined && (!Number.isInteger(body.tempoBpm) || body.tempoBpm < 50 || body.tempoBpm > 200)) {
    return json(400, { error: "Tempo must be a whole number between 50 and 200 BPM." });
  }
  const safeText = (value: unknown, fallback: string) => typeof value === "string" ? value.trim().slice(0, 80) || fallback : fallback;

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json(401, { error: "Your session is invalid or expired. Sign in again." });

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const [{ data: project, error: projectError }, { data: transcription, error: transcriptionError }] = await Promise.all([
    admin.from("projects").select("id,user_id,title").eq("id", body.projectId).eq("user_id", user.id).maybeSingle(),
    admin.from("melody_transcriptions").select("id,project_id,audio_input_id,user_id,status,note_events,note_count,audio_duration_seconds,reviewed_at")
      .eq("id", body.transcriptionId).eq("project_id", body.projectId).eq("user_id", user.id).maybeSingle(),
  ]);
  if (projectError || !project) return json(404, { error: "Project not found." });
  if (transcriptionError || !transcription) return json(404, { error: "Melody transcription not found." });
  if (!transcription.reviewed_at || transcription.status !== "completed") return json(409, { error: "Review and save your melody notes before generating an instrumental." });
  if (!Array.isArray(transcription.note_events) || transcription.note_events.length === 0) return json(422, { error: "The reviewed melody contains no note events." });
  if (transcription.note_events.length > 2000) return json(422, { error: "This melody has too many note events for one generation request." });

  // Resolve the private source audio server-side. The short-lived URL is sent only
  // to the authenticated worker so it can preserve the original lead recording.
  const { data: audioInput, error: audioInputError } = await admin.from("audio_inputs")
    .select("id,storage_path,mime_type,file_size_bytes,duration_seconds")
    .eq("id", transcription.audio_input_id)
    .eq("project_id", project.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (audioInputError || !audioInput) return json(404, { error: "The original melody audio could not be found." });
  const { data: sourceAudio, error: sourceAudioError } = await admin.storage
    .from("voc-audio")
    .createSignedUrl(audioInput.storage_path, 15 * 60);
  if (sourceAudioError || !sourceAudio?.signedUrl) return json(500, { error: "Could not securely prepare the original melody for generation." });

  const generationId = crypto.randomUUID();
  const genre = safeText(body.genre, "unspecified");
  const mood = safeText(body.mood, "unspecified");
  const tempoBpm = body.tempoBpm ?? null;
  const settings = {
    contract_version: "voc-generation-worker-v1",
    transcription_id: transcription.id,
    genre,
    mood,
    tempo_bpm: tempoBpm,
    instrumental_only: true,
    vocals: false,
    lyrics: false,
  };

  const { data: quota, error: quotaError } = await admin.rpc("create_generation_with_quota", {
    p_generation_id: generationId,
    p_project_id: project.id,
    p_user_id: user.id,
    p_audio_input_id: transcription.audio_input_id,
    p_provider: "voc-worker",
    p_model: "worker-selected",
    p_settings: settings,
  });
  if (quotaError || !quota) return json(500, { error: "Could not reserve a generation slot. Please try again." });
  if (quota.allowed !== true) {
    return json(429, {
      code: quota.code,
      error: "You've reached your daily generation limit.",
      plan: quota.plan,
      daily_limit: quota.daily_limit,
      used: quota.used,
      remaining: quota.remaining,
      reset_at: quota.reset_at,
    });
  }

  const workerPayload = {
    contract_version: "voc-generation-worker-v1",
    generation_id: generationId,
    user_reference: user.id,
    project_reference: project.id,
    melody: {
      transcription_id: transcription.id,
      note_events: transcription.note_events,
      note_count: transcription.note_count,
      duration_seconds: transcription.audio_duration_seconds,
      source_audio: {
        url: sourceAudio.signedUrl,
        mime_type: audioInput.mime_type,
        file_size_bytes: audioInput.file_size_bytes,
        duration_seconds: audioInput.duration_seconds,
        download_before_url_expiry: true,
      },
    },
    brief: { genre, mood, tempo_bpm: tempoBpm },
    output: {
      format: "wav",
      instrumental_only: true,
      vocals: false,
      lyrics: false,
      preserve_reviewed_lead_melody: true,
      source_lead_must_remain_untouched: true,
      generate_accompaniment: ["drums", "bass", "chords", "supporting_instruments"],
      mix_original_lead_with_accompaniment: true,
      validate_harmonic_fit_before_marking_complete: true,
    },
  };

  try {
    const response = await fetch(workerUrl, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${workerToken}`,
        "Content-Type": "application/json",
        "Idempotency-Key": generationId,
      },
      body: JSON.stringify(workerPayload),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || typeof result.job_id !== "string" || !result.job_id) {
      await admin.from("generations").update({
        status: "failed",
        error_message: "Generation worker rejected the request.",
        completed_at: new Date().toISOString(),
      }).eq("id", generationId).eq("user_id", user.id);
      return json(502, { error: "The generation worker could not accept this request. No audio was generated." });
    }
    await admin.from("generations").update({
      settings: { ...settings, worker_job_id: result.job_id },
    }).eq("id", generationId).eq("user_id", user.id);
    return json(202, {
      generation_id: generationId,
      job_id: result.job_id,
      status: "queued",
      plan: quota.plan,
      daily_limit: quota.daily_limit,
      used: quota.used,
      remaining: quota.remaining,
      reset_at: quota.reset_at,
    });
  } catch {
    await admin.from("generations").update({
      status: "failed",
      error_message: "Generation worker was unreachable.",
      completed_at: new Date().toISOString(),
    }).eq("id", generationId).eq("user_id", user.id);
    return json(502, { error: "The generation worker is unreachable. No audio was generated." });
  }
});