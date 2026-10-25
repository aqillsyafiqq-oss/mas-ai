import { useEffect, useState } from 'react';
import { Activity, BookOpen, Brain, CalendarCheck, FileText, Target, TrendingUp } from 'lucide-react';
import { list } from '../lib/api';
import { useApp } from '../lib/context';
import type { CardData, Entity, EntityKind, Named, SessionData } from '../lib/types';
import './planning.css';

interface Review {reviewedAt:string;rating:string}
interface Attempt {title:string;finishedAt:string;score:number|null;correct:number;total:number;topics:Record<string,{correct:number;total:number}>}
interface Lite {id:string;parentId:string|null;title:string;createdAt:string;updatedAt:string}
interface ActivityItem {id:string;title:string;detail:string;at:string}
interface Statistics {notebooks:Lite[];notes:Lite[];sections:Lite[];subjects:Lite[];sessions:Entity<SessionData>[];cards:Entity<CardData>[];reviews:Entity<Review>[];attempts:Entity<Attempt>[]}

async function collect<T,U>(kind:EntityKind,projection:(entry:Entity<T>)=>U):Promise<U[]> {
  const results:U[]=[];
  for(let offset=0;;offset+=500){const page=await list<T>(kind,{offset,limit:500});results.push(...page.map(projection));if(page.length<500)return results;}
}
const named=(entry:Entity<Named>):Lite=>({id:entry.id,parentId:entry.parentId,title:entry.data.title,createdAt:entry.createdAt,updatedAt:entry.updatedAt});
const identity=<T,>(entry:T)=>entry;
const percent=(correct:number,total:number)=>total?Math.round(correct/total*100):null;

