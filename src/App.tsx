import { FormEvent, useEffect, useRef, useState } from 'react'
import { AudioLines, ArrowUpRight, ChevronDown, CircleHelp, Clock3, Disc3, FileAudio2, Library, LogIn, LogOut, Mic, Radio, Settings2, SlidersHorizontal, Sparkles, Upload, WandSparkles, X } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import type { TranscriptionResult } from './lib/transcription'
import MelodyNoteReview from './components/MelodyNoteReview'
import ArrangementStudio from './components/ArrangementStudio'
import AudioTrimmer from './components/AudioTrimmer'
import PlanUsagePanel from './components/PlanUsagePanel'
import type { Arrangement } from './lib/arrangement'
import { runBeatPipeline } from './lib/beat-pipeline'

const genres = ['Trap', 'Hip-Hop', 'Afrobeats', 'R&B', 'Drill', 'Amapiano', 'Pop', 'Rock']
const moods = ['Dreamy', 'Dark', 'Energetic', 'Melancholic', 'Confident', 'Chill']
type SavedProject = { id: string; title: string; genre: string | null; mood: string | null; created_at: string }
type PipelinePlan = { requestId: string; requestStatus: string; createdAt: string; mode: string; generationAvailable: boolean; pipeline: { id: string; status: string; description: string }[]; message: string }
type SavedTranscription = TranscriptionResult & { id: string; status: string; reviewed_at?: string | null }

