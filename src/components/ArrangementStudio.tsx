import { useEffect, useRef, useState } from 'react'
import { Download, FileJson, Music2, Play, Square } from 'lucide-react'
import { arrangementToJson, arrangementToMidi, type Arrangement } from '../lib/arrangement'

type Props={arrangement:Arrangement;savedId:string;saving?:boolean}
export default function ArrangementStudio({arrangement,savedId,saving=false}:Props){
 const [playing,setPlaying]=useState(false)
 const contextRef=useRef<AudioContext|null>(null)
 const nodesRef=useRef<OscillatorNode[]>([])
 const timerRef=useRef<number|undefined>(undefined)
 function stop(){nodesRef.current.forEach(node=>{try{node.stop()}catch{}});nodesRef.current=[];if(timerRef.current)window.clearTimeout(timerRef.current);setPlaying(false)}
 async function play(){
  stop()
  const Ctx=window.AudioContext
  const ctx=contextRef.current??new Ctx()
  contextRef.current=ctx
  if(ctx.state==='suspended')await ctx.resume()
  const start=ctx.currentTime+.12
  for(const track of arrangement.tracks){
   for(const note of track.notes){
    const osc=ctx.createOscillator(),gain=ctx.createGain()
    osc.type=track.role==='bass'?'sawtooth':track.role==='lead'?'triangle':track.role==='drums'?'square':'sine'
    osc.frequency.value=track.role==='drums'?(note.pitch===36?78:note.pitch===38?180:note.pitch===70?850:520):440*Math.pow(2,(note.pitch-69)/12)
    const at=start+note.start, duration=Math.min(note.duration,2)
    const volume=(note.velocity/127)*(track.role==='drums'?.07:track.role==='bass'?.055:.035)
    gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),at+.012);gain.gain.setValueAtTime(Math.max(.0002,volume),at+Math.max(.02,duration-.025));gain.gain.exponentialRampToValueAtTime(.0001,at+duration)
    osc.connect(gain);gain.connect(ctx.destination);osc.start(at);osc.stop(at+duration+.03);nodesRef.current.push(osc)
   }
  }
  setPlaying(true)
  timerRef.current=window.setTimeout(()=>{nodesRef.current=[];setPlaying(false)},(arrangement.durationSeconds+.5)*1000)
 }
 useEffect(()=>()=>{stop();void contextRef.current?.close()},[])
 function download(blob:Blob,name:string){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}
 return <section className="panel arrangement-panel">
  <div className="panel-heading"><div className="step">05</div><div><h2>Instrumental arrangement</h2><p>Melody-led accompaniment · MIDI arrangement draft</p></div><span className="required">SAVED</span></div>
  <div className="arrangement-stats"><div><small>TEMPO</small><b>{arrangement.tempoBpm} BPM</b></div><div><small>KEY ESTIMATE</small><b>{arrangement.keySignature}</b></div><div><small>LENGTH</small><b>{arrangement.durationSeconds.toFixed(1)}s</b></div><div><small>TRACKS</small><b>{arrangement.tracks.length}</b></div></div>
  <div className="chord-row"><small>CHORD PROGRESSION</small><div>{arrangement.chords.map((chord,i)=><span key={i}>{chord.symbol}</span>)}</div></div>
  <div className="arrangement-tracks">{arrangement.tracks.map(track=><div className="arrangement-track" key={track.role}><span className={'track-dot '+track.role}/><div><b>{track.name}</b><small>{track.notes.length} MIDI events · {track.role==='lead'?'Original reviewed melody':track.role==='drums'?'Percussion pattern':'Generated accompaniment'}</small></div></div>)}</div>
  <div className="bottom-actions arrangement-actions"><button className="generate-btn" onClick={playing?stop:play}>{playing?<Square size={15}/>:<Play size={15}/>} {playing?'Stop preview':'Play arrangement preview'}</button><button className="generate-btn" onClick={()=>download(arrangementToMidi(arrangement),'voc-engine-arrangement.mid')}><Download size={15}/> Export MIDI</button><button className="generate-btn" onClick={()=>download(arrangementToJson(arrangement),'voc-engine-arrangement.json')}><FileJson size={15}/> Export JSON</button></div>
  <p className="pipeline-note">Saved arrangement: <code>{savedId}</code>. The lead notes are carried into their own MIDI track. Preview uses simple browser synthesised tones; export the MIDI to a music workstation for instrument sounds and further editing. This is not a rendered or AI-generated audio beat.</p>
 </section>
}
