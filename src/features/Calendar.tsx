import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Plus } from 'lucide-react';
import { all, put, remove } from '../lib/api';
import { useLearningGuard } from '../lib/useLearningGuard';
import { useApp } from '../lib/context';
import { localDateKey, localDateTimeToIso, localDateTimeValue, monthCells } from '../lib/maps';
import type { CardData, Entity, Named, SessionData } from '../lib/types';
import './planning.css';

const typeLabels: Record<SessionData['type'], string> = {belajar:'Sesi belajar',ujian:'Ujian',tenggat:'Tenggat pribadi',review:'Review flashcard'};
const shortTime = (iso:string)=>new Date(iso).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'});
function defaults(day:string): SessionData {
  return {title:'',start:`${day}T09:00`,end:`${day}T10:00`,type:'belajar',completed:false};
}

export default function Calendar() {
  const {notify,refresh,navigate}=useApp();
  const [month,setMonth]=useState(()=>{const now=new Date();return new Date(now.getFullYear(),now.getMonth(),1,12);});
  const [selected,setSelected]=useState(()=>localDateKey(new Date()));
  const [sessions,setSessions]=useState<Entity<SessionData>[]>([]);
  const [cards,setCards]=useState<Entity<CardData>[]>([]);
  const [subjects,setSubjects]=useState<Entity<Named>[]>([]);
  const [editing,setEditing]=useState<Entity<SessionData>|null>(null);
  const [form,setForm]=useState<SessionData>(()=>defaults(localDateKey(new Date())));
  const [formOpen,setFormOpen]=useState(false);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  useLearningGuard(formOpen,busy);
  const load=useCallback(async()=>{
    const [events,reviewCards,subjectList]=await Promise.all([all<SessionData>('sessions'),all<CardData>('cards'),all<Named>('subjects')]);
    setSessions(events);setCards(reviewCards);setSubjects(subjectList);
  },[]);
  useEffect(()=>{let alive=true;load().catch(error=>notify(String(error),'error')).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[load,notify]);
  const days=useMemo(()=>monthCells(month.getFullYear(),month.getMonth()),[month]);
  const byDate=useMemo(()=>{const result=new Map<string,Entity<SessionData>[]>();for(const s of sessions){const key=localDateKey(s.data.start);result.set(key,[...(result.get(key)||[]),s]);}return result;},[sessions]);
  const daySessions=(byDate.get(selected)||[]).slice().sort((a,b)=>a.data.start.localeCompare(b.data.start));
  const today=localDateKey(new Date());
  const dueCards=cards.filter(c=>selected===today?localDateKey(c.data.due)<=today:localDateKey(c.data.due)===selected);
  const unfinished=sessions.filter(s=>!s.data.completed&&s.data.start>new Date().toISOString()).sort((a,b)=>a.data.start.localeCompare(b.data.start)).slice(0,5);
  function selectDay(day:Date){setSelected(localDateKey(day));if(!editing)setForm(defaults(localDateKey(day)));}
  function newEvent(){if(busy||(formOpen&&!window.confirm('Buang draf kegiatan dan mulai kegiatan baru?')))return;setEditing(null);setForm(defaults(selected));setFormOpen(true);}
  function editEvent(item:Entity<SessionData>){if(busy||(formOpen&&!window.confirm('Buang draf kegiatan dan buka kegiatan lain?')))return;setEditing(item);setForm({...item.data,start:localDateTimeValue(item.data.start),end:localDateTimeValue(item.data.end)});setFormOpen(true);}
  async function save(event:React.FormEvent){
    event.preventDefault();if(busy)return;setBusy(true);
    try{
      const start=localDateTimeToIso(form.start),end=localDateTimeToIso(form.end);
      if(end<start)throw new Error('Waktu selesai tidak boleh sebelum waktu mulai.');
      if(!form.title.trim())throw new Error('Judul kegiatan wajib diisi.');
      const data:SessionData={...form,title:form.title.trim(),start,end};
      if(!data.subjectId)delete data.subjectId;
      const saved=await put<SessionData>('sessions',data,editing?{id:editing.id,revision:editing.revision}:{});
      setSessions(items=>[saved,...items.filter(s=>s.id!==saved.id)]);setFormOpen(false);setEditing(null);setSelected(localDateKey(start));setMonth(new Date(new Date(start).getFullYear(),new Date(start).getMonth(),1,12));refresh();notify('Kegiatan belajar tersimpan.');
    }catch(error){notify(String(error),'error');}finally{setBusy(false);}
  }
  async function toggle(item:Entity<SessionData>){
    if(busy)return;setBusy(true);
    try{const saved=await put<SessionData>('sessions',{...item.data,completed:!item.data.completed},{id:item.id,revision:item.revision});setSessions(items=>items.map(s=>s.id===saved.id?saved:s));refresh();}
    catch(error){notify(String(error),'error');}finally{setBusy(false);}
  }
  async function deleteEvent(item:Entity<SessionData>){
    if(!window.confirm(`Hapus kegiatan “${item.data.title}”?`))return;setBusy(true);
    try{await remove('sessions',item.id);setSessions(items=>items.filter(s=>s.id!==item.id));if(editing?.id===item.id){setFormOpen(false);setEditing(null);}refresh();}
    catch(error){notify(String(error),'error');}finally{setBusy(false);}
  }
  return <div className="stack">
    <header className="page-header"><div><span className="eyebrow">SATU LANGKAH SETIAP HARI</span><h1>Kalender Belajar</h1><p className="muted">Sisihkan waktu untuk memahami, berlatih, dan mengulang.</p></div><button className="button primary" onClick={newEvent}><Plus size={16}/> Jadwalkan belajar</button></header>
    {loading&&<p role="status">Memuat jadwal lokal…</p>}
    <div className="calendar-layout">
      <section className="panel">
        <div className="calendar-head"><h2>{month.toLocaleDateString('id-ID',{month:'long',year:'numeric'})}</h2><div className="toolbar"><button className="button" aria-label="Bulan sebelumnya" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()-1,1,12))}><ChevronLeft size={18}/></button><button className="button" onClick={()=>{const now=new Date();setMonth(new Date(now.getFullYear(),now.getMonth(),1,12));selectDay(now);}}>Hari ini</button><button className="button" aria-label="Bulan berikutnya" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()+1,1,12))}><ChevronRight size={18}/></button></div></div>
        <div className="calendar-grid" aria-label="Kalender bulanan">
          {['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map(day=><div className="calendar-weekday" key={day}>{day}</div>)}
          {days.map(day=>{const key=localDateKey(day),events=byDate.get(key)||[];return <button key={key} className={`calendar-day ${day.getMonth()!==month.getMonth()?'outside':''} ${key===selected?'selected':''} ${key===today?'today':''}`} aria-pressed={key===selected} aria-label={`${day.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'})}, ${events.length} kegiatan`} onClick={()=>selectDay(day)}><span>{day.getDate()}</span>{events.length>0&&<><span className="calendar-dots" aria-hidden="true">{events.slice(0,4).map(e=><i key={e.id} className={e.data.completed?'complete':''}/>)}</span><small>{events.length} kegiatan</small></>}</button>;})}
        </div>
        <p className="muted" style={{fontSize:12,marginTop:16}}>Waktu mengikuti zona waktu perangkat: {Intl.DateTimeFormat().resolvedOptions().timeZone}. Pengingat ditampilkan di dalam aplikasi.</p>
      </section>
      <aside className="stack">
        {formOpen?<form className="panel stack" onSubmit={save}>
          <h2>{editing?'Edit kegiatan':'Kegiatan baru'}</h2><label className="field">Judul<input required maxLength={200} value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Contoh: Latihan integral" autoFocus/></label>
          <label className="field">Jenis<select value={form.type} onChange={e=>setForm({...form,type:e.target.value as SessionData['type']})}>{Object.entries(typeLabels).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>
          <label className="field">Mulai<input type="datetime-local" required value={form.start} onChange={e=>setForm({...form,start:e.target.value})}/></label><label className="field">Selesai / batas waktu<input type="datetime-local" required value={form.end} onChange={e=>setForm({...form,end:e.target.value})}/></label>
          <label className="field">Mata kuliah<select value={form.subjectId||''} onChange={e=>setForm({...form,subjectId:e.target.value})}><option value="">Umum</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.data.title}</option>)}</select></label>
          <label className="checkbox-label"><input type="checkbox" checked={form.completed} onChange={e=>setForm({...form,completed:e.target.checked})}/> Sudah selesai</label><div className="toolbar"><button className="button primary" disabled={busy}>{busy?'Menyimpan…':'Simpan kegiatan'}</button><button type="button" className="button" onClick={()=>{setFormOpen(false);setEditing(null);}}>Batal</button></div>
        </form>:<section className="panel stack"><h2><CalendarDays size={20}/> {new Date(`${selected}T12:00`).toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long'})}</h2>
          {daySessions.length===0?<div className="empty"><p>Belum ada kegiatan pada hari ini.</p><button className="button" onClick={newEvent}>Tambahkan kegiatan</button></div>:daySessions.map(item=><article key={item.id} className={`session-card ${item.data.completed?'complete':''}`}><button className="button" aria-label={item.data.completed?'Tandai belum selesai':'Tandai selesai'} aria-pressed={item.data.completed} disabled={busy} onClick={()=>void toggle(item)}>{item.data.completed?<Check size={17}/>:<span style={{width:17,height:17,border:'1px solid currentColor',borderRadius:4}}/>}</button><div className="session-body"><span className="session-kind">{typeLabels[item.data.type]}</span><h3>{item.data.title}</h3><p className="muted"><Clock3 size={13}/> {shortTime(item.data.start)}–{shortTime(item.data.end)}</p>{item.data.subjectId&&<p className="muted">{subjects.find(s=>s.id===item.data.subjectId)?.data.title||'Mata kuliah dihapus'}</p>}<div className="session-actions"><button className="button" onClick={()=>editEvent(item)}>Edit</button><button className="button danger" disabled={busy} onClick={()=>void deleteEvent(item)}>Hapus</button></div></div></article>)}
          {dueCards.length>0&&<div className="panel"><span className="badge">Pengulangan terjadwal</span><h3>{dueCards.length} flashcard {selected===today?'jatuh tempo':'untuk diulang'}</h3><p className="muted">Jadwal berasal dari ulasan kartu Anda.</p><button className="button primary" onClick={()=>navigate('flashcards')}>Buka flashcards</button></div>}
        </section>}
        {unfinished.length>0&&<section className="panel"><h2>Berikutnya</h2><ul className="activity-list">{unfinished.map(item=><li key={item.id}><CalendarDays size={17}/><div className="activity-copy"><p>{item.data.title}</p><time dateTime={item.data.start}>{new Date(item.data.start).toLocaleString('id-ID',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</time></div></li>)}</ul></section>}
      </aside>
    </div>
  </div>;
}