export default function App() {
  const [showLanding, setShowLanding] = useState(true)
  const [landingLeaving, setLandingLeaving] = useState(false)
  const [genre, setGenre] = useState('Trap')
  const [mood, setMood] = useState('Dark')
  const [direction, setDirection] = useState('')
  const [title, setTitle] = useState('Untitled beat')
  const [file, setFile] = useState<File | null>(null)
  const [recording, setRecording] = useState(false)
  const [recordingBusy, setRecordingBusy] = useState(false)
  const [audioPreviewUrl, setAudioPreviewUrl] = useState('')
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const recordingChunksRef = useRef<Blob[]>([])
  const [notice, setNotice] = useState('')
  const [user, setUser] = useState<User | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signup')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [activeProjectId, setActiveProjectId] = useState('')
  const [audioInputId, setAudioInputId] = useState('')
  const [pipelinePlan, setPipelinePlan] = useState<PipelinePlan | null>(null)
  const [transcribing, setTranscribing] = useState(false)
  const [transcriptionProgress, setTranscriptionProgress] = useState(0)
  const [transcription, setTranscription] = useState<SavedTranscription | null>(null)
  const [savingReview, setSavingReview] = useState(false)
  const [arrangement, setArrangement] = useState<{ id: string; data: Arrangement } | null>(null)
  const [arrangementBusy, setArrangementBusy] = useState(false)
  const [generationRequestBusy, setGenerationRequestBusy] = useState(false)
  const [generationRequestId, setGenerationRequestId] = useState('')
  const [usageRefreshKey, setUsageRefreshKey] = useState(0)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [projects, setProjects] = useState<SavedProject[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!showLanding) return
    const targets = document.querySelectorAll(
      '.landing-main > section:not(.landing-hero), .landing-steps > *, .landing-feature-band'
    )
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (!('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible')
          observer.unobserve(entry.target)
        }
      })
    }, { threshold: 0.14, rootMargin: '0px 0px -7% 0px' })
    targets.forEach(target => {
      target.classList.add('scroll-reveal')
      observer.observe(target)
    })
    return () => observer.disconnect()
  }, [showLanding])

  useEffect(() => {
    if (!file) { setAudioPreviewUrl(''); return }
    const url = URL.createObjectURL(file)
    setAudioPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  useEffect(() => () => {
    mediaStreamRef.current?.getTracks().forEach(track => track.stop())
  }, [])

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setNotice('Microphone recording is not supported here. Try an up-to-date browser over HTTPS.')
      return
    }
    setRecordingBusy(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStreamRef.current = stream
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : ''
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      recordingChunksRef.current = []
      recorder.ondataavailable = event => {
        if (event.data.size) recordingChunksRef.current.push(event.data)
      }
      recorder.onerror = () => setNotice('Recording failed. Please try again.')
      recorder.onstop = () => {
        const blob = new Blob(recordingChunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        const recordedFile = new File([blob], 'voc-melody-' + Date.now() + '.webm', { type: blob.type })
        if (recordedFile.size > 20 * 1024 * 1024) {
          setNotice('Recording exceeds the 20 MB limit. Please make a shorter recording.')
        } else {
          setFile(recordedFile)
          setActiveProjectId(''); setAudioInputId(''); setTranscription(null); setArrangement(null); setPipelinePlan(null)
          setNotice('Melody recorded. Preview it, then save your project.')
        }
        mediaStreamRef.current?.getTracks().forEach(track => track.stop())
        mediaStreamRef.current = null
        setRecording(false)
      }
      mediaRecorderRef.current = recorder
      recorder.start()
      setRecording(true)
      setNotice('Recording in progress. Stop when you have captured your melody.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Microphone permission was not granted.')
      mediaStreamRef.current?.getTracks().forEach(track => track.stop())
      mediaStreamRef.current = null
    } finally {
      setRecordingBusy(false)
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop()
  }

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null))
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase || !user) { setProjects([]); return }
    void supabase.from('profiles').upsert({
      id: user.id,
      display_name: user.user_metadata?.display_name || user.email?.split('@')[0] || 'Artist',
    }, { onConflict: 'id' })
    void supabase.from('projects').select('id,title,genre,mood,created_at').order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) setNotice('Could not load your library: ' + error.message)
        else setProjects((data ?? []) as SavedProject[])
      })
  }, [user])

  function chooseFile(next?: File) {
    if (!next) return
    if (!next.type.startsWith('audio/')) return setNotice('Please choose an audio file.')
    if (next.size > 20 * 1024 * 1024) return setNotice('The sample must be smaller than 20 MB.')
    setFile(next); setActiveProjectId(''); setAudioInputId(''); setTranscription(null); setArrangement(null); setPipelinePlan(null); setNotice('Save this melody as a project before transcribing it.')
  }

  async function handleAuth(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return setNotice('Supabase is not configured in this deployment.')
    setAuthBusy(true); setNotice('')
    try {
      if (authMode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email, password,
          options: { data: { display_name: displayName.trim() } },
        })
        if (error) throw error
        if (!data.session) {
          setNotice('Account created, but Supabase did not return a session. Check the email confirmation setting or try signing in.')
          setAuthMode('signin')
        } else {
          setAuthOpen(false)
          setNotice('Your account is ready. Welcome to VOC-Engine.')
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        setAuthOpen(false); setNotice('You are signed in.')
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Authentication failed. Please try again.')
    } finally { setAuthBusy(false) }
  }

  async function saveProject() {
    if (!supabase) return setNotice('Supabase is not configured in this deployment.')
    if (!user) { setAuthOpen(true); setAuthMode('signup'); return setNotice('Create an account or sign in to save your melody.') }
    setSaving(true); setNotice('')
    try {
      const { data: project, error: projectError } = await supabase.from('projects').insert({
        user_id: user.id,
        title: title.trim() || 'Untitled beat',
        genre,
        mood,
        prompt: direction.trim() || null,
      }).select('id,title,genre,mood,created_at').single()
      if (projectError) throw projectError

      if (file) {
        const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'audio'
        const storagePath = user.id + '/' + project.id + '/' + crypto.randomUUID() + '.' + extension
        const { error: uploadError } = await supabase.storage.from('voc-audio').upload(storagePath, file, {
          contentType: file.type,
          cacheControl: '3600',
          upsert: false,
        })
        if (uploadError) throw uploadError
        const { data: savedInput, error: inputError } = await supabase.from('audio_inputs').insert({
          project_id: project.id,
          user_id: user.id,
          storage_path: storagePath,
          original_filename: file.name,
          mime_type: file.type,
          file_size_bytes: file.size,
        }).select('id').single()
        if (inputError || !savedInput) {
          await supabase.storage.from('voc-audio').remove([storagePath])
          throw inputError || new Error('Could not retrieve the saved audio input.')
        }
        setAudioInputId(savedInput.id)
      }
      setActiveProjectId(project.id)
      setPipelinePlan(null)
      setTranscription(null)
      setArrangement(null)
      if (!file) setAudioInputId('')
      setProjects(current => [project as SavedProject, ...current])
      setNotice(file ? 'Project and melody saved securely to your library.' : 'Project saved. Add a melody sample whenever you are ready.')
      setLibraryOpen(true)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save this project.')
    } finally { setSaving(false) }
  }

  async function runTranscription() {
    if (!supabase || !user) { setAuthOpen(true); setAuthMode('signin'); setNotice('Sign in to transcribe and save your melody notes.'); return }
    if (!activeProjectId || !audioInputId) { setNotice('Save a project with an uploaded melody first.'); return }
    setTranscribing(true); setTranscriptionProgress(0); setTranscription(null)
    setNotice('Loading the transcription model. The first run may take a little longer…')
    try {
      let audioFile = file
      if (!audioFile) {
        const { data: input, error: inputError } = await supabase.from('audio_inputs')
          .select('storage_path, original_filename, mime_type').eq('id', audioInputId)
          .eq('project_id', activeProjectId).eq('user_id', user.id).single()
        if (inputError || !input) throw inputError || new Error('Saved audio input not found.')
        const { data: blob, error: downloadError } = await supabase.storage.from('voc-audio').download(input.storage_path)
        if (downloadError || !blob) throw downloadError || new Error('Could not download your private audio sample.')
        audioFile = new File([blob], input.original_filename || 'melody-audio', { type: input.mime_type || blob.type || 'audio/wav' })
      }
      const { transcribeMelody } = await import('./lib/transcription')
      const result = await transcribeMelody(audioFile, setTranscriptionProgress)
      const status = 'needs_review'
      const { data: saved, error: saveError } = await supabase.from('melody_transcriptions').insert({
        project_id: activeProjectId, audio_input_id: audioInputId, user_id: user.id,
        engine: 'spotify-basic-pitch-ts', model_version: '1.0.1', status,
        note_events: result.notes, note_count: result.notes.length,
        audio_duration_seconds: result.durationSeconds, sample_rate: result.sampleRate,
      }).select('id').single()
      if (saveError || !saved) throw saveError || new Error('Transcription completed but could not be saved.')
      setTranscription({ ...result, id: saved.id, status })
      setArrangement(null)
      setNotice(result.notes.length ? 'Melody notes extracted and saved. Review them before using them to condition a beat.' : 'The model did not find clear note events. Try a cleaner, more isolated melody recording.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Melody transcription failed.')
    } finally { setTranscribing(false) }
  }

  async function saveReviewedMelody(notes: TranscriptionResult['notes']) {
    if (!supabase || !user || !transcription) throw new Error('Sign in and transcribe a melody before saving a review.')
    setSavingReview(true)
    try {
      const reviewedAt = new Date().toISOString()
      const { error } = await supabase.from('melody_transcriptions').update({
        note_events: notes,
        note_count: notes.length,
        reviewed_at: reviewedAt,
      }).eq('id', transcription.id).eq('user_id', user.id)
      if (error) throw error
      setTranscription(current => current ? { ...current, notes, reviewed_at: reviewedAt } : current)
      setArrangement(null)
      setNotice('Your corrected melody score has been saved privately.')
    } finally {
      setSavingReview(false)
    }
  }

  async function buildInstrumentalArrangement() {
    if (!supabase || !user || !transcription || !transcription.reviewed_at || !activeProjectId) {
      setNotice('Save a reviewed melody score before building its accompaniment.')
      return
    }
    setArrangementBusy(true)
    setArrangement(null)
    try {
      const pipeline = runBeatPipeline(transcription.notes, genre, mood, transcription.durationSeconds)
      const draft = pipeline.arrangement
      const { data, error } = await supabase.from('instrumental_arrangements').insert({
        project_id: activeProjectId,
        transcription_id: transcription.id,
        user_id: user.id,
        engine_version: draft.engineVersion,
        status: 'draft',
        tempo_bpm: draft.tempoBpm,
        key_signature: draft.keySignature,
        duration_seconds: draft.durationSeconds,
        chord_progression: draft.chords,
        tracks: draft.tracks,
      }).select('id').single()
      if (error || !data) throw error || new Error('Could not save the accompaniment arrangement.')
      setArrangement({ id: data.id, data: draft })
      setNotice('Both workers completed. Melody-preservation and instrumental-only checks passed; your reviewed lead melody remains in its own track.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not build the accompaniment.')
    } finally {
      setArrangementBusy(false)
    }
  }

  async function requestAiInstrumental() {
    if (!supabase || !user) { setAuthOpen(true); setAuthMode('signin'); setNotice('Sign in before requesting an AI instrumental.'); return }
    if (!activeProjectId || !transcription?.id || !transcription.reviewed_at) {
      setNotice('Save your reviewed melody notes before requesting an AI instrumental.')
      return
    }
    setGenerationRequestBusy(true)
    setGenerationRequestId('')
    setNotice('Checking the instrumental generation worker…')
    try {
      const { data, error } = await supabase.functions.invoke('voc-generate', {
        body: {
          projectId: activeProjectId,
          transcriptionId: transcription.id,
          genre,
          mood,
          tempoBpm: arrangement?.data.tempoBpm,
        },
      })
      if (error) throw error
      if (!data?.generation_id) throw new Error(data?.error || 'The generation worker did not accept the request.')
      setGenerationRequestId(data.generation_id)
      setUsageRefreshKey(value => value + 1)
      setNotice('Your instrumental generation job was accepted. Audio is not ready until the worker completes and passes quality checks.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The AI generation worker is not available yet.')
    } finally {
      setGenerationRequestBusy(false)
    }
  }

  async function prepareGeneration() {
    if (!supabase || !user) { setAuthOpen(true); setAuthMode('signin'); setNotice('Sign in to prepare your instrumental pipeline.'); return }
    if (!activeProjectId || !audioInputId) { setNotice('Save a project with an audio melody first.'); return }
    setPreparing(true); setPipelinePlan(null); setNotice('Validating your project and melody…')
    try {
      const { data, error } = await supabase.functions.invoke('voc-orchestrator', {
        body: { projectId: activeProjectId, audioInputId, genre, mood, direction, durationSeconds: 30 },
      })
      if (error) throw error
      if (!data?.accepted) throw new Error(data?.error || 'The orchestration request was not accepted.')
      setPipelinePlan(data as PipelinePlan)
      setNotice(data.message || 'Pipeline plan prepared.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not prepare the pipeline.')
    } finally { setPreparing(false) }
  }

  function enterStudio() {
    if (landingLeaving) return
    setLandingLeaving(true)
    window.setTimeout(() => setShowLanding(false), 420)
  }

  async function signOut() {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    setNotice(error ? error.message : 'You have signed out.')
  }

  return showLanding ? <div className={`landing-page${landingLeaving ? " landing-page-exit" : ""}`}>
    <header className="landing-nav">
      <a className="brand" href="#" onClick={e=>e.preventDefault()}><span className="brand-mark"><AudioLines size={21}/></span><span>VOC<span className="brand-accent">.</span>ENGINE</span></a>
      <nav><a href="#how-it-works">How it works</a><a href="#features">Features</a></nav>
      <button className="landing-nav-cta" onClick={enterStudio}>Open studio <ArrowUpRight size={15}/></button>
    </header>
    <main className="landing-main">
      <section className="landing-hero">
        <div className="landing-copy">
          <div className="landing-company">A COOLSTONE INNOVATES COMPANY</div><div className="landing-kicker"><i/> MELODY-INSPIRED INSTRUMENTAL STUDIO</div>
          <h1>The tune in your head.<br/><em>The sound of your own.</em></h1>
          <p>Bring a melody. Choose your mood. Shape the instrumental around the sound you imagined.</p>
          <div className="landing-mantra">VOC-Engine — your sound, our goal.</div><div className="landing-actions"><button className="landing-primary" onClick={enterStudio}>Start creating <ArrowUpRight size={17}/></button><a href="#how-it-works">See how it works <ChevronDown size={15}/></a></div>
          <div className="landing-proof"><span><i/> Melody-first workflow</span><span><i/> Your creative direction</span><span><i/> Private project library</span></div>
        </div>
        <div className="landing-visual" aria-label="Abstract neon audio waveform artwork">
          <div className="visual-glow glow-red"/><div className="visual-glow glow-blue"/>
          <div className="visual-orbit orbit-a"/><div className="visual-orbit orbit-b"/>
          <div className="visual-card"><div className="visual-card-top"><span><AudioLines size={16}/> VOC.ENGINE</span><small>MELODY INPUT</small></div><div className="waveform">{Array.from({length: 44},(_,i)=><i key={i} style={{height:(15+((i*17+Math.sin(i)*22)%66))+'%'}}/>)}</div><div className="visual-card-bottom"><span>YOUR IDEA</span><b>→</b><span>YOUR SOUND</span></div></div>
          <div className="float-tag tag-one"><span/> SOUND IN MOTION</div><div className="float-tag tag-two"><AudioLines size={14}/> CREATE YOUR WAY</div>
        </div>
      </section>
      <section className="landing-statement" id="how-it-works"><div className="landing-section-label">FROM A HUM TO A WHOLE VIBE</div><h2>Start with a melody.<br/><em>Build everything around it.</em></h2><p>VOC-Engine is designed to make your melody the starting point of the creative process — not an afterthought.</p>
        <div className="landing-steps"><article><b>01</b><div className="landing-step-icon"><Upload size={20}/></div><h3>Bring your melody</h3><p>Upload an audio idea or record a melody directly in the studio.</p></article><article><b>02</b><div className="landing-step-icon"><SlidersHorizontal size={20}/></div><h3>Shape your sound</h3><p>Choose a genre, mood and creative direction for your instrumental.</p></article><article><b>03</b><div className="landing-step-icon"><Disc3 size={20}/></div><h3>Build your library</h3><p>Save your ideas and keep your music projects organised in one place.</p></article></div>
      </section>
      <section className="landing-feature-band" id="features"><div><span>MADE FOR YOUR PROCESS</span><h2>Your idea leads.<br/>Your style follows.</h2></div><p>From trap and Afrobeats to R&B, drill and beyond, VOC-Engine gives you a focused space to develop your sound. The generation engine is still being integrated, so no generated audio is promised until it is genuinely ready.</p><button onClick={enterStudio}>Enter the studio <ArrowUpRight size={16}/></button></section>
      <footer className="landing-footer"><span>VOC-ENGINE <i>●</i> YOUR SOUND, OUR GOAL.</span><span>AN INNOVATION BY COOLSTONE INNOVATES</span></footer>
    </main>
  </div> : <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#"><span className="brand-mark"><AudioLines size={21}/></span><span>VOC<span className="brand-accent">.</span>ENGINE</span></a>
      <div className="side-label">WORKSPACE</div>
      <a className="nav-item active"><WandSparkles size={17}/> Create <span className="nav-dot"/></a>
      <a className={`nav-item ${libraryOpen ? 'active' : ''}`} onClick={() => setLibraryOpen(!libraryOpen)}><Library size={17}/> My Library <span className="library-count">{projects.length || ''}</span></a>
      <a className="nav-item" onClick={() => setNotice('Explore will arrive in a future release.')}><Radio size={17}/> Explore <span className="soon">SOON</span></a>
      <div className="side-bottom">
        <div className="upgrade-card"><div className="upgrade-icon"><Sparkles size={16}/></div><b>Make something<br/>that sounds like you.</b><p>Your melody is the starting point.</p><div className="mini-wave">{Array.from({length:24},(_,i)=><i key={i} style={{height:`${8+(i*13)%25}px`}}/>)}</div></div>
        <a className="nav-item muted" onClick={() => setNotice('Help and documentation are being prepared.')}><CircleHelp size={17}/> Help centre</a>
        <a className="nav-item muted" onClick={() => setNotice('Settings will be available in a future release.')}><Settings2 size={17}/> Settings</a>
        <div className="profile"><div className="avatar">{user ? (user.email?.[0]?.toUpperCase() || 'A') : 'V'}</div><div><b>{user?.user_metadata?.display_name || user?.email || 'Guest session'}</b><small>{user ? 'Signed in' : 'Sign in to save projects'}</small></div>{user ? <button className="profile-action" onClick={signOut} aria-label="Sign out"><LogOut size={15}/></button> : <button className="profile-action" onClick={()=>{setAuthMode('signup');setAuthOpen(true)}} aria-label="Sign in"><LogIn size={15}/></button>}</div>
      </div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <b>{libraryOpen ? 'My Library' : 'Create'}</b></div><div className="top-actions"><span className="status"><i/> STUDIO PREVIEW</span>{user ? <button className="account-pill" onClick={signOut}>{user.email} · Sign out</button> : <button className="account-pill" onClick={()=>{setAuthMode('signin');setAuthOpen(true)}}>Sign in <LogIn size={14}/></button>}<button className="icon-btn" aria-label="Help"><CircleHelp size={18}/></button></div></header>
      <section className="content">
        <PlanUsagePanel userId={user?.id ?? null} refreshKey={usageRefreshKey} onUpgradeInfo={() => setNotice('Pro access is not available yet. No payments are being collected. The current planned Pro allowance is 50 generation jobs per day.') } onSignIn={() => { setAuthMode('signin'); setAuthOpen(true) }} />
        {libraryOpen && <section className="library-panel"><div className="library-heading"><div><div className="eyebrow">YOUR WORKSPACE</div><h2>My Library</h2><p>Your saved melody projects</p></div><button className="close-library" onClick={()=>setLibraryOpen(false)}><X size={17}/></button></div>{!user ? <p className="empty-library">Sign in to view your saved projects.</p> : projects.length === 0 ? <p className="empty-library">No projects yet. Save your first melody from the studio.</p> : <div className="project-list">{projects.map(project=><div className="project-row" key={project.id}><div className="project-icon"><Disc3 size={18}/></div><div><b>{project.title}</b><small>{project.genre || 'No genre'} · {project.mood || 'No mood'} · {new Date(project.created_at).toLocaleDateString()}</small></div></div>)}</div>}</section>}
        <div className="intro"><div><div className="eyebrow"><span/> THE MELODY-INSPIRED STUDIO</div><h1>Your melody.<br/><em>Your sound.</em> Your beat.</h1><p>Start with a tune in your head. Build the instrumental around it.</p></div><div className="intro-art"><div className="orb orb-a"/><div className="orb orb-b"/><div className="art-core"><AudioLines size={42}/></div><div className="art-ring ring-one"/><div className="art-ring ring-two"/></div></div>
        <div className="studio-grid">
          <section className="panel">
            <div className="panel-heading"><div className="step">01</div><div><h2>Bring your melody</h2><p>Upload a sample or record an idea</p></div><span className="required">REQUIRED</span></div>
            <div className="upload-zone" onClick={() => fileRef.current?.click()} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();chooseFile(e.dataTransfer.files[0])}}>
              <input ref={fileRef} type="file" accept="audio/*" hidden onChange={e=>chooseFile(e.target.files?.[0])}/>
              {file ? <><div className="upload-icon success"><FileAudio2 size={23}/></div><b>{file.name}</b><small>{(file.size/1024/1024).toFixed(2)} MB · Ready as reference</small><button className="remove-file" onClick={e=>{e.stopPropagation();setFile(null);setActiveProjectId('');setAudioInputId('');setTranscription(null);setArrangement(null);setPipelinePlan(null)}}><X size={14}/> Remove</button></> : <><div className="upload-icon"><Upload size={22}/></div><b>Drop your audio sample here</b><small>or <span>browse files</span> from your device</small><div className="file-rules"><span>MP3</span><span>WAV</span><span>M4A</span><span>Up to 20 MB</span></div></>}
            </div>
            <div className="or-line"><span/> OR <span/></div>
            <button className={`record-btn ${recording?'recording':''}`} onClick={recording ? stopRecording : startRecording} disabled={recordingBusy}><span className="record-dot"/>{recordingBusy ? 'Requesting microphone…' : recording ? 'Stop recording' : 'Record a melody'} <Mic size={16}/></button>
            {file && audioPreviewUrl && <div className="audio-preview"><div className="audio-preview-label"><FileAudio2 size={14}/> MELODY PREVIEW</div><audio controls preload="metadata" src={audioPreviewUrl}/></div>}
            {file && <AudioTrimmer file={file} onTrim={trimmed => { setFile(trimmed); setActiveProjectId(''); setAudioInputId(''); setTranscription(null); setArrangement(null); setPipelinePlan(null); setNotice('Trimmed audio replaced the current sample. Save the project again to use it.') }} />}
            <div className="hint"><Clock3 size={14}/> Record a short idea, preview it, then save it to your library.</div>
          </section>
          <section className="panel">
            <div className="panel-heading"><div className="step">02</div><div><h2>Shape your sound</h2><p>Choose the direction of your instrumental</p></div></div>
            <div className="field"><label>PROJECT NAME</label><input className="project-title-input" value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} placeholder="Name your beat"/></div>
            <div className="field"><label>GENRE / STYLE</label><div className="genre-grid">{genres.map(g=><button key={g} className={genre===g?'selected':''} onClick={()=>setGenre(g)}>{g}</button>)}</div></div>
            <div className="field"><label>MOOD / ENERGY</label><div className="mood-grid">{moods.map(m=><button key={m} className={mood===m?'selected':''} onClick={()=>setMood(m)}>{m}</button>)}</div></div>
            <div className="field"><label>YOUR DIRECTION <span className="optional">OPTIONAL</span></label><textarea value={direction} onChange={e=>setDirection(e.target.value)} placeholder="e.g. warm piano chords, deep 808s, crisp drums, spacious atmosphere..." rows={3}/></div>
            <div className="selection-summary"><span><Disc3 size={15}/> {genre}</span><span><Sparkles size={14}/> {mood}</span></div>
          </section>
        </div>
        <section className="bottom-panel"><div className="bottom-copy"><div className="step">03</div><div><h2>Save your project</h2><p>{user ? 'Store your settings and melody in your private library.' : 'Sign in to securely save your melody and project settings.'}</p></div></div><div className="bottom-actions"><button className="generate-btn" onClick={saveProject} disabled={saving}>{saving ? 'Saving…' : 'Save project'} <ArrowUpRight size={17}/></button><button className="generate-btn" onClick={runTranscription} disabled={transcribing || !activeProjectId || !audioInputId}>{transcribing ? 'Transcribing… ' + Math.round(transcriptionProgress * 100) + '%' : 'Transcribe melody'} <AudioLines size={17}/></button><button className="generate-btn" onClick={prepareGeneration} disabled={preparing || !activeProjectId || !audioInputId}>{preparing ? 'Preparing…' : 'Prepare pipeline'} <WandSparkles size={17}/></button></div></section>
        {transcription && <><MelodyNoteReview notes={transcription.notes} onSave={saveReviewedMelody} saving={savingReview} reviewed={!!transcription.reviewed_at} />{transcription.reviewed_at && <div className="bottom-panel arrangement-launch"><div className="bottom-copy"><div className="step">05</div><div><h2>Build the accompaniment</h2><p>Keep your reviewed melody and add chords, bass and drums.</p></div></div><div className="bottom-actions"><button className="generate-btn" onClick={buildInstrumentalArrangement} disabled={arrangementBusy || transcription.notes.length<3}>{arrangementBusy?'Arranging…':'Build accompaniment'} <AudioLines size={17}/></button><button className="generate-btn" onClick={requestAiInstrumental} disabled={generationRequestBusy}>{generationRequestBusy?'Checking worker…':'Generate AI instrumental'} <WandSparkles size={17}/></button></div></div>}</>}
        {arrangement && <ArrangementStudio arrangement={arrangement.data} savedId={arrangement.id} />}
        {generationRequestId && <section className="panel pipeline-panel"><div className="panel-heading"><div className="step">06</div><div><h2>AI instrumental request</h2><p>Worker accepted the job · audio is still processing</p></div><span className="required">QUEUED</span></div><p className="pipeline-note">Generation ID: <code>{generationRequestId}</code></p></section>}
        {pipelinePlan && <section className="panel pipeline-panel"><div className="panel-heading"><div className="step">04</div><div><h2>Orchestration plan</h2><p>{pipelinePlan.generationAvailable ? 'Generation provider available' : 'Planning mode · generation provider not yet validated'}</p></div><span className="required">{pipelinePlan.mode.replace('_', ' ').toUpperCase()}</span></div><div className="pipeline-stages">{pipelinePlan.pipeline.map(stage=><div className="pipeline-stage" key={stage.id}><span className={`pipeline-status ${stage.status}`}>{stage.status}</span><div><b>{stage.id.replace('-', ' ').toUpperCase()}</b><small>{stage.description}</small></div></div>)}</div><p className="pipeline-note">{pipelinePlan.message}</p><p className="pipeline-note">Saved plan ID: <code>{pipelinePlan.requestId}</code> · {new Date(pipelinePlan.createdAt).toLocaleString()}</p></section>}
        {notice && <div className="notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss"><X size={15}/></button></div>}
        <footer><span>VOC-ENGINE <i>●</i> YOUR SOUND, OUR GOAL.</span><span>A COOLSTONE INNOVATES PROJECT</span></footer>
      </section>
    </main>
    {authOpen && <div className="modal-backdrop" onClick={()=>setAuthOpen(false)}><form className="auth-modal" onSubmit={handleAuth} onClick={e=>e.stopPropagation()}><button type="button" className="modal-close" onClick={()=>setAuthOpen(false)}><X size={17}/></button><div className="brand-mark modal-mark"><AudioLines size={22}/></div><div className="eyebrow">YOUR PRIVATE STUDIO</div><h2>{authMode==='signup'?'Create your account':'Welcome back'}</h2><p>{authMode==='signup'?'Save your melodies and projects in your own workspace.':'Sign in to continue to your projects.'}</p>{authMode==='signup' && <label>DISPLAY NAME<input value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={60} placeholder="Artist name" required/></label>}<label>EMAIL ADDRESS<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" required/></label><label>PASSWORD<input type="password" autoComplete={authMode==='signup'?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} minLength={8} placeholder="At least 8 characters" required/></label><button className="generate-btn auth-submit" disabled={authBusy}>{authBusy?'Please wait…':authMode==='signup'?'Create account':'Sign in'} <ArrowUpRight size={16}/></button><div className="auth-switch">{authMode==='signup'?'Already have an account?':'New to VOC-Engine?'} <button type="button" onClick={()=>setAuthMode(authMode==='signup'?'signin':'signup')}>{authMode==='signup'?'Sign in':'Create account'}</button></div><small className="auth-footnote">Email and password sign-in. Email confirmation is disabled in project settings.</small></form></div>}
  </div>
}
