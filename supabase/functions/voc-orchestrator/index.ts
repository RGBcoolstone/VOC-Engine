import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const genres = new Set(["Trap", "Hip-Hop", "Afrobeats", "R&B", "Drill", "Amapiano", "Pop", "Rock"]);
const moods = new Set(["Dreamy", "Dark", "Energetic", "Melancholic", "Confident", "Chill"]);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return json({ error: "Sign in to prepare a generation request." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!supabaseUrl || !supabaseKey) {
    return json({ error: "Server authentication is not configured." }, 500);
  }

  const token = authorization.slice("Bearer ".length);
  const supabase = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Your session is invalid or expired." }, 401);
  const userId = authData.user.id;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }

  const projectId = typeof body.projectId === "string" ? body.projectId : "";
  const audioInputId = typeof body.audioInputId === "string" ? body.audioInputId : "";
  const genre = typeof body.genre === "string" ? body.genre : "";
  const mood = typeof body.mood === "string" ? body.mood : "";
  const direction = typeof body.direction === "string" ? body.direction.trim().slice(0, 500) : "";
  const durationSeconds = typeof body.durationSeconds === "number" ? body.durationSeconds : 30;

  if (!projectId || !audioInputId) {
    return json({ error: "A saved project and uploaded audio input are required." }, 400);
  }
  if (!genres.has(genre) || !moods.has(mood)) {
    return json({ error: "Choose a supported genre and mood." }, 400);
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds < 5 || durationSeconds > 180) {
    return json({ error: "Duration must be between 5 and 180 seconds." }, 400);
  }

  // All lookups run with the caller's JWT, so database RLS remains in force.
  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id, title, user_id")
    .eq("id", projectId)
    .eq("user_id", userId)
    .maybeSingle();

  if (projectError) return json({ error: "Could not validate the selected project." }, 500);
  if (!project) return json({ error: "Project not found or access denied." }, 404);

  const { data: audioInput, error: audioError } = await supabase
    .from("audio_inputs")
    .select("id, project_id, user_id, mime_type, file_size_bytes, duration_seconds")
    .eq("id", audioInputId)
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .maybeSingle();

  if (audioError) return json({ error: "Could not validate the selected audio input." }, 500);
  if (!audioInput) return json({ error: "Audio input not found or access denied." }, 404);

  return json({
    accepted: true,
    mode: "planning_only",
    generationAvailable: false,
    project: { id: project.id, title: project.title },
    input: {
      id: audioInput.id,
      mimeType: audioInput.mime_type,
      fileSizeBytes: audioInput.file_size_bytes,
      durationSeconds: audioInput.duration_seconds,
    },
    brief: {
      genre,
      mood,
      direction,
      durationSeconds,
      instrumental: true,
      vocals: false,
      lyrics: false,
    },
    pipeline: [
      { id: "classify", status: "planned", description: "Classify vocal, instrument, mixed, or unknown input." },
      { id: "transcribe", status: "planned", description: "Extract a reviewable melody score and confidence metadata." },
      { id: "arrange", status: "planned", description: "Build chords, rhythm, bass, and instrumental arrangement instructions." },
      { id: "generate", status: "blocked", description: "No generation provider has passed melody-retention and vocal-leakage tests yet." },
      { id: "quality-check", status: "planned", description: "Check melody similarity, audio integrity, and vocal leakage." },
      { id: "export", status: "planned", description: "Prepare the final instrumental for playback and download." },
    ],
    providerCandidates: {
      vocalTranscription: ["Basic Pitch", "RMVPE"],
      instrumentTranscription: ["dettato", "YourMT3+"],
      arrangement: ["AccoMontage2"],
      instrumentalGeneration: ["ACE-Step 1.5", "MuseControlLite", "YuE2"],
    },
    message: "Your project and input are valid. This endpoint currently prepares the pipeline plan only; it does not create a generation job or spend provider credits.",
  });
});
