import { useEffect, useRef, useState } from 'react'
import { Download, FileJson, LoaderCircle, Play, Square, Volume2 } from 'lucide-react'
import { arrangementToJson, arrangementToMidi, type Arrangement, type ArrangementTrack } from '../lib/arrangement'
import { supabase } from '../lib/supabase'

type SampleInstrument = { ready: Promise<void>; output: { volume: number }; start(options: { note: number | string; time?: number; duration?: number; velocity?: number }): unknown; stop(): void }
type DrumKit = SampleInstrument
type Role = 'lead' | 'chords' | 'bass' | 'drums'
type MixTrack = { volume: number; muted: boolean; instrument: string }
type MixSettings = Record<Role, MixTrack>
type StoredMixSettings = Partial<MixSettings> & { solo?: Role | null }
const DEFAULT_MIX: MixSettings = {
 lead: { volume: 94, muted: false, instrument: 'music_box' },
 chords: { volume: 66, muted: false, instrument: 'pad_2_warm' },
 bass: { volume: 88, muted: false, instrument: 'synth_bass_1' },
 drums: { volume: 90, muted: false, instrument: 'TR-808' },
}
const INSTRUMENTS: Record<Exclude<Role,'drums'>, {value:string;label:string}[]> = {
 lead: [{value:'music_box',label:'Music box'},{value:'acoustic_grand_piano',label:'Grand piano'},{value:'synth_lead_1',label:'Synth lead'}],
 chords: [{value:'pad_2_warm',label:'Warm pad'},{value:'string_ensemble_1',label:'String ensemble'},{value:'electric_piano_1',label:'Electric piano'}],
 bass: [{value:'synth_bass_1',label:'Synth bass 1'},{value:'synth_bass_2',label:'Synth bass 2'},{value:'electric_bass_finger',label:'Finger bass'}],
}
function drumSample(pitch:number):string {
 if (pitch === 36) return 'kick'
 if (pitch === 38 || pitch === 39) return 'snare'
 if (pitch === 46 || pitch === 70) return 'open-hat'
 return 'closed-hat'
}
function scheduleTrack(instrument:SampleInstrument, track:ArrangementTrack, startAt:number) {
 for (const note of track.notes) instrument.start({note:note.pitch,time:startAt+note.start,duration:note.duration,velocity:note.velocity})
}
function scheduleDrums(kit:DrumKit, track:ArrangementTrack, startAt:number) {
 for (const note of track.notes) kit.start({note:drumSample(note.pitch),time:startAt+note.start,velocity:note.velocity})
}
function downloadBlob(blob:Blob, filename:string) {
 const url=URL.createObjectURL(blob),anchor=document.createElement('a')
 anchor.href=url;anchor.download=filename;anchor.click()
 window.setTimeout(()=>URL.revokeObjectURL(url),1500)
}
function effectiveVolume(mix:MixSettings, role:Role, solo:Role|null) {
 const track=mix[role]
 return track.muted || (solo && solo!==role) ? 0 : track.volume
}
async function createInstruments(context:BaseAudioContext, mix:MixSettings) {
 const {Soundfont,DrumMachine}=await import('smplr')
 const lead=Soundfont(context,{instrument:mix.lead.instrument,kit:'FluidR3_GM'})
 const chords=Soundfont(context,{instrument:mix.chords.instrument,kit:'FluidR3_GM'})
 const bass=Soundfont(context,{instrument:mix.bass.instrument,kit:'FluidR3_GM'})
 const drums=DrumMachine(context,{instrument:'TR-808'})
 await Promise.all([lead.ready,chords.ready,bass.ready,drums.ready])
 lead.output.volume=effectiveVolume(mix,'lead',null)
 chords.output.volume=effectiveVolume(mix,'chords',null)
 bass.output.volume=effectiveVolume(mix,'bass',null)
 drums.output.volume=effectiveVolume(mix,'drums',null)
 return {lead,chords,bass,drums}
}
async function renderArrangementWav(arrangement:Arrangement, mix:MixSettings, solo:Role|null):Promise<Blob> {
 const {renderOffline}=await import('smplr')
 const result=await renderOffline(async context=>{
  const instruments=await createInstruments(context,mix)
  instruments.lead.output.volume=effectiveVolume(mix,'lead',solo)
  instruments.chords.output.volume=effectiveVolume(mix,'chords',solo)
  instruments.bass.output.volume=effectiveVolume(mix,'bass',solo)
  instruments.drums.output.volume=effectiveVolume(mix,'drums',solo)
  for(const track of arrangement.tracks){
   if(track.role==='lead')scheduleTrack(instruments.lead,track,.08)
   if(track.role==='chords')scheduleTrack(instruments.chords,track,.08)
   if(track.role==='bass')scheduleTrack(instruments.bass,track,.08)
   if(track.role==='drums')scheduleDrums(instruments.drums,track,.08)
  }
 },{duration:arrangement.durationSeconds+1.5,sampleRate:44100,channels:2})
 return result.toWav16()
}
type Props={arrangement:Arrangement;savedId:string}
export default function ArrangementStudio({arrangement,savedId}:Props){
 const [playing,setPlaying]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState('')
 const [mix,setMix]=useState<MixSettings>(()=>structuredClone(DEFAULT_MIX))
 const [solo,setSolo]=useState<Role|null>(null)
 const [mixLoading,setMixLoading]=useState(true)
 const [mixSaving,setMixSaving]=useState(false)
 const contextRef=useRef<AudioContext|null>(null)
 const instrumentsRef=useRef<Awaited<ReturnType<typeof createInstruments>>|null>(null)
 const timerRef=useRef<number|undefined>(undefined)
 useEffect(()=>{
  let cancelled=false
  async function loadMix(){
   if(!supabase){setMixLoading(false);return}
   const {data:{user}}=await supabase.auth.getUser()
   if(!user){setMixLoading(false);return}
   const {data,error}=await supabase.from('instrumental_arrangements').select('mix_settings').eq('id',savedId).eq('user_id',user.id).maybeSingle()
   if(!cancelled){
    if(error)setStatus('Could not load saved mixer settings: '+error.message)
    else if(data?.mix_settings && Object.keys(data.mix_settings).length){
     const stored=data.mix_settings as StoredMixSettings
     setMix(current=>({...current,...Object.fromEntries((['lead','chords','bass','drums'] as Role[]).map(role=>[role,{...current[role],...(stored[role]||{})}]))} as MixSettings))
     if(stored.solo===null||(['lead','chords','bass','drums'] as Role[]).includes(stored.solo as Role))setSolo(stored.solo??null)
    }
    setMixLoading(false)
   }
  }
  void loadMix()
  return ()=>{cancelled=true}
 },[savedId])
 async function saveMix(){
  if(!supabase){setStatus('Supabase is not configured.');return}
  setMixSaving(true);setStatus('Saving mixer settings…')
  try{
   const {data:{user},error:userError}=await supabase.auth.getUser()
   if(userError||!user)throw userError||new Error('Sign in to save mixer settings.')
   const {data,error}=await supabase.from('instrumental_arrangements').update({mix_settings:{...mix,solo},updated_at:new Date().toISOString()}).eq('id',savedId).eq('user_id',user.id).select('id').maybeSingle()
   if(error)throw error
   if(!data)throw new Error('Arrangement not found or you no longer have access to it.')
   setStatus('Mixer settings saved to this arrangement.')
  }catch(error){setStatus(error instanceof Error?error.message:'Could not save mixer settings.')}
  finally{setMixSaving(false)}
 }
 function updateTrack(role:Role,patch:Partial<MixTrack>){
  setMix(current=>({...current,[role]:{...current[role],...patch}}))
  stop()
 }
 function stop(){
  if(timerRef.current)window.clearTimeout(timerRef.current)
  const loaded=instrumentsRef.current
  loaded?.lead.stop();loaded?.chords.stop();loaded?.bass.stop();loaded?.drums.stop()
  setPlaying(false)
 }
 async function play(){
  stop();setBusy(true);setStatus('Loading sampled instruments…')
  try{
   const context=contextRef.current??new window.AudioContext()
   contextRef.current=context
   if(context.state==='suspended')await context.resume()
   const loaded=await createInstruments(context,mix)
   loaded.lead.output.volume=effectiveVolume(mix,'lead',solo)
   loaded.chords.output.volume=effectiveVolume(mix,'chords',solo)
   loaded.bass.output.volume=effectiveVolume(mix,'bass',solo)
   loaded.drums.output.volume=effectiveVolume(mix,'drums',solo)
   instrumentsRef.current=loaded
   const startAt=context.currentTime+.15
   for(const track of arrangement.tracks){
    if(track.role==='lead')scheduleTrack(loaded.lead,track,startAt)
    if(track.role==='chords')scheduleTrack(loaded.chords,track,startAt)
    if(track.role==='bass')scheduleTrack(loaded.bass,track,startAt)
    if(track.role==='drums')scheduleDrums(loaded.drums,track,startAt)
   }
   setPlaying(true);setStatus('Playing with current mixer settings')
   timerRef.current=window.setTimeout(()=>{stop();setStatus('Preview finished')},(arrangement.durationSeconds+1)*1000)
  }catch(error){setStatus(error instanceof Error?error.message:'Could not load samples. Check your internet connection and try again.')}
  finally{setBusy(false)}
 }
 async function exportWav(){
  setBusy(true);setStatus('Applying mixer settings and rendering WAV…')
  try{const wav=await renderArrangementWav(arrangement,mix,solo);downloadBlob(wav,'voc-engine-mix.wav');setStatus('WAV render complete · 16-bit stereo · 44.1 kHz')}
  catch(error){setStatus(error instanceof Error?error.message:'WAV rendering failed. Please try again.')}
  finally{setBusy(false)}
 }
 useEffect(()=>()=>{if(timerRef.current)window.clearTimeout(timerRef.current);const loaded=instrumentsRef.current;loaded?.lead.stop();loaded?.chords.stop();loaded?.bass.stop();loaded?.drums.stop();void contextRef.current?.close()},[])
 return <section className="panel arrangement-panel">
  <div className="panel-heading"><div className="step">05</div><div><h2>Instrumental arrangement</h2><p>Sampled instruments · melody-led MIDI arrangement</p></div><span className="required">SAVED</span></div>
  <div className="arrangement-stats"><div><small>TEMPO</small><b>{arrangement.tempoBpm} BPM</b></div><div><small>KEY ESTIMATE</small><b>{arrangement.keySignature}</b></div><div><small>LENGTH</small><b>{arrangement.durationSeconds.toFixed(1)}s</b></div><div><small>TRACKS</small><b>{arrangement.tracks.length}</b></div></div>
  <div className="chord-row"><small>CHORD PROGRESSION</small><div>{arrangement.chords.map((chord,i)=><span key={i}>{chord.symbol}</span>)}</div></div>
  <div className="section-timeline"><div className="section-timeline-heading"><b>SONG STRUCTURE</b><small>Generated section map · relative energy</small></div><div className="section-timeline-track">{(arrangement.sections ?? []).map((section,i)=><div className={'section-segment section-'+section.name.toLowerCase()} key={i} style={{flexGrow:section.duration}}><b>{section.name}</b><small>Bars {section.startBar}–{section.endBar}</small><span><i style={{width:(section.energy*100)+'%'}}/></span></div>)}</div></div>
  <div className="arrangement-tracks">{arrangement.tracks.map(track=><div className="arrangement-track" key={track.role}><span className={'track-dot '+track.role}/><div><b>{track.name}</b><small>{track.notes.length} MIDI events · {track.role==='lead'?'Original reviewed melody':track.role==='drums'?'TR-808 drum samples':'Sampled accompaniment'}</small></div></div>)}</div>
  <div className="mixer-heading"><div><h3>VOC Mixer</h3><p>Shape each part before exporting your instrumental</p></div><div className="mixer-heading-actions"><button className="generate-btn" type="button" onClick={()=>{setMix(structuredClone(DEFAULT_MIX));setSolo(null);stop()}}>Reset mixer</button><button className="generate-btn" type="button" onClick={saveMix} disabled={mixSaving||mixLoading}>{mixSaving?'Saving…':'Save mixer settings'}</button></div></div>
  {mixLoading&&<p className="pipeline-note">Loading saved mixer settings…</p>}
  <div className="voc-mixer">{(['lead','chords','bass','drums'] as Role[]).map(role=>{
   const track=mix[role],name=role==='lead'?'Lead melody':role==='chords'?'Chords':role==='bass'?'Bass':'Drums'
   return <div className="mixer-channel" key={role}>
    <div className="mixer-channel-top"><div><b>{name}</b><small>{role==='drums'?'TR-808 kit':INSTRUMENTS[role].find(item=>item.value===track.instrument)?.label}</small></div><button type="button" className={'mixer-toggle'+(track.muted?' active':'')} onClick={()=>updateTrack(role,{muted:!track.muted})}>{track.muted?'Muted':'Mute'}</button><button type="button" className={'mixer-toggle'+(solo===role?' active':'')} onClick={()=>{setSolo(current=>current===role?null:role);stop()}}>{solo===role?'Solo on':'Solo'}</button></div>
    {role!=='drums'&&<label className="mixer-instrument">Instrument<select value={track.instrument} onChange={event=>updateTrack(role,{instrument:event.target.value})}>{INSTRUMENTS[role].map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>}
    <label className="mixer-volume"><span>Volume <b>{track.volume}%</b></span><input type="range" min="0" max="100" value={track.volume} onChange={event=>updateTrack(role,{volume:Number(event.target.value)})}/></label>
   </div>
  })}</div>
  <div className="bottom-actions arrangement-actions">
   <button className="generate-btn" onClick={playing?stop:play} disabled={busy}>{busy?<LoaderCircle size={15} className="spin"/>:playing?<Square size={15}/>:<Play size={15}/>} {busy?'Preparing…':playing?'Stop preview':'Play mixer preview'}</button>
   <button className="generate-btn" onClick={exportWav} disabled={busy}><Volume2 size={15}/> Render mixed WAV</button>
   <button className="generate-btn" onClick={()=>downloadBlob(arrangementToMidi(arrangement),'voc-engine-arrangement.mid')} disabled={busy}><Download size={15}/> Export MIDI</button>
   <button className="generate-btn" onClick={()=>downloadBlob(arrangementToJson(arrangement),'voc-engine-arrangement.json')} disabled={busy}><FileJson size={15}/> Export JSON</button>
  </div>
  {status&&<p className="pipeline-note" role="status">{status}</p>}
  <p className="pipeline-note">Saved arrangement: <code>{savedId}</code>. Mixer controls apply to sampled preview and WAV export. MIDI and JSON remain the source arrangement exports. Sample assets load from external hosts, so an internet connection is required. This is a sample-based MIDI render, not yet the final AI beat-generation engine.</p>
 </section>
}
