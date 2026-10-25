import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen, BrainCircuit, CalendarDays, ChevronRight, FileText, FolderOpen, GraduationCap, House, Layers3, Menu, Network, PanelLeftClose, Settings2, ShieldCheck, Sparkles, X, ChartNoAxesCombined } from 'lucide-react';
import { AppContext } from './lib/context';
import type { Route } from './lib/context';
import { version } from '../package.json';
import { desktop } from './lib/api';
import Dashboard from './features/Dashboard';
const Notebooks=lazy(()=>import('./features/Notebooks'));
const Tutor=lazy(()=>import('./features/Ai'));
const Summaries=lazy(()=>import('./features/Ai').then(m=>({default:m.Summaries})));
const Flashcards=lazy(()=>import('./features/Flashcards'));
const Quizzes=lazy(()=>import('./features/Quizzes'));
const Mindmaps=lazy(()=>import('./features/Mindmaps'));
const Library=lazy(()=>import('./features/Library'));
const Calendar=lazy(()=>import('./features/Calendar'));
const Stats=lazy(()=>import('./features/Stats'));
const Settings=lazy(()=>import('./features/Settings'));
const nav=[
  {id:'dashboard',label:'Beranda',icon:House}, {id:'notebooks',label:'Notebook',icon:BookOpen},
  {id:'tutor',label:'AI Tutor',icon:Sparkles}, {id:'summaries',label:'Ringkasan',icon:FileText},
  {id:'mindmaps',label:'Mind Map',icon:Network}, {id:'flashcards',label:'Flashcards',icon:Layers3},
  {id:'quizzes',label:'Latihan Soal',icon:GraduationCap}, {id:'library',label:'Materi & Dokumen',icon:FolderOpen},
  {id:'calendar',label:'Kalender Belajar',icon:CalendarDays}, {id:'stats',label:'Statistik',icon:ChartNoAxesCombined},
  {id:'settings',label:'Pengaturan',icon:Settings2},
] as const;
class ErrorBoundary extends Component<{children:ReactNode},{error:string|null}>{
  state:{error:string|null}={error:null};
  static getDerivedStateFromError(error:Error){return {error:error.message};}
  render(){if(this.state.error)return <div className="panel empty" role="alert"><h2>Bagian ini belum dapat dibuka</h2><p>{this.state.error}</p><button onClick={()=>this.setState({error:null})}>Coba lagi</button></div>;return this.props.children;}
}
export default function App(){
  const [route,setRoute]=useState<Route>('dashboard');const [compact,setCompact]=useState(false);
  const [refreshKey,setRefreshKey]=useState(0);const [notices,setNotices]=useState<{id:number;text:string;type:string}[]>([]);
  const guard=useRef<(()=>Promise<void>)|null>(null);const navigating=useRef(false);
  const notify=useCallback((text:string,type='info')=>{setNotices(v=>[...v.slice(-3),{id:Date.now()+Math.random(),text,type}]);},[]);
  const navigate=useCallback((next:Route)=>{if(navigating.current)return;navigating.current=true;void (async()=>{try{await guard.current?.();setRoute(next);document.getElementById('main-content')?.focus();}catch(error){notify(error instanceof Error?error.message:'Perubahan belum tersimpan.','error');}finally{navigating.current=false;}})();},[notify]);
  const refresh=useCallback(()=>setRefreshKey(n=>n+1),[]);
  const setNavigationGuard=useCallback((fn:(()=>Promise<void>)|null)=>{guard.current=fn;},[]);
  const value=useMemo(()=>({navigate,notify,refresh,refreshKey,setNavigationGuard}),[navigate,notify,refresh,refreshKey,setNavigationGuard]);
  useEffect(()=>{const handle=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key==='1'){e.preventDefault();navigate('dashboard');}if((e.ctrlKey||e.metaKey)&&e.key==='2'){e.preventDefault();navigate('notebooks');}};window.addEventListener('keydown',handle);return()=>window.removeEventListener('keydown',handle);},[navigate]);
  useEffect(()=>{document.documentElement.dataset.theme=localStorage.getItem('mas-ai-theme')??'dark';},[]);
  const content=route==='dashboard'?<Dashboard/>:route==='notebooks'?<Notebooks/>:route==='tutor'?<Tutor/>:route==='summaries'?<Summaries/>:route==='flashcards'?<Flashcards/>:route==='quizzes'?<Quizzes/>:route==='mindmaps'?<Mindmaps/>:route==='library'?<Library/>:route==='calendar'?<Calendar/>:route==='stats'?<Stats/>:<Settings/>;
  return <AppContext.Provider value={value}><a href="#main-content" className="skip-link">Lewati navigasi</a><div className={`app-shell ${compact?'compact':''}`}>
    <aside className="sidebar"><button className="brand" onClick={()=>navigate('dashboard')} aria-label="AQIL AI Beranda"><img src="/mas-mark.svg" alt=""/><span>AQIL <strong>AI</strong><small>RUANG BELAJARMU</small></span></button>
      <p className="nav-caption">WORKSPACE</p><nav aria-label="Navigasi utama">{nav.map(({id,label,icon:Icon},i)=><div key={id}>{i===10&&<div className="nav-divider"/>}<button className={`nav-item ${route===id?'active':''}`} aria-current={route===id?'page':undefined} title={compact?label:undefined} onClick={()=>navigate(id)}><Icon size={19}/><span>{label}</span>{route===id&&<i/>}</button></div>)}</nav>
      <div className="sidebar-bottom"><div className="privacy-note"><ShieldCheck size={20}/><span>Ruang pribadi Anda<small>Data tersimpan di perangkat</small></span></div><button className="sidebar-toggle" onClick={()=>setCompact(!compact)} aria-label={compact?'Perluas navigasi':'Ringkas navigasi'}>{compact?<Menu size={18}/>:<PanelLeftClose size={18}/>}<span>Ringkas sidebar</span></button></div>
    </aside><div className="workspace"><header className="topbar"><div className="breadcrumb">Workspace <ChevronRight size={14}/><strong>{nav.find(x=>x.id===route)?.label}</strong></div><div className="topbar-right"><span className="local-badge"><i/> {desktop?'Tersimpan lokal':'Mode pengembangan'}</span><span className="avatar"><BrainCircuit size={20}/></span></div></header>
      {!desktop&&<div className="dev-banner">Pratinjau browser · Data uji disimpan di browser ini. SQLite, impor file, backup, dan Gemini tersedia pada aplikasi desktop.</div>}
      <main id="main-content" tabIndex={-1}><ErrorBoundary key={route}><Suspense fallback={<div className="loading" role="status"><span className="spinner"/>Membuka ruang belajar…</div>}>{content}</Suspense></ErrorBoundary></main>
      <footer className="workspace-footer"><span>AQIL AI <span className="muted">/</span> {version} · Preview pengembangan</span><span>Belajar lebih terarah, satu langkah setiap hari.</span></footer>
    </div></div><div className="toasts" aria-live="polite">{notices.map(n=><div key={n.id} className={`toast ${n.type}`} role={n.type==='error'?'alert':'status'}><span>{n.text}</span><button onClick={()=>setNotices(v=>v.filter(x=>x.id!==n.id))} aria-label="Tutup pemberitahuan"><X size={16}/></button></div>)}</div></AppContext.Provider>;
}