export default function Stats(){
  const {notify,navigate,refreshKey}=useApp();
  const [stats,setStats]=useState<Statistics|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    let alive=true;
    Promise.all([collect<Named,Lite>('notebooks',named),collect<Named,Lite>('notes',named),collect<Named,Lite>('sections',named),collect<Named,Lite>('subjects',named),collect<SessionData,Entity<SessionData>>('sessions',identity),collect<CardData,Entity<CardData>>('cards',identity),collect<Review,Entity<Review>>('reviews',identity),collect<Attempt,Entity<Attempt>>('attempts',identity)])
      .then(([notebooks,notes,sections,subjects,sessions,cards,reviews,attempts])=>{if(alive)setStats({notebooks,notes,sections,subjects,sessions,cards,reviews,attempts});})
      .catch(reason=>{if(alive){setError(String(reason));notify(String(reason),'error');}});
    return()=>{alive=false;};
  },[refreshKey,notify]);
  if(error)return <div className="panel" role="alert"><h1>Statistik belum dapat dimuat</h1><p>{error}</p></div>;
  if(!stats)return <div className="panel" role="status">Menghitung aktivitas belajar lokal…</div>;
  const now=Date.now();
  const due=stats.cards.filter(c=>Date.parse(c.data.due)<=now).length;
  const upcoming=stats.cards.filter(c=>Date.parse(c.data.due)>now&&Date.parse(c.data.due)<=now+7*86400000).length;
  const completed=stats.sessions.filter(s=>s.data.completed&&s.data.type==='belajar');
  const minutes=completed.reduce((total,s)=>total+Math.max(0,(Date.parse(s.data.end)-Date.parse(s.data.start))/60000),0);
  const scored=stats.attempts.filter(a=>typeof a.data.score==='number'&&Number.isFinite(a.data.score));
  const average=scored.length?Math.round(scored.reduce((sum,a)=>sum+a.data.score!,0)/scored.length):null;
  const topics=new Map<string,{correct:number;total:number}>();
  for(const attempt of stats.attempts)for(const [topic,value] of Object.entries(attempt.data.topics||{})){if(!Number.isFinite(value.correct)||!Number.isFinite(value.total)||value.total<1)continue;const prior=topics.get(topic)||{correct:0,total:0};topics.set(topic,{correct:prior.correct+value.correct,total:prior.total+value.total});}
  const sortedTopics=[...topics.entries()].sort((a,b)=>a[1].correct/a[1].total-b[1].correct/b[1].total);
  const activity:ActivityItem[]=[...stats.notes.map(n=>({id:`note-${n.id}`,title:n.title,detail:'Catatan diperbarui',at:n.updatedAt})),...stats.reviews.map(r=>({id:`review-${r.id}`,title:'Flashcard diulang',detail:`Penilaian: ${r.data.rating}`,at:r.data.reviewedAt||r.createdAt})),...stats.attempts.map(a=>({id:`attempt-${a.id}`,title:a.data.title||'Latihan soal selesai',detail:a.data.score===null?'Latihan esai':`Nilai pilihan ganda: ${a.data.score}%`,at:a.data.finishedAt||a.createdAt})),...completed.map(s=>({id:`session-${s.id}`,title:s.data.title,detail:'Sesi ditandai selesai',at:s.updatedAt}))].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,10);
  const sectionToNotebook=new Map(stats.sections.map(s=>[s.id,s.parentId]));
  const notebookToSubject=new Map(stats.notebooks.map(n=>[n.id,n.parentId]));
  const hasActivity=stats.notes.length+stats.reviews.length+stats.attempts.length+stats.sessions.length>0;
  return <div className="stack">
    <header className="page-header"><div><span className="eyebrow">KENALI PROSES BELAJARMU</span><h1>Statistik</h1><p className="muted">Progres dari aktivitas yang benar-benar tersimpan di perangkat.</p></div><TrendingUp size={30}/></header>
    <div className="stats-cards">
      <section className="panel stats-card"><CalendarCheck size={22}/><strong>{completed.length}</strong><p>Sesi belajar selesai</p><small className="muted">{stats.sessions.filter(s=>s.data.type==='belajar').length} sesi dijadwalkan · {Math.round(minutes)} menit direncanakan</small></section>
      <section className="panel stats-card"><BookOpen size={22}/><strong>{stats.notebooks.length}</strong><p>Notebook</p><small className="muted">{stats.notes.length} catatan · {stats.subjects.length} mata kuliah</small></section>
      <section className="panel stats-card"><Brain size={22}/><strong>{stats.reviews.length}</strong><p>Ulasan flashcard</p><small className="muted">{due} jatuh tempo · {upcoming} dalam 7 hari mendatang</small></section>
      <section className="panel stats-card"><Target size={22}/><strong>{average===null?'—':`${average}%`}</strong><p>Rata-rata latihan pilihan ganda</p><small className="muted">{scored.length} percobaan bernilai · {stats.attempts.length} percobaan total</small></section>
    </div>
    {!hasActivity&&<section className="panel empty"><Activity size={36}/><h2>Perjalanan belajar Anda dimulai di sini</h2><p>Statistik akan terisi setelah Anda mencatat, mengulas kartu, atau menyelesaikan latihan.</p><button className="button primary" onClick={()=>navigate('notebooks')}>Buat catatan pertama</button></section>}
    <div className="grid-2">
      <section className="panel"><h2>Topik yang perlu perhatian</h2><p className="muted">Dihitung dari kunci jawaban pilihan ganda. Hasil esai AI tidak dimasukkan.</p>{sortedTopics.length===0?<p className="empty">Belum ada hasil latihan per topik.</p>:<div className="stats-scroll"><table className="stats-table"><thead><tr><th>Topik</th><th>Benar</th><th>Akurasi</th></tr></thead><tbody>{sortedTopics.map(([topic,result])=>{const score=percent(result.correct,result.total)!;return <tr key={topic}><td>{topic||'Umum'}{score<60&&<span className="badge" style={{marginLeft:8}}>Ulangi</span>}</td><td>{result.correct}/{result.total}</td><td><div className="topic-score"><progress value={score} max={100} aria-label={`Akurasi ${topic}`}/><span>{score}%</span></div></td></tr>;})}</tbody></table></div>}</section>
      <section className="panel"><h2>Aktivitas terbaru</h2>{activity.length===0?<p className="empty">Belum ada aktivitas belajar.</p>:<ul className="activity-list">{activity.map(item=><li key={item.id}><FileText size={17}/><div className="activity-copy"><p>{item.title}</p><small className="muted">{item.detail}</small><br/><time dateTime={item.at}>{new Date(item.at).toLocaleString('id-ID',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</time></div></li>)}</ul>}</section>
    </div>
    <section className="panel"><h2>Aktivitas per mata kuliah</h2><p className="muted">Menunjukkan organisasi catatan dan sesi belajar; jumlah catatan bukan ukuran penguasaan materi.</p>{stats.subjects.length===0?<p className="empty">Tambahkan mata kuliah di Notebook untuk melihat rinciannya.</p>:<div className="stats-scroll"><table className="stats-table"><thead><tr><th>Mata kuliah</th><th>Notebook</th><th>Catatan</th><th>Sesi selesai</th></tr></thead><tbody>{stats.subjects.map(subject=><tr key={subject.id}><td>{subject.title}</td><td>{stats.notebooks.filter(n=>n.parentId===subject.id).length}</td><td>{stats.notes.filter(n=>n.parentId&&notebookToSubject.get(sectionToNotebook.get(n.parentId)||'')===subject.id).length}</td><td>{completed.filter(s=>s.data.subjectId===subject.id).length}</td></tr>)}</tbody></table></div>}</section>
    {stats.attempts.length>0&&<section className="panel"><h2>Riwayat latihan terakhir</h2><div className="stats-scroll"><table className="stats-table"><thead><tr><th>Latihan</th><th>Tanggal</th><th>Benar</th><th>Nilai PG</th></tr></thead><tbody>{stats.attempts.slice().sort((a,b)=>(b.data.finishedAt||b.createdAt).localeCompare(a.data.finishedAt||a.createdAt)).slice(0,10).map(a=><tr key={a.id}><td>{a.data.title||'Latihan'}</td><td>{new Date(a.data.finishedAt||a.createdAt).toLocaleDateString('id-ID')}</td><td>{a.data.correct}/{a.data.total}</td><td>{a.data.score===null?'Esai, tanpa nilai otomatis':`${a.data.score}%`}</td></tr>)}</tbody></table></div></section>}
  </div>;
}
