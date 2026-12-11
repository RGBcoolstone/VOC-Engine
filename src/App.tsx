import { FormEvent, useEffect, useRef, useState } from 'react'
import { AudioLines, ArrowUpRight, FolderOpen, Crown, Mail, FileText, Image, ChevronDown, CircleHelp, Home, Menu, Clock3, Disc3, FileAudio2, Library, LogIn, LogOut, Mic, SlidersHorizontal, Sparkles, Trash2, Upload, WandSparkles, X, UserRound, Settings, Bot, Volume2, ShieldCheck, Send, Eye, EyeOff } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import type { TranscriptionResult } from './lib/transcription'
import ArrangementStudio from './components/ArrangementStudio'
import BeatLab from './components/BeatLab'
import AudioTrimmer from './components/AudioTrimmer'
import PlanUsagePanel from './components/PlanUsagePanel'
import InstallBanner from './components/InstallBanner'
import type { Arrangement } from './lib/arrangement'

const genres = ['Trap', 'Hip-Hop', 'Afrobeats', 'R&B', 'Drill', 'Amapiano', 'Pop', 'Rock', 'Gospel', 'Highlife', 'Jazz', 'Soul', 'House', 'UK Garage', 'Dancehall', 'Lo-fi']
const moods = ['Dreamy', 'Dark', 'Energetic', 'Melancholic', 'Confident', 'Chill']
type SavedProject = { id: string; title: string; genre: string | null; mood: string | null; prompt?: string | null; created_at: string }
type SavedTranscription = TranscriptionResult & { id: string; status: string; reviewed_at?: string | null }
type MusicCollection = 'rap'|'trap'|'drill'|'guitar'
type BillingRecord = { id:string; plan:string; status:string; amount_kobo:number; provider_reference:string; created_at:string; updated_at:string; account_label:string }
const musicCollections: Record<MusicCollection,{label:string;description:string;playlist:string}> = {
 rap:{label:'RapCaviar',description:'Current rap and hip-hop picks, updated by Spotify.',playlist:'37i9dQZF1DX0XUsuxWHRQd'},
 trap:{label:'Trap & Hip-Hop',description:'A rotating mix of trap, rap, hip-hop and global urban sounds.',playlist:'1bH78PRex0RvJP8eDiUe44'},
 drill:{label:'Drill 2026',description:'UK, NY and international drill selections.',playlist:'4dnvlyW7GxVO8FFEoWILwf'},
 guitar:{label:'Acoustic Guitar',description:'Real fingerstyle and acoustic guitar performances.',playlist:'0NJ6YL317foECWaHFcMqLq'},
}

async function convertAudioBlobToWav(blob: Blob): Promise<File> {
  const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioContextClass) throw new Error('Audio conversion is not supported in this browser.')
  const context = new AudioContextClass()
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer())
    const channels = Math.min(2, decoded.numberOfChannels)
    const frames = decoded.length
    const bytesPerSample = 2
    const dataSize = frames * channels * bytesPerSample
    const buffer = new ArrayBuffer(44 + dataSize)
    const view = new DataView(buffer)
    const writeText = (offset: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)) }
    writeText(0, 'RIFF'); view.setUint32(4, 36 + dataSize, true); writeText(8, 'WAVE')
    writeText(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true)
    view.setUint16(22, channels, true); view.setUint32(24, decoded.sampleRate, true)
    view.setUint32(28, decoded.sampleRate * channels * bytesPerSample, true)
    view.setUint16(32, channels * bytesPerSample, true); view.setUint16(34, 16, true)
    writeText(36, 'data'); view.setUint32(40, dataSize, true)
    const channelData = Array.from({ length: channels }, (_, channel) => decoded.getChannelData(channel))
    let offset = 44
    for (let frame = 0; frame < frames; frame++) {
      for (let channel = 0; channel < channels; channel++) {
        const sample = Math.max(-1, Math.min(1, channelData[channel][frame]))
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
        offset += 2
      }
    }
    return new File([buffer], `voc-melody-${Date.now()}.wav`, { type: 'audio/wav' })
  } finally {
    await context.close()
  }
}

