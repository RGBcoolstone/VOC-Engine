import { useRef, useState } from 'react'
import { AudioLines, ArrowUpRight, ChevronDown, CircleHelp, Clock3, Disc3, FileAudio2, Library, Mic, Radio, Settings2, Sparkles, Upload, WandSparkles, X } from 'lucide-react'

const genres = ['Trap', 'Hip-Hop', 'Afrobeats', 'R&B', 'Drill', 'Amapiano', 'Pop', 'Rock']
const moods = ['Dreamy', 'Dark', 'Energetic', 'Melancholic', 'Confident', 'Chill']

export default function App() {
  const [genre, setGenre] = useState('Trap')
  const [mood, setMood] = useState('Dark')
  const [file, setFile] = useState<File | null>(null)
  const [recording, setRecording] = useState(false)
  const [notice, setNotice] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  function chooseFile(next?: File) {
    if (!next) return
    if (!next.type.startsWith('audio/')) return setNotice('Please choose an audio file.')
    if (next.size > 20 * 1024 * 1024) return setNotice('The sample must be smaller than 20 MB.')
    setFile(next); setNotice('')
  }
  function requestGeneration() {
    setNotice('The studio interface is ready. Audio generation will become available after a melody-conditioned model is connected.')
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#"><span className="brand-mark"><AudioLines size={21}/></span><span>VOC<span className="brand-accent">.</span>ENGINE</span></a>
      <div className="side-label">WORKSPACE</div>
      <a className="nav-item active"><WandSparkles size={17}/> Create <span className="nav-dot"/></a>
      <a className="nav-item" onClick={() => setNotice('Your saved projects will appear here once accounts and project storage are connected.')}><Library size={17}/> My Library</a>
      <a className="nav-item" onClick={() => setNotice('Explore will arrive in a future release.')}><Radio size={17}/> Explore <span className="soon">SOON</span></a>
      <div className="side-bottom">
        <div className="upgrade-card"><div className="upgrade-icon"><Sparkles size={16}/></div><b>Make something<br/>that sounds like you.</b><p>Your melody is the starting point.</p><div className="mini-wave">{Array.from({length:24},(_,i)=><i key={i} style={{height:`${8+(i*13)%25}px`}}/>)}</div></div>
        <a className="nav-item muted" onClick={() => setNotice('Help and documentation are being prepared.')}><CircleHelp size={17}/> Help centre</a>
        <a className="nav-item muted" onClick={() => setNotice('Settings will be available when accounts are added.')}><Settings2 size={17}/> Settings</a>
        <div className="profile"><div className="avatar">V</div><div><b>Artist workspace</b><small>Guest session</small></div><ChevronDown size={15}/></div>
      </div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <b>Create</b></div><div className="top-actions"><span className="status"><i/> STUDIO PREVIEW</span><button className="icon-btn" aria-label="Help"><CircleHelp size={18}/></button></div></header>
      <section className="content">
        <div className="intro"><div><div className="eyebrow"><span/> THE MELODY-INSPIRED STUDIO</div><h1>Your melody.<br/><em>Your sound.</em> Your beat.</h1><p>Start with a tune in your head. Build the instrumental around it.</p></div><div className="intro-art"><div className="orb orb-a"/><div className="orb orb-b"/><div className="art-core"><AudioLines size={42}/></div><div className="art-ring ring-one"/><div className="art-ring ring-two"/></div></div>
        <div className="studio-grid">
          <section className="panel">
            <div className="panel-heading"><div className="step">01</div><div><h2>Bring your melody</h2><p>Upload a sample or record an idea</p></div><span className="required">REQUIRED</span></div>
            <div className="upload-zone" onClick={() => fileRef.current?.click()} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();chooseFile(e.dataTransfer.files[0])}}>
              <input ref={fileRef} type="file" accept="audio/*" hidden onChange={e=>chooseFile(e.target.files?.[0])}/>
              {file ? <><div className="upload-icon success"><FileAudio2 size={23}/></div><b>{file.name}</b><small>{(file.size/1024/1024).toFixed(2)} MB · Ready as reference</small><button className="remove-file" onClick={e=>{e.stopPropagation();setFile(null)}}><X size={14}/> Remove</button></> : <><div className="upload-icon"><Upload size={22}/></div><b>Drop your audio sample here</b><small>or <span>browse files</span> from your device</small><div className="file-rules"><span>MP3</span><span>WAV</span><span>M4A</span><span>Up to 20 MB</span></div></>}
            </div>
            <div className="or-line"><span/> OR <span/></div>
            <button className={`record-btn ${recording?'recording':''}`} onClick={()=>{setRecording(!recording);setNotice(recording?'Recording mode stopped. Microphone capture will be connected in the next milestone.':'Microphone capture UI selected. Live recording will be connected in the next milestone.')}}><span className="record-dot"/>{recording?'Stop recording':'Record a melody'} <Mic size={16}/></button>
            <div className="hint"><Clock3 size={14}/> A short 10-second idea is a great place to start.</div>
          </section>
          <section className="panel">
            <div className="panel-heading"><div className="step">02</div><div><h2>Shape your sound</h2><p>Choose the direction of your instrumental</p></div></div>
            <div className="field"><label>GENRE / STYLE</label><div className="genre-grid">{genres.map(g=><button key={g} className={genre===g?'selected':''} onClick={()=>setGenre(g)}>{g}</button>)}</div></div>
            <div className="field"><label>MOOD / ENERGY</label><div className="mood-grid">{moods.map(m=><button key={m} className={mood===m?'selected':''} onClick={()=>setMood(m)}>{m}</button>)}</div></div>
            <div className="field"><label>YOUR DIRECTION <span className="optional">OPTIONAL</span></label><textarea placeholder="e.g. warm piano chords, deep 808s, crisp drums, spacious atmosphere..." rows={3}/></div>
            <div className="selection-summary"><span><Disc3 size={15}/> {genre}</span><span><Sparkles size={14}/> {mood}</span></div>
          </section>
        </div>
        <section className="bottom-panel"><div className="bottom-copy"><div className="step">03</div><div><h2>Ready when you are</h2><p>Your selected style will guide the instrumental arrangement.</p></div></div><button className="generate-btn" onClick={requestGeneration}>Prepare my beat <ArrowUpRight size={17}/></button></section>
        {notice && <div className="notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss"><X size={15}/></button></div>}
        <footer><span>VOC-ENGINE <i>●</i> BUILDING THE SOUND OF WHAT'S NEXT</span><span>YOUR MELODY IS THE BLUEPRINT.</span></footer>
      </section>
    </main>
  </div>
}
