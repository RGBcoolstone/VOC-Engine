import { useEffect, useRef, useState } from 'react'
import { Download, FileJson, LoaderCircle, Play, Square, Volume2 } from 'lucide-react'
import { arrangementToJson, arrangementToMidi, type Arrangement, type ArrangementTrack } from '../lib/arrangement'

type SampleInstrument = { ready: Promise<void>; output: { volume: number }; start(options: { note: number | string; time?: number; duration?: number; velocity?: number }): unknown; stop(): void }
type DrumKit = SampleInstrument

function drumSample(pitch:number):string {
  if (pitch === 36) return 'kick'
  if (pitch === 38 || pitch === 39) return 'snare'
  if (pitch === 46 || pitch === 70) return 'open-hat'
  return 'closed-hat'
}
function scheduleTrack(instrument:SampleInstrument, track:ArrangementTrack, startAt:number, gain:number) {
  for (const note of track.notes) instrument.start({note:note.pitch,time:startAt+note.start,duration:note.duration,velocity:Math.round(note.velocity*gain)})
}
function scheduleDrums(kit:DrumKit, track:ArrangementTrack, startAt:number) {
  for (const note of track.notes) kit.start({note:drumSample(note.pitch),time:startAt+note.start,velocity:note.velocity})
}
function downloadBlob(blob:Blob, filename:string) {
  const url=URL.createObjectURL(blob),anchor=document.createElement('a')
  anchor.href=url;anchor.download=filename;anchor.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),1500)
}
async function renderArrangementWav(arrangement:Arrangement):Promise<Blob> {
  const {Soundfont,DrumMachine,renderOffline}=await import('smplr')
  const result=await renderOffline(async context=>{
    const lead=Soundfont(context,{instrument:'music_box',kit:'FluidR3_GM'})
    const chords=Soundfont(context,{instrument:'pad_2_warm',kit:'FluidR3_GM'})
    const bass=Soundfont(context,{instrument:'synth_bass_1',kit:'FluidR3_GM'})
    const drums=DrumMachine(context,{instrument:'TR-808'})
    await Promise.all([lead.ready,chords.ready,bass.ready,drums.ready])
    lead.output.volume=94;chords.output.volume=66;bass.output.volume=88;drums.output.volume=90
    for(const track of arrangement.tracks){
      if(track.role==='lead')scheduleTrack(lead,track,.08,1)
      if(track.role==='chords')scheduleTrack(chords,track,.08,.78)
      if(track.role==='bass')scheduleTrack(bass,track,.08,.9)
      if(track.role==='drums')scheduleDrums(drums,track,.08)
    }
  },{duration:arrangement.durationSeconds+1.5,sampleRate:44100,channels:2})
  return result.toWav16()
}
type Props={arrangement:Arrangement;savedId:string}
export default function ArrangementStudio({arrangement,savedId}:Props){
 const [playing,setPlaying]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState('')
 const contextRef=useRef<AudioContext|null>(null)
 const instrumentsRef=useRef<{lead:SampleInstrument;chords:SampleInstrument;bass:SampleInstrument;drums:DrumKit}|null>(null)
 const timerRef=useRef<number|undefined>(undefined)
 function stop(){
  if(timerRef.current)window.clearTimeout(timerRef.current)
  const loaded=instrumentsRef.current
  loaded?.lead.stop();loaded?.chords.stop();loaded?.bass.stop();loaded?.drums.stop()
  setPlaying(false);setStatus('')
 }
 async function loadInstruments(context:AudioContext){
  const {Soundfont,DrumMachine}=await import('smplr')
  const lead=Soundfont(context,{instrument:'music_box',kit:'FluidR3_GM'})
  const chords=Soundfont(context,{instrument:'pad_2_warm',kit:'FluidR3_GM'})
  const bass=Soundfont(context,{instrument:'synth_bass_1',kit:'FluidR3_GM'})
  const drums=DrumMachine(context,{instrument:'TR-808'})
  await Promise.all([lead.ready,chords.ready,bass.ready,drums.ready])
  lead.output.volume=94;chords.output.volume=66;bass.output.volume=88;drums.output.volume=90
  return {lead,chords,bass,drums}
 }
 async function play(){
  stop();setBusy(true);setStatus('Loading sampled instruments…')
  try{
   const context=contextRef.current??new window.AudioContext()
   contextRef.current=context
   if(context.state==='suspended')await context.resume()
   const loaded=instrumentsRef.current??await loadInstruments(context)
   instrumentsRef.current=loaded
   const startAt=context.currentTime+.15
   for(const track of arrangement.tracks){
    if(track.role==='lead')scheduleTrack(loaded.lead,track,startAt,1)
    if(track.role==='chords')scheduleTrack(loaded.chords,track,startAt,.78)
    if(track.role==='bass')scheduleTrack(loaded.bass,track,startAt,.9)
    if(track.role==='drums')scheduleDrums(loaded.drums,track,startAt)
   }
   setPlaying(true);setStatus('Playing sampled instruments')
   timerRef.current=window.setTimeout(stop,(arrangement.durationSeconds+1)*1000)
  }catch(error){setStatus(error instanceof Error?error.message:'Could not load samples. Check your internet connection and try again.')}
  finally{setBusy(false)}
 }
 async function exportWav(){
  setBusy(true);setStatus('Loading samples and rendering WAV…')
  try{const wav=await renderArrangementWav(arrangement);downloadBlob(wav,'voc-engine-instrumental.wav');setStatus('WAV render complete · 16-bit stereo · 44.1 kHz')}
  catch(error){setStatus(error instanceof Error?error.message:'WAV rendering failed. Please try again.')}
  finally{setBusy(false)}
 }
 useEffect(()=>()=>{if(timerRef.current)window.clearTimeout(timerRef.current);const loaded=instrumentsRef.current;loaded?.lead.stop();loaded?.chords.stop();loaded?.bass.stop();loaded?.drums.stop();void contextRef.current?.close()},[])
 return <section className="panel arrangement-panel">
  <div className="panel-heading"><div className="step">05</div><div><h2>Instrumental arrangement</h2><p>Sampled instruments · melody-led MIDI arrangement</p></div><span className="required">SAVED</span></div>
  <div className="arrangement-stats"><div><small>TEMPO</small><b>{arrangement.tempoBpm} BPM</b></div><div><small>KEY ESTIMATE</small><b>{arrangement.keySignature}</b></div><div><small>LENGTH</small><b>{arrangement.durationSeconds.toFixed(1)}s</b></div><div><small>TRACKS</small><b>{arrangement.tracks.length}</b></div></div>
  <div className="chord-row"><small>CHORD PROGRESSION</small><div>{arrangement.chords.map((chord,i)=><span key={i}>{chord.symbol}</span>)}</div></div>
  <div className="arrangement-tracks">{arrangement.tracks.map(track=><div className="arrangement-track" key={track.role}><span className={'track-dot '+track.role}/><div><b>{track.name}</b><small>{track.notes.length} MIDI events · {track.role==='lead'?'Original reviewed melody':track.role==='drums'?'TR-808 drum samples':'Sampled accompaniment'}</small></div></div>)}</div>
  <div className="bottom-actions arrangement-actions">
   <button className="generate-btn" onClick={playing?stop:play} disabled={busy}>{busy?<LoaderCircle size={15} className="spin"/>:playing?<Square size={15}/>:<Play size={15}/>} {busy?'Preparing…':playing?'Stop preview':'Play sampled preview'}</button>
   <button className="generate-btn" onClick={exportWav} disabled={busy}><Volume2 size={15}/> Render WAV</button>
   <button className="generate-btn" onClick={()=>downloadBlob(arrangementToMidi(arrangement),'voc-engine-arrangement.mid')} disabled={busy}><Download size={15}/> Export MIDI</button>
   <button className="generate-btn" onClick={()=>downloadBlob(arrangementToJson(arrangement),'voc-engine-arrangement.json')} disabled={busy}><FileJson size={15}/> Export JSON</button>
  </div>
  {status&&<p className="pipeline-note" role="status">{status}</p>}
  <p className="pipeline-note">Saved arrangement: <code>{savedId}</code>. The lead track uses the reviewed melody notes. Preview and WAV export use sampled soundfont instruments and a sampled TR-808 kit. Samples load from external sample hosts, so an internet connection is required. This is a sample-based MIDI render, not yet the final AI beat-generation engine.</p>
 </section>
}