export default function App() {
  const [showLanding, setShowLanding] = useState(true)
  const [landingFeatureSlide, setLandingFeatureSlide] = useState(0)
  const [showPremiumAd, setShowPremiumAd] = useState(false)
  const [landingLeaving, setLandingLeaving] = useState(false)
  const [genre, setGenre] = useState('Trap')
  const [mood, setMood] = useState('Dark')
  const [beatLength, setBeatLength] = useState(60)
  const [projectLoading, setProjectLoading] = useState(false)
  const [deletingProjectId, setDeletingProjectId] = useState('')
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
  const [memberStats, setMemberStats] = useState<{ total_users: number; premium_users: number } | null>(null)
  const [adminBilling, setAdminBilling] = useState<{ summary: { total_attempts:number; pending:number; active:number; past_due:number; cancelled:number; expired:number; pending_value_kobo:number; active_value_kobo:number; distinct_accounts:number }; records: BillingRecord[]; generated_at:string; reconciliation?:{checked:number;activated:number;cancelled:number;unchanged:number;errors:number} } | null>(null)
  const [adminBillingBusy, setAdminBillingBusy] = useState(false)
  const [adminBillingError, setAdminBillingError] = useState('')
  const [adminBillingFilter, setAdminBillingFilter] = useState('all')
  const [adminBillingSearch, setAdminBillingSearch] = useState('')
  const [activePage, setActivePage] = useState<'studio'|'beatlab'|'library'|'profile'|'settings'|'chat'|'music'|'lyrics'|'artwork'|'contact'|'terms'|'privacy'|'admin'>('studio')
  const [mobileMenu, setMobileMenu] = useState<'create'|'more'|null>(null)
  const [musicCollection, setMusicCollection] = useState<MusicCollection>('rap')
  const [accountPlan, setAccountPlan] = useState<'free'|'echo'|'sonar'>('free')
  const [profileName, setProfileName] = useState('')
  const [profileBio, setProfileBio] = useState('')
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [theme, setTheme] = useState<'midnight'|'aurora'|'mono'|'ocean'|'whales'|'deep'|'piano'|'guitar'>('midnight')
  const [ambience, setAmbience] = useState<'off'|'piano'|'guitar'>('off')
  const [ambiencePlaying, setAmbiencePlaying] = useState(false)
  const ambienceContextRef = useRef<HTMLAudioElement | null>(null)
  const ambienceNodesRef = useRef<AudioNode[]>([])
  const guitarContextRef = useRef<AudioContext | null>(null)
  const guitarLoopRef = useRef<number | null>(null)
  const [savedAssets,setSavedAssets]=useState<{id:string;kind:string;prompt:string;content:string|null;storage_path:string|null;created_at:string}[]>([])
  const [profileBusy, setProfileBusy] = useState(false)
  const isFounder = user?.app_metadata?.role === 'founder'
  const [creativePrompt, setCreativePrompt] = useState('')
  const [creativeResult, setCreativeResult] = useState('')
  const [creativeBusy, setCreativeBusy] = useState(false)
  const [coverArtist, setCoverArtist] = useState('')
  const [coverTitle, setCoverTitle] = useState('')
  const [coverStyle, setCoverStyle] = useState('Dark cinematic')
  const [coverAdvisory, setCoverAdvisory] = useState(true)
  const [coverResult, setCoverResult] = useState('')
  const [coverCost, setCoverCost] = useState<number | null>(null)
  const [coverCredits, setCoverCredits] = useState<number | null>(null)
  const [coverFreeUsed, setCoverFreeUsed] = useState<number | null>(null)
  const [contactName, setContactName] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [contactSubject, setContactSubject] = useState('')
  const [contactMessage, setContactMessage] = useState('')
  const [contactBusy, setContactBusy] = useState(false)
  const [chatInput, setChatInput] = useState('')
  const [chatMessages, setChatMessages] = useState<{id:string;role:'user'|'assistant';content:string}[]>([])
  const [chatBusy, setChatBusy] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [tutorialOpen, setTutorialOpen] = useState(false)
  const [tutorialStep, setTutorialStep] = useState(0)
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signup')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const passwordRules = [
    { label: 'At least 8 characters', passed: password.length >= 8 },
    { label: 'One uppercase letter', passed: /[A-Z]/.test(password) },
    { label: 'One lowercase letter', passed: /[a-z]/.test(password) },
    { label: 'One number', passed: /[0-9]/.test(password) },
    { label: 'One symbol', passed: /[^A-Za-z0-9]/.test(password) },
  ]
  const passwordScore = passwordRules.filter(rule => rule.passed).length
  const passwordIsStrong = passwordScore === passwordRules.length
  const [authBusy, setAuthBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [activeProjectId, setActiveProjectId] = useState('')
  const [audioInputId, setAudioInputId] = useState('')
  const [transcribing, setTranscribing] = useState(false)
  const [transcription, setTranscription] = useState<SavedTranscription | null>(null)
  const [savingReview, setSavingReview] = useState(false)
  const [arrangement, setArrangement] = useState<{ id: string; data: Arrangement } | null>(null)
  const [arrangementBusy, setArrangementBusy] = useState(false)
  const [aceBusy, setAceBusy] = useState(false)
  const [aceStage, setAceStage] = useState('')
  const [aceTrack, setAceTrack] = useState<{ audioUrl: string; title: string; durationSeconds: number } | null>(null)
  const [usageRefreshKey, setUsageRefreshKey] = useState(0)
  const [projects, setProjects] = useState<SavedProject[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const contentRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let lastRipple = 0
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      const now = performance.now()
      if (now - lastRipple < 42) return
      lastRipple = now
      const ripple = document.createElement('span')
      ripple.className = 'voc-click-ripple'
      ripple.style.left = event.clientX + 'px'
      ripple.style.top = event.clientY + 'px'
      document.body.appendChild(ripple)
      ripple.addEventListener('animationend', () => ripple.remove(), { once: true })
    }
    document.addEventListener('pointerdown', onPointerDown, { passive: true })
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!sessionStorage.getItem('voc-premium-promo-seen')) {
      const timer = window.setTimeout(() => { setShowPremiumAd(true); sessionStorage.setItem('voc-premium-promo-seen', '1') }, 28000)
      return () => window.clearTimeout(timer)
    }
  }, [])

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

  useEffect(() => () => {
    if (guitarLoopRef.current !== null) window.clearInterval(guitarLoopRef.current)
    guitarLoopRef.current = null
    guitarContextRef.current?.close().catch(() => undefined)
    guitarContextRef.current = null
    ambienceContextRef.current?.pause()
    ambienceContextRef.current?.removeAttribute('src')
    ambienceContextRef.current?.load()
    ambienceContextRef.current = null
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
        void (async () => {
          try {
            const recordedFile = await convertAudioBlobToWav(blob)
            if (recordedFile.size > 20 * 1024 * 1024) {
              setNotice('Recording exceeds the 20 MB limit. Please make a shorter recording.')
            } else {
              setFile(recordedFile)
              setActiveProjectId(''); setAudioInputId(''); setTranscription(null); setArrangement(null)
              setNotice('Melody recorded and converted to WAV. Preview it, then save your project.')
            }
          } catch (error) {
            setNotice(error instanceof Error ? error.message : 'Could not convert your recording to WAV.')
          } finally {
            mediaStreamRef.current?.getTracks().forEach(track => track.stop())
            mediaStreamRef.current = null
            setRecording(false)
          }
        })()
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
    const client = supabase
    if (!client) return
    let active = true
    const loadMemberStats = async () => {
      const { data, error } = await client.rpc('get_public_member_stats')
      if (!error && active && data?.[0]) {
        setMemberStats({ total_users: Number(data[0].total_users), premium_users: Number(data[0].premium_users) })
      }
    }
    void loadMemberStats()
    const refresh = window.setInterval(() => { void loadMemberStats() }, 60000)
    return () => { active = false; window.clearInterval(refresh) }
  }, [])

  useEffect(() => {
    const client = supabase
    if (!client) return
    client.auth.getSession().then(async ({ data }) => { if(data.session){const {data:refreshed}=await client.auth.refreshSession();setUser(refreshed.session?.user ?? data.session.user)}else setUser(null) })
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase || !user) { setProjects([]); setAccountPlan('free'); return }
    void supabase.from('profiles').select('display_name,bio,plan,sound_enabled,theme').eq('id', user.id).maybeSingle().then(({data}) => {
      if (!data) return
      setProfileName(data.display_name || user.user_metadata?.display_name || user.email?.split('@')[0] || 'Artist')
      setProfileBio(data.bio || '')
      setAccountPlan(user.app_metadata?.role === 'founder' ? 'sonar' : data.plan === 'echo' || data.plan === 'sonar' ? data.plan : 'free')
      setSoundEnabled(data.sound_enabled !== false)
      setTheme(data.theme === 'aurora' || data.theme === 'mono' || data.theme === 'ocean' || data.theme === 'whales' || data.theme === 'deep' || data.theme === 'piano' || data.theme === 'guitar' ? data.theme : 'midnight')
    })
    void supabase.from('profiles').upsert({
      id: user.id,
      display_name: user.user_metadata?.display_name || user.email?.split('@')[0] || 'Artist',
    }, { onConflict: 'id' })
    void supabase.from('creative_assets').select('id,kind,prompt,content,storage_path,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(50).then(({data})=>setSavedAssets((data||[]) as typeof savedAssets))
    void supabase.from('projects').select('id,title,genre,mood,prompt,created_at').order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) setNotice('Could not load your library: ' + error.message)
        else setProjects((data ?? []) as SavedProject[])
      })
  }, [user])

  function chooseFile(next?: File) {
    if (!next) return
    if (!next.type.startsWith('audio/')) return setNotice('Please choose an audio file.')
    if (next.size > 20 * 1024 * 1024) return setNotice('The sample must be smaller than 20 MB.')
    setFile(next); setActiveProjectId(''); setAudioInputId(''); setTranscription(null); setArrangement(null); setNotice('Save this melody as a project before transcribing it.')
  }

  async function signInWithGoogle() {
    if (!supabase) return setNotice('Supabase is not configured in this deployment.')
    setAuthBusy(true)
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } })
    if (error) { setNotice(error.message); setAuthBusy(false) }
  }

  async function handleAuth(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return setNotice('Supabase is not configured in this deployment.')
    if (authMode === 'signup' && !passwordIsStrong) { setNotice('Choose a stronger password by completing all five password checks.'); return }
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
      let project: SavedProject
      if (activeProjectId) {
        const { data, error } = await supabase.from('projects').update({
          title: title.trim() || 'Untitled beat', genre, mood, prompt: direction.trim() || null,
        }).eq('id', activeProjectId).eq('user_id', user.id)
          .select('id,title,genre,mood,prompt,created_at').single()
        if (error || !data) throw error || new Error('Could not update this project.')
        project = data as SavedProject
        setProjects(current => current.map(item => item.id === project.id ? project : item))
      } else {
        const { data, error } = await supabase.from('projects').insert({
          user_id: user.id, title: title.trim() || 'Untitled beat', genre, mood, prompt: direction.trim() || null,
        }).select('id,title,genre,mood,prompt,created_at').single()
        if (error || !data) throw error || new Error('Could not save this project.')
        project = data as SavedProject
      }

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
      setTranscription(null)
      setArrangement(null)
      if (!file) setAudioInputId('')
      setProjects(current => [project, ...current.filter(item => item.id !== project.id)])
      setNotice(file ? 'Project and melody saved to your library.' : 'Project settings saved.')
      setActivePage('library')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save this project.')
    } finally { setSaving(false) }
  }

  async function runTranscription() {
    if (!supabase || !user) { setAuthOpen(true); setAuthMode('signin'); setNotice('Sign in to transcribe and save your melody notes.'); return }
    if (aceBusy) { setNotice('Wait for the current ACE generation to finish.'); return }
    if (!activeProjectId || !audioInputId) { setNotice('Save a project with an uploaded melody first.'); return }
    setTranscribing(true); setTranscription(null)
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
      const result = await transcribeMelody(audioFile, () => undefined)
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
      setNotice(result.notes.length ? 'Melody analysed. Confirm to build your instrumental.' : 'No clear melody was detected. Try a cleaner or more isolated melody sample.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Melody transcription failed.')
    } finally { setTranscribing(false) }
  }



  async function buildInstrumentalArrangement() {
    if (transcribing) { setNotice('Wait for melody analysis to finish first.'); return }
    if (!supabase || !user || !transcription || !transcription.reviewed_at || !activeProjectId || !audioInputId) {
      setNotice('Save and confirm a melody before generating your ACE instrumental.')
      return
    }
    setAceBusy(true)
    setAceTrack(null)
    setAceStage('Uploading your melody with ACE')
    setNotice('Connecting to ACE Music. Your original melody remains saved in your project.')
    try {
      const { data: started, error: startError } = await supabase.functions.invoke('voc-ace-generate', {
        body: {
          action: 'start',
          projectId: activeProjectId,
          transcriptionId: transcription.id,
          genre,
          mood,
          direction,
          durationSec: beatLength,
        },
      })
      if (startError) throw startError
      if (!started?.generationId) throw new Error(started?.error || 'ACE did not create a generation job.')
      const generationId = started.generationId as string
      const deadline = Date.now() + 3 * 60 * 1000
      let completed = false
      while (Date.now() < deadline) {
        await new Promise(resolve => window.setTimeout(resolve, 4000))
        const { data: status, error: statusError } = await supabase.functions.invoke('voc-ace-generate', {
          body: { action: 'status', generationId },
        })
        if (statusError) throw statusError
        if (status?.status === 'failed') throw new Error(status.error || 'ACE generation failed.')
        if (status?.stage === 'generating') setAceStage('ACE is creating your instrumental…')
        else setAceStage('ACE is analysing your melody…')
        if (status?.status === 'completed' && status?.track?.audioUrl) {
          setAceTrack({
            audioUrl: status.track.audioUrl,
            title: title.trim() || `${genre} ${mood} instrumental`,
            durationSeconds: Number(status.track.durationSeconds) || beatLength,
          })
          completed = true
          break
        }
      }
      if (!completed) throw new Error('ACE is still processing this request. Open your project library later to check its generation status.')
      setUsageRefreshKey(value => value + 1)
      setAceStage('Complete')
      setNotice('Your ACE instrumental is ready. Play it below or download the MP3.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not generate your ACE instrumental.')
      setAceStage('')
    } finally {
      setAceBusy(false)
    }
  }


  async function startPaystackCheckout(plan: 'echo' | 'sonar') {
    if (!supabase || !user) {
      setAuthMode('signin')
      setAuthOpen(true)
      setNotice('Sign in before choosing a subscription.')
      return
    }
    setNotice('Preparing secure Paystack checkout…')
    try {
      const { data, error } = await supabase.functions.invoke('paystack-initialize', { body: { plan } })
      if (error) throw error
      if (!data?.authorization_url) throw new Error(data?.error || 'Could not start Paystack checkout.')
      window.location.assign(data.authorization_url)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not start checkout.')
    }
  }

  useEffect(() => {
    if (!supabase || !user || typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const reference = params.get('reference') || params.get('trxref')
    if (!reference || params.get('billing') !== 'paystack') return
    let active = true
    void (async () => {
      setNotice('Verifying your Paystack payment…')
      const { data, error } = await supabase.functions.invoke('paystack-verify', { body: { reference } })
      if (!active) return
      if (error || !data?.success) {
        // Keep the reference in the URL so the customer can retry verification
        // by refreshing after Paystack finishes processing the payment.
        setNotice(data?.error || 'Payment verification is pending. Refresh this page in a moment to retry. Your plan will only activate after Paystack confirms payment.')
        return
      }
      setNotice('Payment confirmed. Welcome to VOC-Engine ' + String(data.plan).toUpperCase() + '!')
      setAccountPlan(data.plan === 'echo' || data.plan === 'sonar' ? data.plan : 'free')
      setUsageRefreshKey(value => value + 1)
      params.delete('billing')
      params.delete('reference')
      params.delete('trxref')
      const query = params.toString()
      window.history.replaceState({}, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash)
    })()
    return () => { active = false }
  }, [user])

  async function loadAdminBilling() {
    if (!supabase || !user || !isFounder) {
      setAdminBillingError('Founder access is required to view billing records.')
      return
    }
    setAdminBillingBusy(true)
    setAdminBillingError('')
    try {
      const { data, error } = await supabase.functions.invoke('admin-billing', { body: {} })
      if (error) throw error
      if (!data?.summary || !Array.isArray(data.records)) throw new Error(data?.error || 'Billing data could not be loaded.')
      setAdminBilling(data)
    } catch (error) {
      setAdminBillingError(error instanceof Error ? error.message : 'Could not load billing records.')
    } finally {
      setAdminBillingBusy(false)
    }
  }

  function enterStudio() {
    if (landingLeaving) return
    setLandingLeaving(true)
    window.setTimeout(() => {
      setShowLanding(false)
      setLandingLeaving(false)
      if (!window.localStorage.getItem('voc-studio-guide-complete')) { setTutorialStep(0); setTutorialOpen(true) }
    }, 420)
  }

  function returnToLanding() {
    setShowLanding(true)
    setLandingLeaving(false)
    setShowPremiumAd(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function sendVocMessage(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !user || (accountPlan === 'free' && !isFounder) || !chatInput.trim() || chatBusy) return
    const content = chatInput.trim()
    setChatInput('')
    setChatBusy(true)
    setNotice('')
    try {
      const { data: saved, error: saveError } = await supabase.from('chat_messages')
        .insert({ user_id: user.id, role: 'user', content })
        .select('id,role,content').single()
      if (saveError) throw saveError
      setChatMessages(current => [...current, saved as {id:string;role:'user'|'assistant';content:string}])
      const { data, error } = await supabase.functions.invoke('voc-chat', { body: { message: content } })
      if (error) throw error
      if (!data?.reply) throw new Error(data?.error || 'VOC could not respond right now.')
      const reply = data.message || { id: crypto.randomUUID(), role: 'assistant', content: String(data.reply) }
      setChatMessages(current => [...current, reply as {id:string;role:'user'|'assistant';content:string}])
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'VOC could not respond.')
    } finally { setChatBusy(false) }
  }

  useEffect(() => {
    if (!supabase || !user || activePage !== 'chat' || accountPlan === 'free') return
    void supabase.from('chat_messages').select('id,role,content').eq('user_id', user.id)
      .order('created_at', { ascending: true }).limit(80)
      .then(({ data }) => setChatMessages((data || []) as {id:string;role:'user'|'assistant';content:string}[]))
  }, [user, activePage, accountPlan])

  useEffect(() => {
    try {
      const saved = localStorage.getItem('voc-ambience')
      if (saved === 'piano' || saved === 'guitar' || saved === 'off') setAmbience(saved)
      else if (saved === 'waves' || saved === 'whales' || saved === 'deep') setAmbience('piano')
      const savedTheme = localStorage.getItem('voc-visual-theme')
      if (!user && (savedTheme === 'midnight' || savedTheme === 'aurora' || savedTheme === 'mono' || savedTheme === 'ocean' || savedTheme === 'whales' || savedTheme === 'deep' || savedTheme === 'piano' || savedTheme === 'guitar')) setTheme(savedTheme)
    } catch { /* Storage may be unavailable in private browsing. */ }
  }, [user])

  useEffect(() => {
    try { localStorage.setItem('voc-ambience', ambience); localStorage.setItem('voc-visual-theme', theme) } catch { /* Ignore unavailable storage. */ }
  }, [ambience, theme])

  const ambienceSources = {
    piano: 'https://wsos.app/media/music/quiet-keys.m4a',
  } as const

  function stopAmbience() {
    if (guitarLoopRef.current !== null) window.clearInterval(guitarLoopRef.current)
    guitarLoopRef.current = null
    guitarContextRef.current?.close().catch(() => undefined)
    guitarContextRef.current = null
    ambienceNodesRef.current = []
    const audio = ambienceContextRef.current
    if (audio) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    ambienceContextRef.current = null
    setAmbiencePlaying(false)
  }

  async function startAmbience(preset = ambience) {
    stopAmbience()
    if (preset === 'off') return
    if (preset === 'guitar') {
      try {
        const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!AudioContextClass) throw new Error('Audio is not supported in this browser.')
        const context = new AudioContextClass()
        guitarContextRef.current = context
        await context.resume()
        const master = context.createGain(); master.gain.value = 0.15; master.connect(context.destination)
        const delay = context.createDelay(1.2); delay.delayTime.value = 0.32
        const feedback = context.createGain(); feedback.gain.value = 0.14
        const wet = context.createGain(); wet.gain.value = 0.18
        delay.connect(feedback); feedback.connect(delay); delay.connect(wet); wet.connect(master)
        const notes = [130.81,164.81,196,261.63,196,164.81,146.83,174.61,220,293.66,220,174.61,130.81,164.81,196,246.94]
        const phraseLength = notes.length * 0.72
        const playPhrase = () => {
          if (guitarContextRef.current !== context) return
          const startAt = context.currentTime + 0.06
          notes.forEach((frequency, index) => {
            const when = startAt + index * 0.72
            const voice = context.createGain(); voice.gain.setValueAtTime(0.0001, when); voice.gain.exponentialRampToValueAtTime(0.095, when + 0.012); voice.gain.exponentialRampToValueAtTime(0.0001, when + 1.35)
            const filter = context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 2100; filter.Q.value = 0.5
            const fundamental = context.createOscillator(); fundamental.type = 'triangle'; fundamental.frequency.value = frequency
            const harmonic = context.createOscillator(); harmonic.type = 'sine'; harmonic.frequency.value = frequency * 2.01
            const harmonicGain = context.createGain(); harmonicGain.gain.value = 0.2
            fundamental.connect(filter); harmonic.connect(harmonicGain); harmonicGain.connect(filter); filter.connect(voice); voice.connect(master); voice.connect(delay)
            fundamental.start(when); harmonic.start(when); fundamental.stop(when + 1.4); harmonic.stop(when + 1.4)
          })
        }
        playPhrase()
        guitarLoopRef.current = window.setInterval(playPhrase, phraseLength * 1000)
        setAmbiencePlaying(true)
        return
      } catch {
        guitarContextRef.current?.close().catch(() => undefined)
        guitarContextRef.current = null
        if (guitarLoopRef.current !== null) window.clearInterval(guitarLoopRef.current)
        guitarLoopRef.current = null
        setNotice('The acoustic guitar sound could not start in this browser.')
        setAmbiencePlaying(false)
        return
      }
    }
    const audio = new Audio(ambienceSources[preset])
    audio.loop = true
    audio.preload = 'none'
    audio.volume = 0.22
    audio.addEventListener('error', () => {
      if (ambienceContextRef.current === audio) {
        setAmbiencePlaying(false)
        setNotice('This recording could not be loaded. Check your connection and try again.')
      }
    }, { once: true })
    ambienceContextRef.current = audio
    try {
      await audio.play()
      setAmbiencePlaying(true)
    } catch {
      if (ambienceContextRef.current === audio) ambienceContextRef.current = null
      setAmbiencePlaying(false)
      setNotice('The recording could not start. Press Listen to try again.')
    }
  }

  function changeAmbience(value: 'off'|'piano'|'guitar') {
    setAmbience(value)
    if (value === 'off') { stopAmbience(); return }
    setTheme(value === 'guitar' ? 'guitar' : 'piano')
    if (ambiencePlaying) void startAmbience(value)
  }

  async function signOut() {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    setNotice(error ? error.message : 'You have signed out.')
  }

  useEffect(() => {
    const page = contentRef.current
    if (!page || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    page.classList.remove('page-enter')
    void page.offsetWidth
    page.classList.add('page-enter')
    const finish = window.setTimeout(() => page.classList.remove('page-enter'), 900)
    return () => window.clearTimeout(finish)
  }, [activePage])

  return showLanding ? <div className={`landing-page theme-${theme}${landingLeaving ? " landing-page-exit" : ""}`}>
    
    <InstallBanner/>
    <header className="landing-nav">
      <a className="brand" href="#" onClick={e=>e.preventDefault()}><span className="brand-mark"><AudioLines size={21}/></span><span>VOC<span className="brand-accent">.</span>ENGINE</span></a>
      <nav><a href="#how-it-works">How it works</a><a href="#features">Features</a></nav>
      <div className="landing-nav-actions">
        <div className="sound-nav-controls" aria-label="Ambient sound controls"><select aria-label="Choose ambient sound" value={ambience} onChange={e=>changeAmbience(e.target.value as 'off'|'piano'|'guitar')}><option value="off">Sound off</option><option value="piano">Slow piano</option><option value="guitar">Guitar-style ambience</option></select><button type="button" onClick={()=>ambiencePlaying?stopAmbience():void startAmbience()} aria-label={ambiencePlaying?'Stop ambience':'Play ambience'} title={ambiencePlaying?'Stop ambience':'Play ambience'}><Volume2 size={16}/><span>{ambiencePlaying?'Pause':'Listen'}</span></button></div>
        {!user && <><button className="landing-nav-signin" onClick={()=>{setAuthMode('signin');setShowLanding(false);setAuthOpen(true)}}>Sign in</button><button className="landing-nav-signup" onClick={()=>{setAuthMode('signup');setShowLanding(false);setAuthOpen(true)}}>Sign up</button></>}
        <button className="landing-nav-cta" onClick={enterStudio}>Open studio</button>
      </div>
    </header>
    <main className="landing-main">
      <div className="landing-particle-field" aria-hidden="true">{Array.from({length:24},(_,i)=><i key={i} style={{left:`${(i*37)%100}%`,top:`${(i*53)%100}%`,animationDelay:`-${(i%9)*0.8}s`,animationDuration:`${8+(i%7)*2}s`}}/>)}</div>
      <section className="landing-hero">
        <div className="landing-copy">
          <div className="landing-company">A COOLSTONE INNOVATES COMPANY</div><div className="landing-kicker"><i/> MELODY-INSPIRED INSTRUMENTAL STUDIO</div>
          <h1>The tune in your head.<br/><em>The sound of your own.</em></h1>
          <p>Bring a melody. Choose your mood. Shape the instrumental around the sound you imagined.</p>
          <div className="landing-mantra">VOC-Engine — your sound, our goal.</div><div className="landing-actions"><button className="landing-primary" onClick={enterStudio}>Start creating</button><a href="#how-it-works">See how it works <ChevronDown size={15}/></a></div>
          <div className="landing-proof"><span><i/> Melody-first workflow</span><span><i/> Your creative direction</span><span><i/> Private project library</span></div>
        </div>
        <div className="landing-visual" aria-label="Abstract neon audio waveform artwork">
          <div className="visual-glow glow-red"/><div className="visual-glow glow-blue"/>
          <div className="visual-orbit orbit-a"/><div className="visual-orbit orbit-b"/>
          <div className="visual-card"><div className="visual-card-top"><span><AudioLines size={16}/> VOC.ENGINE</span><small>MELODY INPUT</small></div><div className="waveform" aria-label="Animated sound waveform" role="img">{Array.from({length: 52},(_,i)=><i key={i} style={{height:(12+((i*17+Math.sin(i)*22)%70))+'%',animationDelay:`-${(i%13)*0.11}s`,animationDuration:`${0.72+(i%5)*0.14}s`}}/>)}</div><div className="visual-card-bottom"><span>YOUR IDEA</span><span>YOUR SOUND</span></div></div>
          <div className="float-tag tag-one"><span/> SOUND IN MOTION</div><div className="float-tag tag-two"><AudioLines size={14}/> CREATE YOUR WAY</div><div className="landing-float-card float-card-assistant"><Bot size={15}/><span><b>VOC Assistant</b><small>Creative partner</small></span><i/></div><div className="landing-float-card float-card-art"><Image size={15}/><span><b>Cover Art</b><small>Visual identity</small></span><i/></div><div className="landing-sound-core" aria-hidden="true"><div className="sound-core-ring ring-one"/><div className="sound-core-ring ring-two"/><div className="sound-core-center"><AudioLines size={27}/></div></div>
        </div>
      </section>
      <section className="landing-transformation" aria-label="Audio to instrumental transformation"><div className="landing-section-label">FROM IDEA TO INSTRUMENTAL</div><h2>One melody. <em>A whole new world.</em></h2><p>Watch a simple idea grow into a layered instrumental arrangement.</p><div className="transformation-stage"><div className="transform-source"><span>YOUR MELODY</span><div className="transform-wave">{Array.from({length:26},(_,i)=><i key={i} style={{height:`${18+((i*19)%65)}%`,animationDelay:`-${(i%8)*.17}s`}}/>)}</div></div><div className="transform-beam"><span/><i/><i/><i/></div><div className="transform-output"><span>FULL INSTRUMENTAL</span><div className="transform-layers">{['DRUMS','BASS','KEYS','TEXTURE'].map((layer,i)=><div key={layer} style={{animationDelay:`${i*.22}s`}}><b>{layer}</b><i/></div>)}</div></div></div></section>
      <section className="member-stats" aria-label="VOC-Engine community statistics">
        <div className="member-stats-heading"><span>THE VOC COMMUNITY</span><h2>Growing with every <em>idea.</em></h2><p>Real numbers from the VOC-Engine community.</p></div>
        <div className="member-stats-grid">
          <article className="member-stat-card"><span className="member-stat-icon"><UserRound size={19}/></span><strong>{memberStats ? memberStats.total_users.toLocaleString() : '—'}</strong><small>REGISTERED MEMBERS</small></article>
          <article className="member-stat-card premium"><span className="member-stat-icon"><Sparkles size={19}/></span><strong>{memberStats ? memberStats.premium_users.toLocaleString() : '—'}</strong><small>PREMIUM MEMBERS</small></article>
        </div>
        <div className="member-stats-footnote">Live membership totals · Updated automatically</div>
      </section>
      <section className="landing-feature-carousel" aria-label="VOC-Engine premium feature showcase">
        <div><div className="landing-section-label">THE CREATIVE SUITE · ECHO + SONAR</div><h2>{['Meet VOC Assistant.','Write your next hook.','Build your visual identity.'][landingFeatureSlide]}</h2><p>{['A music-aware creative companion for arrangement ideas, production direction and songwriting feedback.','Turn a feeling, story or one-line idea into structured verses, hooks and bridges.','Generate a visual direction for your next single, EP or album cover.'][landingFeatureSlide]}</p><div className="landing-feature-controls">{['VOC Assistant','Lyrics Studio','Cover Art'].map((label,index)=><button key={label} aria-current={landingFeatureSlide===index} onClick={()=>setLandingFeatureSlide(index)}>{label}</button>)}</div></div>
        <div className="landing-demo-window" key={landingFeatureSlide}>{landingFeatureSlide===0?<><b>VOC Assistant <span style={{color:'#a87ad5'}}>● ONLINE DEMO</span></b><div className="landing-demo-line"/><p>“Give me a dark Afrobeats direction with warm keys…”</p><div className="landing-demo-line"/><p>“Try a restrained log drum, airy pads and a vocal-like lead…”</p></>:landingFeatureSlide===1?<><b>LYRICS STUDIO <span style={{color:'#a87ad5'}}>● PREVIEW</span></b><p>VERSE 01 · HOOK · VERSE 02</p><div className="landing-demo-line"/><div className="landing-demo-line"/><div className="landing-demo-line"/></>:<><b>ALBUM COVER STUDIO <span style={{color:'#a87ad5'}}>● PREVIEW</span></b><div className="landing-demo-cover"><Sparkles size={34}/></div></>}</div>
      </section>
      <section className="landing-album-showcase" aria-label="Animated album artwork showcase"><div className="landing-section-label">YOUR SOUND. YOUR VISUAL IDENTITY.</div><h2>Make the music. <em>Own the artwork.</em></h2><p>Give every release a visual world of its own.</p><div className="album-carousel-stage"><div className="album-carousel-track"><article className="album-art album-art-one"><span>VOC / 001</span><b>AFTER<br/>THE<br/>RAIN</b><small>LN D TRAPPER</small></article><article className="album-art album-art-two"><span>VOC / 002</span><b>NO<br/>SILENCE</b><small>ORIGINAL SOUND</small></article><article className="album-art album-art-three"><span>VOC / 003</span><b>BLUE<br/>HOUR</b><small>AN AUDIO JOURNAL</small></article></div></div></section>
      <section className="landing-statement" id="how-it-works"><div className="landing-section-label">FROM A HUM TO A WHOLE VIBE</div><h2>Start with a melody.<br/><em>Build everything around it.</em></h2><p>VOC-Engine is designed to make your melody the starting point of the creative process — not an afterthought.</p>
        <div className="landing-journey" aria-label="Animated generation journey"><div className="journey-line"><i/></div>{[{n:"01",label:"UPLOAD",detail:"Bring your idea"},{n:"02",label:"ANALYSE",detail:"Understand the melody"},{n:"03",label:"COMPOSE",detail:"Build the arrangement"},{n:"04",label:"INSTRUMENTAL",detail:"Your sound takes shape"}].map((step,i)=><div className="journey-step" key={step.n} style={{animationDelay:`${i*.3}s`}}><span>{step.n}</span><b>{step.label}</b><small>{step.detail}</small></div>)}</div><div className="landing-steps"><article><b>01</b><div className="landing-step-icon"><Upload size={20}/></div><h3>Bring your melody</h3><p>Upload an audio idea or record a melody directly in the studio.</p></article><article><b>02</b><div className="landing-step-icon"><SlidersHorizontal size={20}/></div><h3>Shape your sound</h3><p>Choose a genre, mood and creative direction for your instrumental.</p></article><article><b>03</b><div className="landing-step-icon"><Disc3 size={20}/></div><h3>Build your library</h3><p>Save your ideas and keep your music projects organised in one place.</p></article></div>
      </section>
      <section className="landing-feature-band" id="features"><div><span>MADE FOR YOUR PROCESS</span><h2>Your idea leads.<br/>Your style follows.</h2></div><p>From trap and Afrobeats to R&B, drill and beyond, VOC-Engine turns melody ideas into structured instrumental arrangements you can preview, shape and export.</p><button onClick={enterStudio}>Enter the studio</button></section>
      <section className="why-premium" id="why-premium" aria-labelledby="why-premium-title">
        <div className="why-premium-heading">
          <div className="landing-section-label">MORE ROOM FOR YOUR SOUND</div>
          <h2 id="why-premium-title">Why go <em>Premium?</em></h2>
          <p>When the ideas start flowing, your workspace should keep up.</p>
        </div>
        <div className="why-premium-grid">
          <article className="why-premium-card">
            <div className="why-premium-icon"><Sparkles size={20}/></div>
            <span className="why-premium-number">01 / CREATE MORE</span>
            <h3>More generations. More possibilities.</h3>
            <p>Move from 5 daily successful generations on Free to 15 with Echo or 50 with Sonar.</p>
            <div className="why-premium-meter"><i style={{width:'30%'}}/><i style={{width:'100%'}}/></div>
            <small>FREE 5 · ECHO 15 · SONAR 50</small>
          </article>
          <article className="why-premium-card">
            <div className="why-premium-icon"><Disc3 size={20}/></div>
            <span className="why-premium-number">02 / FIND YOUR SOUND</span>
            <h3>Explore a wider sound palette.</h3>
            <p>Unlock an expanded genre collection and explore more directions for your next instrumental.</p>
            <div className="why-premium-tags"><span>Afrobeats</span><span>R&B</span><span>Drill</span><span>Trap</span><span>More</span></div>
          </article>
          <article className="why-premium-card">
            <div className="why-premium-icon"><Bot size={20}/></div>
            <span className="why-premium-number">03 / CREATE WITH VOC</span>
            <h3>A creative partner in your corner.</h3>
            <p>Get access to VOC Assistant for songwriting ideas, hooks, arrangement direction and production guidance.</p>
            <div className="why-premium-chat"><i/> “Let's shape that idea into a song.”</div>
          </article>
          <article className="why-premium-card">
            <div className="why-premium-icon"><WandSparkles size={20}/></div>
            <span className="why-premium-number">04 / MAKE IT YOURS</span>
            <h3>Let your artist identity stand out.</h3>
            <p>Show your Premium Sound profile badge. Sonar members also get the Aurora studio interface.</p>
            <div className="why-premium-profile"><span>V</span><b>YOUR ARTIST PROFILE</b><i>PREMIUM SOUND</i></div>
          </article>
        </div>
        <div className="why-premium-bottom"><span>Start free. Upgrade when you're ready.</span><button onClick={()=>document.getElementById('plans')?.scrollIntoView({behavior:'smooth',block:'start'})}>Compare plans <ArrowUpRight size={15}/></button></div>
      </section>
      <section className="plan-showcase" id="plans">
        <div className="landing-section-label">CHOOSE YOUR CREATIVE SPACE</div><h2>Free to start. <em>More with Premium.</em></h2>
        <p className="plan-showcase-intro">Start creating at no cost, then upgrade when your workflow needs more room.</p>
        <div className="plan-carousel" aria-label="Free, Echo and Sonar plan comparison">
          <article className="plan-showcase-card"><span className="plan-showcase-label">FREE</span><h3>Find your sound.</h3><strong>₦0 <small>/ forever</small></strong><ul><li>5 successful generations per day</li><li>Core genres and moods</li><li>Private project library</li><li>Core arrangement and export tools</li></ul><button onClick={enterStudio}>Start for free</button></article>
          <article className="plan-showcase-card premium echo-plan"><span className="plan-showcase-label">VOC-ENGINE ECHO</span><h3>Turn up your creativity.</h3><strong>₦1,800 <small>/ month</small></strong><ul><li>15 successful generations per day</li><li>Expanded genre collection</li><li>Members-only VOC Assistant</li><li>Premium Sound profile badge</li></ul><button onClick={()=>void startPaystackCheckout('echo')}>Choose Echo</button></article>
          <article className="plan-showcase-card premium sonar-plan"><span className="plan-showcase-label">VOC-ENGINE SONAR</span><h3>Make room for everything.</h3><strong>₦3,000 <small>/ month</small></strong><ul><li>50 successful generations per day</li><li>Full expanded genre collection</li><li>Members-only VOC Assistant</li><li>Premium Sound profile badge and Aurora UI</li></ul><button onClick={()=>void startPaystackCheckout('sonar')}>Choose Sonar</button></article>
        </div>
        <p className="stats-footnote">Your workspace is private by default. Projects, uploaded audio and creative assets are only available to their owners.</p>
      </section>
      <footer className="landing-footer"><span>VOC-ENGINE <i>●</i> YOUR SOUND, OUR GOAL.</span><span><a href="#terms" onClick={e=>{e.preventDefault();enterStudio();setActivePage("terms")}}>Terms of Service</a> · <a href="#privacy" onClick={e=>{e.preventDefault();enterStudio();setActivePage("privacy")}}>Privacy Policy</a> · <a href="#contact" onClick={e=>{e.preventDefault();enterStudio();setActivePage('contact')}}>Contact</a> · AN INNOVATION BY COOLSTONE INNOVATES</span></footer>
      {showPremiumAd && <div className="premium-ad-backdrop" role="dialog" aria-modal="true" aria-labelledby="premium-ad-title" onClick={()=>setShowPremiumAd(false)}><div className="premium-ad" onClick={event=>event.stopPropagation()}><button className="premium-ad-close" aria-label="Close Premium offer" onClick={()=>setShowPremiumAd(false)}><X size={18}/></button><div className="premium-ad-kicker"><Sparkles size={14}/> VOC-ENGINE PREMIUM</div><h2 id="premium-ad-title">Your ideas deserve more room.</h2><p>Get 15 successful generations every day, expanded genres and access to VOC Assistant with Echo.</p><div className="premium-ad-price">₦1,800 <small>/ month</small></div><button className="landing-primary" onClick={()=>{setShowPremiumAd(false);void startPaystackCheckout('echo')}}>Choose Echo</button><small>Secure checkout powered by Paystack.</small></div></div>}
    </main>
  </div> : <div className={`app-shell theme-${theme}`}>
    <div className="ambience-dock" aria-label="Ambient sound controls"><select aria-label="Choose ambient sound" value={ambience} onChange={e=>changeAmbience(e.target.value as 'off'|'piano')}><option value="off">Sound off</option><option value="piano">Slow piano</option></select><button type="button" onClick={()=>ambiencePlaying?stopAmbience():void startAmbience()} aria-label={ambiencePlaying?'Stop ambience':'Play ambience'} title={ambiencePlaying?'Stop ambience':'Play ambience'}><Volume2 size={16}/><span>{ambiencePlaying?'Pause':'Listen'}</span></button></div>
    <aside className="sidebar">
      <a className="brand" href="#" onClick={e=>{e.preventDefault();returnToLanding()}} aria-label="Return to VOC-Engine landing page"><span className="brand-mark"><AudioLines size={21}/></span><span>VOC<span className="brand-accent">.</span>ENGINE</span></a>
      <div className="side-label">WORKSPACE</div>
      <a className={`nav-item ${activePage==='studio'?'active':''}`} onClick={()=>setActivePage('studio')}><WandSparkles size={17}/> Create <span className="nav-dot"/></a>
      <a className={`nav-item ${activePage==='music'?'active':''}`} onClick={()=>setActivePage('music')}><Disc3 size={17}/> Music <span className="soon">PLAY</span></a>
      <a className={`nav-item ${activePage==='library'?'active':''}`} onClick={()=>setActivePage('library')}><Library size={17}/> My Library <span className="library-count">{projects.length || ''}</span></a>
      <details className="nav-group" open={activePage==='beatlab'||activePage==='artwork'}>
        <summary><Sparkles size={17}/> Creative Tools <ChevronDown size={14}/></summary>
        <a className={`nav-item nav-subitem ${activePage==='beatlab'?'active':''}`} onClick={()=>setActivePage('beatlab')}><AudioLines size={17}/> Beat Lab <span className="soon">NEW</span></a>
        <a className={`nav-item nav-subitem ${activePage==='artwork'?'active':''}`} onClick={()=>setActivePage('artwork')}><Sparkles size={17}/> Cover Art <span className="soon">NEW</span></a>
      </details>
      <div className="side-label nav-account-label">ACCOUNT</div>
      <a className={`nav-item ${activePage==='chat'?'active':''}`} onClick={()=>setActivePage('chat')}><Bot size={17}/> VOC Assistant <span className="soon">{isFounder?'FOUNDER':accountPlan==='free'?'PRO':'AI'}</span></a>
      <a className={`nav-item ${activePage==='profile'?'active':''}`} onClick={()=>setActivePage('profile')}><UserRound size={17}/> Profile</a>
      <a className={`nav-item ${activePage==='settings'?'active':''}`} onClick={()=>setActivePage('settings')}><Settings size={17}/> Settings</a>
      {isFounder && <a className={`nav-item ${activePage==='admin'?'active':''}`} onClick={()=>{setActivePage('admin');void loadAdminBilling()}}><ShieldCheck size={17}/> Admin <span className="soon">OWNER</span></a>}

      <div className="side-bottom">
        <div className="upgrade-card"><div className="upgrade-icon"><Sparkles size={16}/></div><b>Make something<br/>that sounds like you.</b><p>Your melody is the starting point.</p><div className="mini-wave">{Array.from({length:24},(_,i)=><i key={i} style={{height:`${8+(i*13)%25}px`}}/>)}</div></div>
        
        
        <div className="profile"><div className={`avatar ${accountPlan!=='free'?'sound-avatar':''}`}>{user ? (user.email?.[0]?.toUpperCase() || 'A') : 'V'}{accountPlan!=='free' && <Volume2 size={11}/>}</div><div><b>{profileName || user?.user_metadata?.display_name || user?.email || 'Guest session'}</b><small>{user ? (accountPlan==='sonar'?'SONAR MEMBER':accountPlan==='echo'?'ECHO MEMBER':'Free member') : 'Sign in to save projects'}</small></div>{user ? <button className="profile-action" onClick={signOut} aria-label="Sign out"><LogOut size={15}/></button> : <button className="profile-action" onClick={()=>{setAuthMode('signup');setAuthOpen(true)}} aria-label="Sign in"><LogIn size={15}/></button>}</div>
      </div>
    </aside>
      <nav className="mobile-bottom-nav" aria-label="Main navigation">
        <button className={activePage==='studio'?'active':''} onClick={()=>{setMobileMenu(null);setActivePage('studio')}} aria-label="Create"><WandSparkles size={20}/><span>Create</span></button>
        <button className={activePage==='music'?'active':''} onClick={()=>{setMobileMenu(null);setActivePage('music')}} aria-label="Music"><Disc3 size={20}/><span>Music</span></button>
        <button className={activePage==='beatlab'?'active':''} onClick={()=>{setMobileMenu(null);setActivePage('beatlab')}} aria-label="Beat Lab"><AudioLines size={20}/><span>Beat Lab</span></button>
        <button className={activePage==='library'?'active':''} onClick={()=>{setMobileMenu(null);setActivePage('library')}} aria-label="Library"><Library size={20}/><span>Library</span></button>
        <button className={mobileMenu==='more'?'active':''} onClick={()=>setMobileMenu(mobileMenu==='more'?null:'more')} aria-label="More" aria-expanded={mobileMenu==='more'}><Menu size={20}/><span>More</span></button>
        {mobileMenu==='more' && <div className="mobile-nav-sheet">
          <div className="mobile-nav-sheet-head"><b>MORE</b><button onClick={()=>setMobileMenu(null)} aria-label="Close menu"><X size={17}/></button></div>
          <button onClick={()=>{setActivePage('artwork');setMobileMenu(null)}}><Sparkles size={17}/> Cover Art Studio</button>
          <button onClick={()=>{setActivePage('chat');setMobileMenu(null)}}><Bot size={17}/> VOC Assistant</button>
          <button onClick={()=>{setActivePage('profile');setMobileMenu(null)}}><UserRound size={17}/> Profile</button>
          <button onClick={()=>{setActivePage('settings');setMobileMenu(null)}}><Settings size={17}/> Settings</button>
          {isFounder && <button onClick={()=>{setActivePage('admin');setMobileMenu(null);void loadAdminBilling()}}><ShieldCheck size={17}/> Admin dashboard</button>}
        </div>}
      </nav>
    <main className="main">
      <InstallBanner/>
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <b>{activePage==='library' ? 'My Library' : activePage==='studio' ? 'Create' : activePage[0].toUpperCase()+activePage.slice(1)}</b></div><div className="top-actions">
        <div className="sound-nav-controls" aria-label="Ambient sound controls"><select aria-label="Choose ambient sound" value={ambience} onChange={e=>changeAmbience(e.target.value as 'off'|'piano'|'guitar')}><option value="off">Sound off</option><option value="piano">Slow piano</option><option value="guitar">Guitar-style ambience</option></select><button type="button" onClick={()=>ambiencePlaying?stopAmbience():void startAmbience()} aria-label={ambiencePlaying?'Stop ambience':'Play ambience'} title={ambiencePlaying?'Stop ambience':'Play ambience'}><Volume2 size={16}/><span>{ambiencePlaying?'Pause':'Listen'}</span></button></div><button className="account-pill" onClick={returnToLanding}>Home</button><span className="status"><i/> STUDIO PREVIEW</span>{user ? <button className="account-pill" onClick={signOut}>{user.email} · Sign out</button> : <button className="account-pill" onClick={()=>{setAuthMode('signin');setAuthOpen(true)}}>Sign in <LogIn size={14}/></button>}<button className="icon-btn" aria-label="Open studio guide" title="How to use VOC-Engine" onClick={()=>{setTutorialStep(0);setTutorialOpen(true)}}><CircleHelp size={18}/></button></div></header>
      <section ref={contentRef} data-page={activePage} className={`content ${accountPlan!=='free'?'premium-motion':''} studio-theme-${theme}`}>
        {activePage==='admin' && <section className="account-page panel admin-dashboard">
          {!isFounder ? <><div className="eyebrow">RESTRICTED AREA</div><h1>Access denied</h1><p>Founder access is required.</p></> : <>
            <div className="admin-heading-row"><div><div className="eyebrow">COOLSTONE INNOVATES · CONTROL ROOM</div><h1>Admin dashboard</h1><p>Monitor subscriptions and Paystack checkout activity.</p></div><button className="account-pill" onClick={()=>void loadAdminBilling()} disabled={adminBillingBusy}><span className={adminBillingBusy?'admin-spin':''}>↻</span> {adminBillingBusy?'Refreshing…':'Refresh data'}</button></div>
            {adminBillingError && <div className="admin-error" role="alert">{adminBillingError}</div>}
            {adminBillingBusy && !adminBilling && <div className="admin-empty">Loading secure billing records…</div>}
            {adminBilling && <>
              {adminBilling.reconciliation && <div className="admin-reconcile-note"><strong>Paystack reconciliation just ran</strong><span>{adminBilling.reconciliation.checked} pending references checked · {adminBilling.reconciliation.activated} activated · {adminBilling.reconciliation.cancelled} failed/abandoned closed · {adminBilling.reconciliation.unchanged} still awaiting payment · {adminBilling.reconciliation.errors} verification errors</span></div>}
              <div className="admin-metric-grid">
                <article className="admin-metric"><span>CHECKOUT ATTEMPTS</span><strong>{adminBilling.summary.total_attempts}</strong><small>{adminBilling.summary.distinct_accounts} distinct accounts in latest 200 records</small></article>
                <article className="admin-metric pending"><span>PENDING</span><strong>{adminBilling.summary.pending}</strong><small>₦{(adminBilling.summary.pending_value_kobo/100).toLocaleString('en-NG')}</small></article>
                <article className="admin-metric active"><span>ACTIVE SUBSCRIPTIONS</span><strong>{adminBilling.summary.active}</strong><small>₦{(adminBilling.summary.active_value_kobo/100).toLocaleString('en-NG')} recorded amount</small></article>
                <article className="admin-metric"><span>PAST DUE / CANCELLED / EXPIRED</span><strong>{adminBilling.summary.past_due+adminBilling.summary.cancelled+adminBilling.summary.expired}</strong><small>{adminBilling.summary.past_due} past due · {adminBilling.summary.cancelled} cancelled · {adminBilling.summary.expired} expired</small></article>
              </div>
              <div className="admin-table-toolbar"><div><h2>Billing activity</h2><p>Latest 200 Paystack subscription records. A pending attempt is not revenue.</p></div><div className="admin-filters"><input aria-label="Search billing records" value={adminBillingSearch} onChange={e=>setAdminBillingSearch(e.target.value)} placeholder="Search reference or account"/><select aria-label="Filter billing status" value={adminBillingFilter} onChange={e=>setAdminBillingFilter(e.target.value)}><option value="all">All statuses</option><option value="pending">Pending</option><option value="active">Active</option><option value="past_due">Past due</option><option value="cancelled">Cancelled</option><option value="expired">Expired</option></select></div></div>
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Account</th><th>Plan</th><th>Amount</th><th>Status</th><th>Reference</th><th>Created</th></tr></thead><tbody>
                {adminBilling.records.filter(record=>(adminBillingFilter==='all'||record.status===adminBillingFilter)&&(`${record.provider_reference} ${record.account_label} ${record.plan}`.toLowerCase().includes(adminBillingSearch.toLowerCase()))).map(record=><tr key={record.id}><td>{record.account_label}</td><td><span className="admin-plan">{record.plan.toUpperCase()}</span></td><td>₦{(Number(record.amount_kobo)/100).toLocaleString('en-NG')}</td><td><span className={`admin-status ${record.status}`}>{record.status.replace('_',' ')}</span></td><td><code title={record.provider_reference}>{record.provider_reference}</code></td><td>{new Date(record.created_at).toLocaleString('en-NG',{dateStyle:'medium',timeStyle:'short'})}</td></tr>)}
                {adminBilling.records.filter(record=>(adminBillingFilter==='all'||record.status===adminBillingFilter)&&(`${record.provider_reference} ${record.account_label} ${record.plan}`.toLowerCase().includes(adminBillingSearch.toLowerCase()))).length===0 && <tr><td colSpan={6} className="admin-empty">No billing records match this filter.</td></tr>}
              </tbody></table></div>
              <p className="admin-updated">Last refreshed: {new Date(adminBilling.generated_at).toLocaleString('en-NG',{dateStyle:'medium',timeStyle:'short'})}. Revenue totals are based on subscription records, not independent Paystack settlement reconciliation.</p>
            </>}
          </>}
        </section>}
        {activePage==='beatlab' && <BeatLab/>}
        {activePage==='music' && <section className="music-hub">
          <div className="music-heading"><div><div className="eyebrow">VOC LISTENING ROOM</div><h1>Music, without leaving the studio.</h1><p>Explore Spotify playlists while you build your next sound. Choose a lane and press play.</p></div><span className="music-provider"><Disc3 size={16}/> POWERED BY SPOTIFY</span></div>
          <div className="music-tabs" role="group" aria-label="Choose a music collection">
            {(Object.keys(musicCollections) as MusicCollection[]).map(key=><button key={key} className={musicCollection===key?'active':''} onClick={()=>setMusicCollection(key)}>{musicCollections[key].label}</button>)}
          </div>
          <div className="music-player-card">
            <div className="music-player-copy"><div className="eyebrow">NOW BROWSING</div><h2>{musicCollections[musicCollection].label}</h2><p>{musicCollections[musicCollection].description}</p><a href={`https://open.spotify.com/playlist/${musicCollections[musicCollection].playlist}`} target="_blank" rel="noreferrer">Open playlist in Spotify <ArrowUpRight size={14}/></a></div>
            <iframe className="spotify-embed" title={`Spotify playlist: ${musicCollections[musicCollection].label}`} src={`https://open.spotify.com/embed/playlist/${musicCollections[musicCollection].playlist}?utm_source=generator&theme=0`} width="100%" height="352" frameBorder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" />
          </div>
          <p className="music-footnote">Spotify controls the catalogue and playback. Some tracks or full on-demand playback may require a Spotify account or Premium, depending on Spotify's rules and your region. VOC-Engine does not host or redistribute these songs.</p>
        </section>}

                {activePage==='library' && <section className="library-panel"><div className="library-heading"><div><div className="eyebrow">YOUR WORKSPACE</div><h2>My Library</h2><p>Open a project to continue editing it</p></div><button className="close-library" onClick={()=>setActivePage('studio')}><X size={17}/></button></div>{!user ? <p className="empty-library">Sign in to view your saved projects.</p> : projects.length === 0 ? <p className="empty-library">No projects yet. Save your first melody from the studio.</p> : <div className="project-list">{projects.map(project=><div className="project-row" key={project.id}><button className="project-open" onClick={async()=>{if(!supabase||!user)return;setProjectLoading(true);try{setActiveProjectId(project.id);setTitle(project.title);setGenre(project.genre||'Trap');setMood(project.mood||'Dark');setDirection(project.prompt||'');setFile(null);setTranscription(null);setArrangement(null);setAudioInputId('');const {data:input}=await supabase.from('audio_inputs').select('id').eq('project_id',project.id).eq('user_id',user.id).order('created_at',{ascending:false}).limit(1).maybeSingle();if(input)setAudioInputId(input.id);const {data:score}=await supabase.from('melody_transcriptions').select('id,status,note_events,audio_duration_seconds,sample_rate,reviewed_at').eq('project_id',project.id).eq('user_id',user.id).order('created_at',{ascending:false}).limit(1).maybeSingle();if(score)setTranscription({id:score.id,status:score.status,notes:score.note_events as TranscriptionResult['notes'],durationSeconds:Number(score.audio_duration_seconds||0),sampleRate:score.sample_rate,reviewed_at:score.reviewed_at} as SavedTranscription);const {data:mix}=await supabase.from('instrumental_arrangements').select('id,engine_version,tempo_bpm,key_signature,duration_seconds,chord_progression,tracks').eq('project_id',project.id).eq('user_id',user.id).order('created_at',{ascending:false}).limit(1).maybeSingle();if(mix)setArrangement({id:mix.id,data:{engineVersion:mix.engine_version,tempoBpm:mix.tempo_bpm,keySignature:mix.key_signature,durationSeconds:Number(mix.duration_seconds),chords:mix.chord_progression as Arrangement['chords'],sections:[],tracks:mix.tracks as Arrangement['tracks']}});setActivePage('studio');setNotice('Project opened. Update its settings or continue building the instrumental.')}catch(error){setNotice(error instanceof Error?error.message:'Could not open this project.')}finally{setProjectLoading(false)}}}><div className="project-icon"><Disc3 size={18}/></div><div><b>{project.title}</b><small>{project.genre||'No genre'} · {project.mood||'No mood'} · {new Date(project.created_at).toLocaleDateString()}</small></div><span className="project-open-label">{projectLoading?'Opening…':'Open & edit'}</span></button><button className="project-delete" title={`Delete ${project.title}`} aria-label={`Delete ${project.title}`} disabled={deletingProjectId===project.id} onClick={async()=>{if(!supabase||!user)return;if(!window.confirm(`Delete "${project.title}" and all its saved audio and arrangements? This cannot be undone.`))return;setDeletingProjectId(project.id);try{const [{data:inputs,error:inputError},{data:tracks,error:trackError}]=await Promise.all([supabase.from('audio_inputs').select('storage_path').eq('project_id',project.id).eq('user_id',user.id),supabase.from('generated_tracks').select('storage_path').eq('project_id',project.id).eq('user_id',user.id)]);if(inputError)throw inputError;if(trackError)throw trackError;const paths=[...(inputs||[]),...(tracks||[])].map(item=>item.storage_path).filter(Boolean);if(paths.length){const {error:storageError}=await supabase.storage.from('voc-audio').remove(paths);if(storageError)throw storageError}const {error}=await supabase.from('projects').delete().eq('id',project.id).eq('user_id',user.id);if(error)throw error;setProjects(current=>current.filter(item=>item.id!==project.id));if(activeProjectId===project.id){setActiveProjectId('');setAudioInputId('');setTranscription(null);setArrangement(null);setFile(null);setTitle('Untitled beat');setDirection('')}setNotice('Project and its saved audio have been deleted.')}catch(error){setNotice(error instanceof Error?error.message:'Could not delete this project.')}finally{setDeletingProjectId('')}}}><Trash2 size={16}/><span>{deletingProjectId===project.id?'Deleting…':'Delete'}</span></button></div>)}</div>}</section>}
        {activePage==='studio' && <>
        <PlanUsagePanel userId={user?.id ?? null} refreshKey={usageRefreshKey} isFounder={isFounder} onUpgradeInfo={(tier) => { void startPaystackCheckout(tier || 'echo') }} onSignIn={() => { setAuthMode('signin'); setAuthOpen(true) }} />

        <div className="intro"><div><div className="eyebrow"><span/> THE MELODY-INSPIRED STUDIO</div><h1>Your melody.<br/><em>Your sound.</em> Your beat.</h1><p>Start with a tune in your head. Build the instrumental around it.</p></div><div className="intro-art"><div className="orb orb-a"/><div className="orb orb-b"/><div className="art-core"><AudioLines size={42}/></div><div className="art-ring ring-one"/><div className="art-ring ring-two"/><div className="studio-equalizer" aria-label="Animated audio equalizer" role="img">{Array.from({length:31},(_,i)=><i key={i} style={{"--bar":((i*17)%11+5)+"px","--delay":(i%9)*-.13+"s"} as import('react').CSSProperties}/>)}</div><span className="studio-equalizer-label">SOUND IN MOTION</span></div></div>
        <div className="studio-grid">
          <section className="panel">
            <div className="panel-heading"><div className="step">01</div><div><h2>Bring your melody</h2><p>Upload a sample or record an idea</p></div><span className="required">REQUIRED</span></div>
            <div className="upload-zone" onClick={() => fileRef.current?.click()} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();chooseFile(e.dataTransfer.files[0])}}>
              <input ref={fileRef} type="file" accept="audio/*" hidden onChange={e=>chooseFile(e.target.files?.[0])}/>
              {file ? <><div className="upload-icon success"><FileAudio2 size={23}/></div><b>{file.name}</b><small>{(file.size/1024/1024).toFixed(2)} MB · Ready as reference</small><button className="remove-file" onClick={e=>{e.stopPropagation();setFile(null);setActiveProjectId('');setAudioInputId('');setTranscription(null);setArrangement(null)}}><X size={14}/> Remove</button></> : <><div className="upload-icon"><Upload size={22}/></div><b>Drop your audio sample here</b><small>or <span>browse files</span> from your device</small><div className="file-rules"><span>MP3</span><span>WAV</span><span>M4A</span><span>Up to 20 MB</span></div></>}
            </div>
            <div className="or-line"><span/> OR <span/></div>
            <button className={`record-btn ${recording?'recording':''}`} onClick={recording ? stopRecording : startRecording} disabled={recordingBusy}><span className="record-dot"/>{recordingBusy ? 'Requesting microphone…' : recording ? 'Stop recording' : 'Record a melody'} <Mic size={16}/></button>
            {file && audioPreviewUrl && <div className="audio-preview"><div className="audio-preview-label"><FileAudio2 size={14}/> MELODY PREVIEW</div><audio controls preload="metadata" src={audioPreviewUrl}/></div>}
            {file && <AudioTrimmer file={file} onTrim={trimmed => { setFile(trimmed); setActiveProjectId(''); setAudioInputId(''); setTranscription(null); setArrangement(null); ; setNotice('Trimmed audio replaced the current sample. Save the project again to use it.') }} />}
            <div className="hint"><Clock3 size={14}/> Record a short idea, preview it, then save it to your library.</div>
          </section>
          <section className="panel">
            <div className="panel-heading"><div className="step">02</div><div><h2>Shape your sound</h2><p>Choose the direction of your instrumental</p></div></div>
            <div className="field"><label>PROJECT NAME</label><input className="project-title-input" value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} placeholder="Name your beat"/></div>
            <div className="field"><label>GENRE / STYLE</label><div className="genre-grid">{genres.map((g,i)=><button key={g} className={genre===g?'selected':''} onClick={()=>{if(i>=8&&accountPlan==='free'){setNotice('Unlock the expanded genre library with VOC-Engine Echo or Sonar.');return}setGenre(g)}}>{g}{i>=8&&accountPlan==='free'?' 🔒':''}</button>)}</div></div>
            <div className="field"><label>MOOD / ENERGY</label><div className="mood-grid">{moods.map(m=><button key={m} className={mood===m?'selected':''} onClick={()=>setMood(m)}>{m}</button>)}</div></div>
            <div className="field"><label>INSTRUMENTAL LENGTH</label><select className="project-title-input" value={beatLength} onChange={e=>setBeatLength(Number(e.target.value))}><option value={15}>15 seconds</option><option value={30}>30 seconds</option><option value={45}>45 seconds</option><option value={60}>1 minute</option><option value={90}>1 minute 30 seconds</option><option value={120}>2 minutes</option></select></div><div className="field"><label>YOUR DIRECTION <span className="optional">OPTIONAL</span></label><textarea value={direction} onChange={e=>setDirection(e.target.value)} placeholder="e.g. warm piano chords, deep 808s, crisp drums, spacious atmosphere..." rows={3}/></div>
            <div className="selection-summary"><span><Disc3 size={15}/> {genre}</span><span><Sparkles size={14}/> {mood}</span></div>
          </section>
        </div>
        <section className="bottom-panel"><div className="bottom-copy"><div className="step">03</div><div><h2>Save your project</h2><p>{user ? 'Store your settings and melody in your private library.' : 'Sign in to securely save your melody and project settings.'}</p></div></div><div className="bottom-actions"><button className="generate-btn" onClick={saveProject} disabled={saving}>{saving ? 'Saving…' : activeProjectId ? 'Save changes' : 'Save project'}</button><button className="generate-btn" onClick={runTranscription} disabled={transcribing || aceBusy || !activeProjectId || !audioInputId}>{transcribing ? 'Analysing melody…' : 'Analyse melody' } <AudioLines size={17}/></button></div></section>
        {transcription && <section className="panel analysis-result"><div className="panel-heading"><div className="step">03</div><div><h2>Melody analysed</h2><p>{transcription.notes.length} detected events · ready for your confirmation</p></div><span className="required">{transcription.reviewed_at ? 'CONFIRMED' : 'READY'}</span></div><p className="pipeline-note">VOC-Engine keeps the detected melody as the lead and builds the accompaniment around its estimated key and harmony. No pitch tables are shown.</p>{!transcription.reviewed_at ? <button className="generate-btn" onClick={async()=>{if(!supabase||!user)return;setSavingReview(true);try{const reviewedAt=new Date().toISOString();const {error}=await supabase.from('melody_transcriptions').update({reviewed_at:reviewedAt,status:'completed'}).eq('id',transcription.id).eq('user_id',user.id);if(error)throw error;setTranscription(current=>current?{...current,reviewed_at:reviewedAt,status:'completed'}:current);setNotice('Melody confirmed. Build your instrumental when ready.')}catch(error){setNotice(error instanceof Error?error.message:'Could not confirm the melody.')}finally{setSavingReview(false)}}} disabled={savingReview}>{savingReview?'Confirming…':'Use detected melody'}</button> : <button className="generate-btn" onClick={buildInstrumentalArrangement} disabled={aceBusy || transcribing}>{aceBusy ? (aceStage || 'Generating with ACE…') : 'Generate with ACE Music'} <WandSparkles size={16}/></button>}</section>}
        {aceTrack && <section className="panel analysis-result"><div className="panel-heading"><div className="step">04</div><div><h2>ACE instrumental ready</h2><p>{aceTrack.title} · {Math.round(aceTrack.durationSeconds)} seconds · MP3</p></div><span className="required">COMPLETED</span></div><audio controls preload="metadata" src={aceTrack.audioUrl} style={{ width: '100%', margin: '12px 0' }} /><a className="generate-btn" href={aceTrack.audioUrl} download="voc-engine-ace-instrumental.mp3" target="_blank" rel="noreferrer">Download instrumental <ArrowUpRight size={16}/></a></section>}

        
        {notice && <div className="notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss"><X size={15}/></button></div>}
        <footer><span>VOC-ENGINE <i>●</i> YOUR SOUND, OUR GOAL.</span><span>A COOLSTONE INNOVATES PROJECT</span></footer>
      </>
      }
      {activePage==='lyrics' && <section className="account-page panel creative-page"><div className="eyebrow">VOC-ENGINE CREATIVE SUITE</div><h1>Lyrics Studio</h1><p>Turn a concept, emotion or story into an original song draft.</p><label>SONG IDEA<textarea value={creativePrompt} onChange={e=>setCreativePrompt(e.target.value)} rows={4} maxLength={1500} placeholder="Describe the story, genre, mood, language, hook or message…"/></label><button className="generate-btn" disabled={creativeBusy||!creativePrompt.trim()||(!isFounder&&accountPlan==='free')} onClick={async()=>{if(!supabase||!user){setAuthOpen(true);return}setCreativeBusy(true);setCreativeResult('');try{const {data,error}=await supabase.functions.invoke('voc-creative',{body:{action:'lyrics',prompt:creativePrompt}});if(error)throw error;if(!data?.result)throw new Error(data?.error||'Lyrics generation failed.');setCreativeResult(data.result);if(supabase&&user){const {data:assets}=await supabase.from('creative_assets').select('id,kind,prompt,content,storage_path,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(50);setSavedAssets((assets||[]) as typeof savedAssets)}}catch(e){setNotice(e instanceof Error?e.message:'Could not generate lyrics.')}finally{setCreativeBusy(false)}}}>{creativeBusy?'Writing your lyrics…':'Generate lyrics'} <Sparkles size={16}/></button>{creativeResult&&<div className="creative-output"><div className="output-toolbar"><b>Your lyrics draft</b><button className="account-pill" onClick={()=>{void navigator.clipboard.writeText(creativeResult);setNotice('Lyrics copied.')}}>Copy lyrics</button></div><pre>{creativeResult}</pre></div>}{!isFounder&&accountPlan==='free'&&<p className="feature-gate">Lyrics Studio is included with Echo and Sonar.</p>}</section>}
      {activePage==='artwork' && <section className="account-page panel creative-page cover-studio">
        <div className="eyebrow">VOC-ENGINE CREATIVE SUITE / ART DIRECTION</div><h1>Album cover studio</h1><p>Build a visual identity for your next single, EP or album.</p>
        <div className="cover-form-grid">
          <label>RELEASE TITLE<input className="project-title-input" value={coverTitle} onChange={e=>setCoverTitle(e.target.value)} maxLength={100} placeholder="e.g. After the Rain"/></label>
          <label>ARTIST NAME<input className="project-title-input" value={coverArtist} onChange={e=>setCoverArtist(e.target.value)} maxLength={100} placeholder="e.g. LN 'D' TRAPPER"/></label>
          <label>VISUAL DIRECTION<select value={coverStyle} onChange={e=>setCoverStyle(e.target.value)}><option>Dark cinematic</option><option>Gothic romance</option><option>Melancholic realism</option><option>Luxury editorial</option><option>Neon futuristic</option><option>Surreal dreamscape</option><option>Minimalist graphic</option><option>Afrofuturist</option></select></label>
          <label className="cover-brief">ART DIRECTION<textarea value={creativePrompt} onChange={e=>setCreativePrompt(e.target.value)} rows={4} maxLength={1200} placeholder="Describe the scene, emotion, setting, lighting, colors and key visual…"/></label>
        </div>
        <label className="cover-advisory"><input type="checkbox" checked={coverAdvisory} onChange={e=>setCoverAdvisory(e.target.checked)}/> Include a Parental Advisory — Explicit Content label</label>
        <button className="generate-btn" disabled={creativeBusy||!creativePrompt.trim()} onClick={async()=>{if(!supabase||!user){setAuthOpen(true);return}setCreativeBusy(true);setCoverResult('');setCoverCost(null);try{const {data,error}=await supabase.functions.invoke('voc-creative',{body:{action:'cover',requestKey:crypto.randomUUID(),prompt:creativePrompt,artist:coverArtist,projectTitle:coverTitle,style:coverStyle,advisory:coverAdvisory}});if(error)throw error;if(data?.quota){setCoverCredits(data.quota.credits??0);setCoverFreeUsed(data.quota.free_used??3)}if(!data?.imageUrl)throw new Error(data?.error||'Cover generation failed.');setCoverResult(data.imageUrl);if(typeof data.credits==='number')setCoverCredits(data.credits);if(typeof data.freeUsed==='number')setCoverFreeUsed(data.freeUsed);const {data:assets}=await supabase.from('creative_assets').select('id,kind,prompt,content,storage_path,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(50);setSavedAssets((assets||[]) as typeof savedAssets)}catch(e){setNotice(e instanceof Error?e.message:'Could not generate cover art.')}finally{setCreativeBusy(false)}}}>{creativeBusy?'Creating your cover…':'Generate album cover'} <Sparkles size={16}/></button>
        {coverResult&&<div className="cover-result"><div className="cover-preview-wrap"><img src={coverResult} alt="Generated album cover artwork"/><div className="cover-preview-type">{coverTitle.trim()&&<strong>{coverTitle.trim().toUpperCase()}</strong>}{coverArtist.trim()&&<span>{coverArtist.trim()}</span>}</div>{coverAdvisory&&<div className="cover-preview-advisory"><b>PARENTAL</b><b>ADVISORY</b><small>EXPLICIT CONTENT</small></div>}</div><div className="cover-result-actions"><a className="account-pill" href={coverResult} target="_blank" rel="noreferrer">Open original artwork</a><button className="account-pill" onClick={async()=>{try{const img=new window.Image();img.crossOrigin='anonymous';img.src=coverResult;await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(new Error('Could not load artwork for export.'))});const canvas=document.createElement('canvas');canvas.width=3000;canvas.height=3000;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas export unavailable.');const scale=Math.max(3000/img.width,3000/img.height),w=img.width*scale,h=img.height*scale;ctx.drawImage(img,(3000-w)/2,(3000-h)/2,w,h);ctx.textAlign='center';ctx.fillStyle='#fff';ctx.shadowColor='#000';ctx.shadowBlur=24;if(coverTitle.trim()){ctx.font='700 112px Arial';ctx.fillText(coverTitle.toUpperCase(),1500,2680,2600)}if(coverArtist.trim()){ctx.font='600 64px Arial';ctx.fillText(coverArtist,1500,2820,2600)}if(coverAdvisory){ctx.shadowBlur=0;ctx.fillStyle='#111';ctx.fillRect(90,2780,430,150);ctx.fillStyle='#fff';ctx.font='700 38px Arial';ctx.fillText('PARENTAL',305,2835);ctx.fillText('ADVISORY',305,2880);ctx.font='24px Arial';ctx.fillText('EXPLICIT CONTENT',305,2915)}const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('PNG export failed.')),'image/png'));const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=(coverTitle||'voc-album-cover').replace(/[^a-z0-9-_]+/gi,'-').toLowerCase()+'-3000x3000.png';a.click();URL.revokeObjectURL(url);setNotice('3000 × 3000 album cover exported.')}catch(e){setNotice(e instanceof Error?e.message:'Export failed.')}}}>Export 3000 × 3000 PNG</button></div>{coverCost!==null&&<small className="cover-cost">Provider-reported cost: ${coverCost.toFixed(4)}</small>}</div>}
        <div className="cover-usage-note"><strong>{coverFreeUsed===null?'3 free images every day':Math.max(0,3-coverFreeUsed)+' free images left today'}</strong>{coverCredits!==null&&<span>{coverCredits} image credits available</span>}<small>After your daily free images, each new cover uses 1 image credit. Failed generations are refunded.</small></div><div className="cover-credit-shop"><strong>Need more artwork?</strong><p>Purchase image-credit packs after using your daily free images. Pack prices and checkout will appear here once configured.</p></div>
      </section>}
      {activePage==='contact' && <section className="account-page panel creative-page"><div className="eyebrow">WE'RE LISTENING</div><h1>Contact VOC-Engine</h1><p>Questions, feedback, partnerships or support — send the team a message.</p><form className="contact-form" onSubmit={async e=>{e.preventDefault();if(!supabase)return;setContactBusy(true);try{const {data,error}=await supabase.functions.invoke('voc-contact',{body:{name:contactName,email:contactEmail,subject:contactSubject,message:contactMessage}});if(error)throw error;if(!data?.success)throw new Error(data?.error||'Message could not be sent.');setContactName('');setContactEmail('');setContactSubject('');setContactMessage('');setNotice(data.emailSent?'Message delivered to the VOC-Engine team. Thank you.':'Message saved successfully. Email forwarding still needs sender setup.')}catch(err){setNotice(err instanceof Error?err.message:'Could not send your message.')}finally{setContactBusy(false)}}}><label>YOUR NAME<input className="project-title-input" required maxLength={100} value={contactName} onChange={e=>setContactName(e.target.value)}/></label><label>EMAIL ADDRESS<input className="project-title-input" type="email" required maxLength={254} value={contactEmail} onChange={e=>setContactEmail(e.target.value)}/></label><label>SUBJECT<input className="project-title-input" required maxLength={160} value={contactSubject} onChange={e=>setContactSubject(e.target.value)}/></label><label>MESSAGE<textarea required minLength={10} maxLength={4000} rows={5} value={contactMessage} onChange={e=>setContactMessage(e.target.value)}/></label><button className="generate-btn" disabled={contactBusy}>{contactBusy?'Sending…':'Send message'} <ArrowUpRight size={16}/></button></form><small>Support inbox: natpro123x@gmail.com</small></section>}
      {activePage==='profile' && <section className="account-page panel profile-dashboard">
        <div className="profile-heading-row"><div><div className="eyebrow">YOUR CREATOR IDENTITY</div><h1>Artist profile</h1><p className="profile-subtitle">Your sound, your identity, your creative workspace.</p></div><span className="profile-plan-chip">{accountPlan.toUpperCase()} PLAN</span></div>
        <div className="profile-hero">
          <div className={`profile-large-avatar ${accountPlan!=='free'?'sound-avatar':''}`}>{(profileName||user?.email||'V').slice(0,1).toUpperCase()}{accountPlan!=='free'&&<Volume2 size={18}/>}</div>
          <div className="profile-identity-copy"><h2>{profileName||user?.email?.split('@')[0]||'Guest artist'}</h2><p>{user?.email||'Not signed in'}</p><div className="profile-badge-row"><span className={`plan-badge ${accountPlan}`}>{isFounder?'FOUNDER':accountPlan.toUpperCase()} MEMBER</span>{isFounder&&<span className="profile-founder-tag"><ShieldCheck size={12}/> FOUNDER · FULL ACCESS</span>}</div></div>
        </div>
        <div className="profile-stat-grid">
          <div className="profile-stat-card"><span className="profile-stat-icon"><FolderOpen size={17}/></span><strong>{projects.length}</strong><small>PROJECTS CREATED</small></div>
          <div className="profile-stat-card"><span className="profile-stat-icon"><WandSparkles size={17}/></span><strong>{isFounder?'∞':accountPlan==='sonar'?'50':accountPlan==='echo'?'15':'5'}</strong><small>DAILY GENERATIONS</small></div>
          <div className="profile-stat-card"><span className="profile-stat-icon"><Crown size={17}/></span><strong>{isFounder?'Founder':accountPlan==='sonar'?'Sonar':accountPlan==='echo'?'Echo':'Free'}</strong><small>MEMBERSHIP</small></div>
        </div>
        <div className="profile-section-heading"><div><span className="eyebrow">PUBLIC IDENTITY</span><h2>Artist details</h2></div><span>Shown on your profile</span></div>
        <div className="profile-edit-card">
          <label>DISPLAY NAME<input className="project-title-input" value={profileName} onChange={e=>setProfileName(e.target.value)} maxLength={60} placeholder="Your artist name"/></label>
          <label>ARTIST BIO<textarea value={profileBio} onChange={e=>setProfileBio(e.target.value)} rows={4} maxLength={280} placeholder="Tell the VOC community about your sound, influences and creative direction…"/></label>
          <div className="profile-form-footer"><small>{profileBio.length}/280 characters</small><button className="generate-btn" disabled={!user||profileBusy} onClick={async()=>{if(!supabase||!user){setAuthOpen(true);return}setProfileBusy(true);const {error}=await supabase.from('profiles').upsert({id:user.id,display_name:profileName.trim(),bio:profileBio},{onConflict:'id'});setProfileBusy(false);setNotice(error?error.message:'Profile saved.');}}>{profileBusy?'Saving profile…':'Save profile'} <ArrowUpRight size={15}/></button></div>
        </div>
        <div className="profile-section-heading"><div><span className="eyebrow">ACCOUNT SECURITY</span><h2>Account information</h2></div></div>
        <div className="profile-account-card"><div className="profile-info-row"><span><Mail size={15}/> Account email</span><strong>{user?.email||'Not signed in'}</strong></div><div className="profile-info-row"><span><ShieldCheck size={15}/> Sign-in method</span><strong>{user?.app_metadata?.provider||'Email'}</strong></div><button className="profile-settings-link" onClick={()=>setActivePage('settings')}>Manage account settings <ArrowUpRight size={15}/></button></div>
        {savedAssets.length>0&&<div className="profile-vault"><div className="profile-section-heading"><div><span className="eyebrow">YOUR WORK, KEPT SAFE</span><h2>Creative vault</h2></div><span>{savedAssets.length} saved {savedAssets.length===1?'item':'items'}</span></div><div className="profile-asset-grid">{savedAssets.slice(0,6).map(asset=><article className="profile-vault-card" key={asset.id}><div className="profile-vault-icon">{asset.kind==='cover'?<Image size={19}/>:<FileText size={19}/>}</div><div className="profile-vault-title"><b>{asset.kind==='cover'?'Album artwork':'Lyrics draft'}</b><small>{new Date(asset.created_at).toLocaleDateString()}</small></div><p>{asset.kind==='lyrics'?(asset.content?.slice(0,150)||'Saved lyrics draft'):(asset.prompt||'Original album artwork')}</p></article>)}</div></div>}
      </section>}
      {activePage==='settings' && <section className="account-page panel"><div className="eyebrow">PERSONALISE YOUR STUDIO</div><h1>Settings</h1><div className="settings-row"><div><b>Sound identity</b><p>Show your sound-wave badge on your profile when you have a paid plan.</p></div><button className={`toggle-pill ${soundEnabled?'on':''}`} onClick={()=>setSoundEnabled(v=>!v)}>{soundEnabled?'ON':'OFF'}</button></div><div className="field"><label>STUDIO THEME</label><div className="mood-grid"><button className={theme==='midnight'?'selected':''} onClick={()=>setTheme('midnight')}>Midnight</button><button className={theme==='aurora'?'selected':''} onClick={()=>setTheme('aurora')}>Aurora</button><button className={theme==='mono'?'selected':''} onClick={()=>setTheme('mono')}>Monochrome</button><button className={theme==='ocean'?'selected':''} onClick={()=>setTheme('ocean')}>Ocean glass</button><button className={theme==='whales'?'selected':''} onClick={()=>setTheme('whales')}>Whale glass</button><button className={theme==='deep'?'selected':''} onClick={()=>setTheme('deep')}>Abyss glass</button><button className={theme==='piano'?'selected':''} onClick={()=>setTheme('piano')}>Piano glass</button><button className={theme==='guitar'?'selected':''} onClick={()=>setTheme('guitar')}>Guitar glass</button></div></div><div className="field"><label>AMBIENT SOUND</label><div className="mood-grid"><button className={ambience==='off'?'selected':''} onClick={()=>changeAmbience('off')}>Off</button><button className={ambience==='piano'?'selected':''} onClick={()=>changeAmbience('piano')}>Slow piano</button><button className={ambience==='guitar'?'selected':''} onClick={()=>changeAmbience('guitar')}>Slow acoustic guitar</button></div><p className="ambience-note">Slow piano plays a gentle instrumental. Acoustic guitar uses an original soft plucked-string loop synthesized in your browser. Both loop quietly and can be selected from the header.</p><p className="ambience-note">Music: <a href="https://wsos.app/music/quiet-keys" target="_blank" rel="noreferrer">Quiet Keys by WSOS · CC0</a> · Guitar is an original browser-synthesized plucked-string loop.</p></div><button className="generate-btn" disabled={!user||profileBusy} onClick={async()=>{if(!supabase||!user){setAuthOpen(true);return}setProfileBusy(true);const {error}=await supabase.from('profiles').upsert({id:user.id,sound_enabled:soundEnabled,theme},{onConflict:'id'});setProfileBusy(false);setNotice(error?error.message:'Settings saved.');}}>{profileBusy?'Saving…':'Save settings'}</button><div className="legal-links"><button onClick={()=>setActivePage('terms')}>Terms of Service</button><button onClick={()=>setActivePage('privacy')}>Privacy Policy</button></div><button className="account-pill" onClick={signOut} disabled={!user}>Sign out <LogOut size={14}/></button></section>}
      {activePage==='chat' && <section className="account-page panel voc-chat-page"><div className="eyebrow"><Bot size={14}/> VOC-ENGINE INTELLIGENCE</div><h1>Talk sound with VOC.</h1>{accountPlan==='free' && !isFounder?<div className="chat-lock"><ShieldCheck size={30}/><h2>Available with Echo and Sonar</h2><p>Get creative direction, genre ideas, arrangement suggestions and help shaping your next beat.</p><button className="generate-btn" onClick={()=>void startPaystackCheckout('echo')}>Get Echo · ₦1,800/month <ArrowUpRight size={15}/></button></div>:<div className="voc-chat-shell"><div className="chat-lock"><Bot size={27}/><h2>VOC Assistant</h2><p>Your music-production companion · {accountPlan.toUpperCase()} access</p></div><div className="voc-songwriter-tools"><span>WHAT ARE WE MAKING?</span><div><button type="button" onClick={()=>setChatInput("Help me write a catchy, emotional hook about heartbreak. Give me original lyrics and a natural vocal flow.")}>Write a hook</button><button type="button" onClick={()=>setChatInput("Help me turn this idea into a complete original song with a hook, two verses and a bridge. Ask me for any missing details.")}>Build a song</button><button type="button" onClick={()=>setChatInput("I have some rough lyrics. Help me improve the rhyme, rhythm and emotion while keeping my original meaning and voice.")}>Polish my lyrics</button></div></div><div className="voc-chat-messages">{chatMessages.length===0&&<p className="chat-empty">Ask VOC for genre ideas, beat prompts, arrangement suggestions or creative direction.</p>}{chatMessages.map(message=><div key={message.id} className={'voc-chat-message '+message.role}>{message.content}</div>)}{chatBusy&&<div className="voc-chat-message assistant">VOC is thinking…</div>}</div><form className="voc-chat-compose" onSubmit={sendVocMessage}><input value={chatInput} onChange={e=>setChatInput(e.target.value)} placeholder="Talk music with VOC…" maxLength={4000}/><button disabled={chatBusy||!chatInput.trim()}><Send size={16}/></button></form></div>}</section>}
      {activePage==='terms' && <section className="account-page panel legal-page"><div className="eyebrow">VOC-ENGINE · LEGAL</div><h1>Terms of Service</h1><p className="legal-updated">Effective date: 3 December 2026</p><h2>1. Using VOC-Engine</h2><p>VOC-Engine provides music-creation tools that help users analyse melody ideas and create instrumental arrangements. You must provide accurate account details and keep your sign-in credentials secure.</p><h2>2. Your content</h2><p>You retain rights to audio and creative material you upload, subject to rights held by other contributors. You confirm that you have permission to upload and process every sample you submit. Do not upload material that infringes another person's rights.</p><h2>3. Plans and usage</h2><p>Free includes 5 generation jobs per day. Echo includes 15 per day at a launch price of ₦1,800 per month. Sonar includes 50 per day at a launch price of ₦3,000 per month. Limits and pricing may change with notice. Paid features require an active subscription.</p><h2>4. Acceptable use</h2><p>Do not misuse the service, attempt to bypass usage limits, interfere with the platform, or use generated content in unlawful ways.</p><h2>5. Availability</h2><p>AI-generated results can vary and may not reproduce an uploaded melody exactly. We may update, suspend or discontinue features as the service develops.</p><h2>6. Contact</h2><p>For account or service questions, contact the VOC-Engine team through the official project contact channel.</p><button className="account-pill" onClick={()=>setActivePage('settings')}>Back to settings</button></section>}
      {activePage==='privacy' && <section className="account-page panel legal-page"><div className="eyebrow">VOC-ENGINE · LEGAL</div><h1>Privacy Policy</h1><p className="legal-updated">Effective date: 3 December 2026</p><h2>1. Information we process</h2><p>We process account details such as email address and display name, profile preferences, project metadata, uploaded audio, generated tracks, and service-usage records.</p><h2>2. How information is used</h2><p>Information is used to authenticate accounts, save projects, provide music-generation features, enforce plan limits, support paid subscriptions, and maintain platform security.</p><h2>3. Audio and AI providers</h2><p>When you request a feature that uses an external AI provider, the relevant audio or prompt data may be sent to that provider to perform the requested operation. Do not upload private or sensitive recordings unless you are comfortable with that processing.</p><h2>4. Storage and security</h2><p>VOC-Engine uses Supabase infrastructure for authentication, database records and private audio storage. We apply access controls, but no online service can guarantee absolute security.</p><h2>5. Your choices</h2><p>You can update profile information and preferences in Settings. You may request account or data deletion through the service contact channel.</p><h2>6. Changes</h2><p>This policy may be updated as features and legal requirements evolve. The effective date above will be revised when material changes are made.</p><button className="account-pill" onClick={()=>setActivePage('settings')}>Back to settings</button></section>}
      </section>
    </main>
    {tutorialOpen && <div className="tutorial-backdrop" role="dialog" aria-modal="true" aria-labelledby="tutorial-title">
<section className="tutorial-modal">
<button className="tutorial-close" onClick={()=>{setTutorialOpen(false);window.localStorage.setItem('voc-studio-guide-complete','1')}} aria-label="Close guide"><X size={18}/></button>
<div className="tutorial-kicker"><Sparkles size={14}/> VOC-ENGINE QUICK TOUR <span>{tutorialStep+1} / 5</span></div>
<div className="tutorial-visual" key={tutorialStep}>
<div className="tutorial-window-top"><i/><i/><i/><b>VOC.ENGINE / STUDIO</b></div>
<div className="tutorial-window-body"><div className="tutorial-mini-sidebar"><span/><span/><span/><span/></div><div className="tutorial-mini-content">
<div className="tutorial-mini-heading">{['Bring your melody','Shape your sound','Save your project','Transcribe your melody','Generate your instrumental'][tutorialStep]}</div>
<div className="tutorial-mini-panel">{tutorialStep===0?<><Upload size={25}/><b>Upload or record</b><small>MP3 · WAV · M4A</small></>:tutorialStep===1?<><SlidersHorizontal size={25}/><b>Genre · Mood · Direction</b><div className="tutorial-pills"><i/><i/><i/></div></>:tutorialStep===2?<><Library size={25}/><b>Save to My Library</b><small>Your work stays in your account</small></>:tutorialStep===3?<><AudioLines size={25}/><b>Analyse the melody</b><div className="tutorial-wave">{Array.from({length:24},(_,i)=><i key={i}/>)}</div></>:<><WandSparkles size={25}/><b>Create your instrumental</b><div className="tutorial-progress"><i/></div></>}</div>
</div></div><div className="tutorial-pulse"/></div>
<div className="tutorial-copy"><div className="eyebrow">STEP 0{tutorialStep+1}</div>
<h2 id="tutorial-title">{['Start with your melody','Choose the sound you want','Keep your work safe','Turn audio into musical notes','Bring the idea to life'][tutorialStep]}</h2>
<p>{['Upload an audio sample or record a melody with your microphone. Preview and trim it before saving.','Name your project, choose a genre and mood, then add a creative direction for the instrumental.','Save the project to your private library. Sign in so your projects and audio are linked to your account.','After saving your audio, run transcription. Review the detected notes before arranging.','Start the ACE generation workflow. When it finishes, play or download your instrumental.'][tutorialStep]}</p></div>
<div className="tutorial-footer"><div className="tutorial-dots">{[0,1,2,3,4].map(step=><i key={step} className={step===tutorialStep?'active':step<tutorialStep?'done':''}/>)}</div>
<div><button className="tutorial-skip" onClick={()=>{setTutorialOpen(false);window.localStorage.setItem('voc-studio-guide-complete','1')}}>Skip tour</button>{tutorialStep>0&&<button className="tutorial-back" onClick={()=>setTutorialStep(step=>step-1)}>Back</button>}
<button className="tutorial-next" onClick={()=>{if(tutorialStep===4){setTutorialOpen(false);window.localStorage.setItem('voc-studio-guide-complete','1')}else setTutorialStep(step=>step+1)}}>{tutorialStep===4?'Finish tour':'Next step'}</button></div></div>
</section></div>}
    {authOpen && <div className="modal-backdrop" onClick={()=>setAuthOpen(false)}><form className="auth-modal" onSubmit={handleAuth} onClick={e=>e.stopPropagation()}><button type="button" className="modal-close" onClick={()=>setAuthOpen(false)}><X size={17}/></button><div className="brand-mark modal-mark"><AudioLines size={22}/></div><div className="eyebrow">YOUR PRIVATE STUDIO</div><h2>{authMode==='signup'?'Create your account':'Welcome back'}</h2><p>{authMode==='signup'?'Save your melodies and projects in your own workspace.':'Sign in to continue to your projects.'}</p>{authMode==='signup' && <label>DISPLAY NAME<input value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={60} placeholder="Artist name" required/></label>}<label>EMAIL ADDRESS<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" required/></label><label>PASSWORD<div className="auth-password-field"><input type={showPassword?'text':'password'} autoComplete={authMode==='signup'?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} minLength={8} placeholder="At least 8 characters" required/><button type="button" className="password-visibility-toggle" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?'Hide password':'Show password'} title={showPassword?'Hide password':'Show password'}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></label>{authMode==='signup' && <div className="password-strength" aria-live="polite">
<div className="password-strength-top"><b>Password strength</b><span className={passwordScore===5?'strong':passwordScore>=3?'medium':'weak'}>{passwordScore===5?'Strong':passwordScore>=3?'Getting there':password?'Weak':'Not set'}</span></div>
<div className="password-strength-meter">{passwordRules.map(rule=><i key={rule.label} className={rule.passed?'passed':''}/>)}</div>
<ul>{passwordRules.map(rule=><li key={rule.label} className={rule.passed?'passed':''}><span>{rule.passed?'✓':'○'}</span>{rule.label}</li>)}</ul><small>Complete all five checks to create your account.</small></div>}<button className="google-auth-btn" type="button" onClick={signInWithGoogle} disabled={authBusy}><svg className="google-mark" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.3H5.8a20 20 0 0 0 0 17.8l6.8-5.3Z"/><path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 5.9 29.5 4 24 4A20 20 0 0 0 5.8 15.1l6.8 5.3c1.6-4.9 6.1-8.5 11.4-8.5Z"/></svg><span className="google-auth-label">Continue with Google</span></button><div className="auth-divider"><span/> OR USE EMAIL <span/></div><button className="generate-btn auth-submit" disabled={authBusy || (authMode==='signup' && !passwordIsStrong)}>{authBusy?'Please wait…':authMode==='signup'?'Create account':'Sign in'} <ArrowUpRight size={16}/></button><div className="auth-switch">{authMode==='signup'?'Already have an account?':'New to VOC-Engine?'} <button type="button" onClick={()=>setAuthMode(authMode==='signup'?'signin':'signup')}>{authMode==='signup'?'Sign in':'Create account'}</button></div><small className="auth-footnote">Secure email and password sign-in.</small></form></div>}
  </div>
}
