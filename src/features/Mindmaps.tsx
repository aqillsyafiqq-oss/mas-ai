import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Background, Controls, MiniMap, ReactFlow, applyNodeChanges, type Connection, type NodeChange, type Node, type EdgeChange } from '@xyflow/react';
import { Download, GitBranch, Plus, Redo2, Save, Sparkles, Trash2, Undo2 } from 'lucide-react';
import '@xyflow/react/dist/style.css';
import './planning.css';
import { exportFile, generate, list, put, remove } from '../lib/api';
import { useApp } from '../lib/context';
import { exportMapSvg, parseGeneratedMap, validateMap } from '../lib/maps';
import type { Entity, MapData, Named, Source } from '../lib/types';

const draftKey = (id: string) => `mas-ai.map-draft.${id}`;
const blankMap = (title: string): MapData => ({ title, nodes: [{id:crypto.randomUUID(),position:{x:100,y:80},data:{label:title,color:'#818cf8'}}], edges: [] });
const clone = (map: MapData) => JSON.parse(JSON.stringify(map)) as MapData;

export default function Mindmaps() {
  const { notify, refresh, setNavigationGuard } = useApp();
  const [maps, setMaps] = useState<Entity<MapData>[]>([]);
  const [active, setActive] = useState<Entity<MapData> | null>(null);
  const [map, setMap] = useState<MapData | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [past, setPast] = useState<MapData[]>([]);
  const [future, setFuture] = useState<MapData[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sources, setSources] = useState<Source[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [aiPrompt, setAiPrompt] = useState('Petakan konsep utama dan hubungannya.');
  const [consent, setConsent] = useState(false);
  const [aiLabel, setAiLabel] = useState(false);
  const dragStart = useRef<MapData | null>(null);
  const saveTask = useRef<Promise<void> | null>(null);
  const dirty = Boolean(map && active && JSON.stringify(map) !== JSON.stringify(active.data));

  useEffect(() => {
    let alive = true;
    Promise.all([list<MapData>('mindmaps', {limit:200}),list<Named>('notes',{limit:200}),list<Named>('attachments',{limit:200})])
      .then(([items,notes,attachments]) => { if (alive) { setMaps(items); setSources([...notes.map(n=>({id:n.id,title:n.data.title,kind:'notes' as const})),...attachments.map(n=>({id:n.id,title:n.data.title,kind:'attachments' as const}))]); } })
      .catch(error=>notify(String(error),'error')).finally(()=>{if(alive)setLoading(false);});
    return () => {alive=false;};
  },[notify]);

  useEffect(() => {
    if (!map || !active || !dirty) return;
    try { localStorage.setItem(draftKey(active.id), JSON.stringify({revision:active.revision,map})); }
    catch { notify('Draf pemulihan tidak dapat ditulis. Simpan mind map sebelum berpindah halaman.','error'); }
  },[map,active,dirty,notify]);

  const save = useCallback(async () => {
    if (saveTask.current) return saveTask.current;
    if (!map || !active || !dirty) return;
    const snapshot = validateMap(map);
    const task = (async () => {
      const result = await put<MapData>('mindmaps',snapshot,{id:active.id,revision:active.revision});
      setActive(result);
      setMaps(items=>items.map(item=>item.id===result.id?result:item));
      localStorage.removeItem(draftKey(active.id));
      refresh();
    })();
    saveTask.current = task;
    try { await task; } finally { saveTask.current = null; }
  },[map,active,dirty,refresh]);

  useEffect(() => { setNavigationGuard(async()=>{if(busy)throw new Error('Tunggu operasi mind map selesai sebelum berpindah halaman.');if(dirty)await save();}); return () => setNavigationGuard(null); },[dirty,busy,save,setNavigationGuard]);
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => { if(dirty||busy){event.preventDefault();event.returnValue='';} };
    window.addEventListener('beforeunload',handler);
    return ()=>window.removeEventListener('beforeunload',handler);
  },[dirty,busy]);

  function change(next: MapData) {
    if (!map) return;
    setPast(items=>[...items.slice(-39),clone(map)]);
    setFuture([]);
    setMap(next);
  }
  async function open(item: Entity<MapData>) {
    try {
      await save();
      let next = validateMap(item.data);
      const raw = localStorage.getItem(draftKey(item.id));
      if (raw) {
        try {
          const recovered = JSON.parse(raw) as {revision:number;map:unknown};
          if (recovered.revision === item.revision) { next=validateMap(recovered.map); notify('Draf mind map yang belum tersimpan dipulihkan.','info'); }
          else notify('Draf lama memiliki versi berbeda. Data tersimpan dibuka; draf lama tetap disimpan untuk pemulihan.','info');
        } catch { notify('Draf pemulihan tidak valid; membuka versi tersimpan.','error'); }
      }
      setActive(item);setMap(next);setSelected(null);setPast([]);setFuture([]);setAiLabel(false);
    } catch(error){notify(String(error),'error');}
  }
  async function create(event: React.FormEvent) {
    event.preventDefault();
    if(!newTitle.trim() || busy)return;
    setBusy(true);
    try { await save(); const item=await put<MapData>('mindmaps',blankMap(newTitle.trim()));setMaps(items=>[item,...items]);setNewTitle('');setActive(item);setMap(item.data);setSelected(item.data.nodes[0].id);setPast([]);setFuture([]);refresh(); }
    catch(error){notify(String(error),'error');}finally{setBusy(false);}
  }
  function addBranch() {
    if(!map)return;
    const parent=map.nodes.find(n=>n.id===selected)??map.nodes[0];
    const id=crypto.randomUUID();
    const siblings=parent?map.edges.filter(e=>e.source===parent.id).length:map.nodes.length;
    try {
      const next=validateMap({...map,nodes:[...map.nodes,{id,position:{x:(parent?.position.x??0)+siblings*240,y:(parent?.position.y??0)+150},data:{label:'Konsep baru',color:'#818cf8'}}],edges:parent?[...map.edges,{id:crypto.randomUUID(),source:parent.id,target:id}]:map.edges});
      change(next);setSelected(id);
    }catch(error){notify(String(error),'error');}
  }
  function connect(connection: Connection) {
    if(!map||!connection.source||!connection.target)return;
    try{change(validateMap({...map,edges:[...map.edges,{id:crypto.randomUUID(),source:connection.source,target:connection.target}]}));}
    catch(error){notify(String(error),'error');}
  }
  function nodesChanged(changes: NodeChange[]) {
    if(!map)return;
    const meaningful=changes.filter(c=>c.type==='position'||c.type==='remove');
    if(!meaningful.length)return;
    const nextNodes=applyNodeChanges(meaningful,map.nodes as Node[]).map(n=>({id:n.id,position:n.position,data:n.data as MapData['nodes'][number]['data']}));
    const ids=new Set(nextNodes.map(n=>n.id));
    const next={...map,nodes:nextNodes,edges:map.edges.filter(e=>ids.has(e.source)&&ids.has(e.target))};
    if(meaningful.some(c=>c.type==='remove')) change(next); else setMap(next);
  }
  function edgesChanged(changes: EdgeChange[]) {
    if(!map)return;
    const deleted=new Set(changes.filter(c=>c.type==='remove').map(c=>c.id));
    if(deleted.size)change({...map,edges:map.edges.filter(e=>!deleted.has(e.id))});
  }
  function undo() { if(!map||!past.length)return;setFuture(items=>[clone(map),...items].slice(0,40));setMap(past[past.length-1]);setPast(items=>items.slice(0,-1)); }
  function redo() { if(!map||!future.length)return;setPast(items=>[...items,clone(map)].slice(-40));setMap(future[0]);setFuture(items=>items.slice(1)); }
  async function deleteMap() {
    if(!active||!window.confirm(`Hapus mind map “${active.data.title}”?`))return;
    setBusy(true);
    try{await remove('mindmaps',active.id);localStorage.removeItem(draftKey(active.id));setMaps(items=>items.filter(m=>m.id!==active.id));setActive(null);setMap(null);refresh();notify('Mind map dihapus.');}
    catch(error){notify(String(error),'error');}finally{setBusy(false);}
  }
  async function exportSvg() {
    if(!map)return;
    try{await exportFile(`${map.title.replace(/[^\p{L}\p{N} _-]/gu,'_')||'mindmap'}.svg`,exportMapSvg(map),'image/svg+xml;charset=utf-8');}
    catch(error){notify(String(error),'error');}
  }
  async function generateMap() {
    const source=sources.find(s=>s.id===sourceId);
    if(!map||!source||!consent||busy)return;
    if(map.nodes.length>1&&!window.confirm('Ganti kanvas dengan draf dari Gemini? Anda dapat membatalkannya dengan Undo.'))return;
    setBusy(true);
    try{
      const result=await generate({operation:'mindmap',mode:'direct',language:'id',sources:[source],consent,prompt:`${aiPrompt}\nKembalikan JSON saja dengan bentuk {"title":"Judul","nodes":[{"id":"n1","position":{"x":0,"y":0},"data":{"label":"Konsep","color":"#818cf8"}}],"edges":[{"id":"e1","source":"n1","target":"n2"}]}. Maksimal 30 simpul. Setiap simpul paling banyak satu induk. Tidak boleh ada siklus. Semua ID alfanumerik. Susun posisi agar tidak bertumpuk. Ringkas tiap label maksimal 160 karakter.`});
      change(parseGeneratedMap(result.text));setSelected(null);setAiLabel(true);notify('Draf AI siap ditinjau. Periksa dan sunting sebelum menyimpan.','info');
    }catch(error){notify(String(error),'error');}finally{setBusy(false);}
  }
  const selectedNode=map?.nodes.find(n=>n.id===selected);
  const flowNodes=useMemo(()=>map?.nodes.map(n=>({...n,selected:n.id===selected,style:{background:'#172038',color:'#f1f5f9',border:`2px solid ${n.data.color||'#818cf8'}`,borderRadius:12,width:230,padding:16,fontFamily:'inherit',whiteSpace:'normal' as const}}))??[],[map,selected]);

  return <div className="stack">
    <header className="page-header"><div><span className="eyebrow">HUBUNGKAN IDE</span><h1>Mind Map</h1><p className="muted">Ubah konsep yang tersebar menjadi gambaran yang utuh.</p></div><GitBranch aria-hidden="true" size={30}/></header>
    <div className="planning-layout">
      <aside className="panel stack map-list">
        <h2>Peta pemikiran</h2>
        <form onSubmit={create} className="stack"><label className="field">Judul peta baru<input required maxLength={200} value={newTitle} onChange={e=>setNewTitle(e.target.value)} placeholder="Contoh: Sistem saraf"/></label><button className="button primary" disabled={busy||!newTitle.trim()}><Plus size={16}/> Buat mind map</button></form>
        {loading?<p role="status">Memuat mind map…</p>:maps.length===0?<p className="muted">Belum ada mind map. Mulai dari satu konsep.</p>:<nav aria-label="Daftar mind map" className="stack">{maps.map(item=><button className={`map-list-item ${active?.id===item.id?'selected':''}`} key={item.id} onClick={()=>void open(item)} disabled={busy} aria-current={active?.id===item.id?'page':undefined}><GitBranch size={16}/><span>{item.data.title}</span><small>{item.data.nodes.length} simpul</small></button>)}</nav>}
        {maps.length===200&&<p className="muted">Menampilkan 200 peta terbaru.</p>}
      </aside>
      <div className="stack map-workspace">
      {!map?<div className="panel empty"><GitBranch size={42}/><h2>Ruang untuk merangkai ide</h2><p>Buat peta atau buka peta tersimpan. Semuanya tersimpan di perangkat Anda.</p></div>:<>
        <section className="panel stack">
          <div className="row"><label className="field map-title">Judul mind map<input maxLength={200} value={map.title} onChange={e=>change({...map,title:e.target.value})}/></label><span role="status" className="badge">{dirty?'Belum tersimpan':'Tersimpan'}</span></div>
          <div className="toolbar"><button className="button primary" onClick={()=>void save().then(()=>notify('Mind map tersimpan.')).catch(error=>notify(String(error),'error'))} disabled={busy||!dirty}><Save size={16}/> Simpan</button><button className="button" onClick={addBranch} disabled={busy||map.nodes.length>=250}><Plus size={16}/> {map.nodes.length?'Tambah cabang':'Tambah simpul'}</button><button className="button" onClick={undo} disabled={!past.length||busy} aria-label="Batalkan perubahan"><Undo2 size={16}/></button><button className="button" onClick={redo} disabled={!future.length||busy} aria-label="Ulangi perubahan"><Redo2 size={16}/></button><button className="button" onClick={()=>void exportSvg()}><Download size={16}/> SVG</button><button className="button danger" onClick={()=>void deleteMap()} disabled={busy}><Trash2 size={16}/> Hapus peta</button></div>
          {aiLabel&&<p className="badge">Draf dibuat dengan AI · periksa kebenaran hubungan dan konsep</p>}
          <div className="mindmap-canvas" aria-label="Kanvas mind map" tabIndex={0}>
            <ReactFlow key={active?.id} nodes={flowNodes} edges={map.edges} onNodesChange={nodesChanged} onEdgesChange={edgesChanged} onConnect={connect} onNodeClick={(_,node)=>setSelected(node.id)} onPaneClick={()=>setSelected(null)} onNodeDragStart={()=>{dragStart.current=clone(map);}} onNodeDragStop={()=>{if(dragStart.current){const snapshot=dragStart.current;setPast(items=>[...items.slice(-39),snapshot]);setFuture([]);dragStart.current=null;}}} fitView minZoom={0.2} maxZoom={2} deleteKeyCode={null} nodesDraggable={!busy} nodesConnectable={!busy} colorMode="dark" aria-label="Editor mind map">
              <Background color="#334155" gap={24}/><Controls showInteractive={false}/><MiniMap nodeColor={node=>(node.data.color as string)||'#818cf8'} pannable zoomable/>
            </ReactFlow>
          </div>
          <p className="muted">Pilih simpul untuk mengedit. Seret titik bawah ke titik atas simpul lain untuk membuat hubungan. Gunakan kontrol +/− dan Fit view, atau seret kanvas untuk menjelajah.</p>
          {selectedNode&&<div className="node-inspector"><label className="field">Label simpul<input value={selectedNode.data.label} maxLength={160} onChange={e=>change({...map,nodes:map.nodes.map(n=>n.id===selected?{...n,data:{...n.data,label:e.target.value}}:n)})}/></label><label className="field">Warna<input type="color" value={selectedNode.data.color||'#818cf8'} onChange={e=>change({...map,nodes:map.nodes.map(n=>n.id===selected?{...n,data:{...n.data,color:e.target.value}}:n)})}/></label><button className="button danger" onClick={()=>{change({...map,nodes:map.nodes.filter(n=>n.id!==selected),edges:map.edges.filter(e=>e.source!==selected&&e.target!==selected)});setSelected(null);}}>Hapus simpul</button>{map.edges.some(e=>e.target===selected)&&<button className="button" onClick={()=>change({...map,edges:map.edges.filter(e=>e.target!==selected)})}>Lepas dari induk</button>}</div>}
        </section>
        <details className="panel"><summary><Sparkles size={16}/> Bantu susun dengan Gemini</summary><div className="stack" style={{marginTop:16}}><p className="muted">Hanya teks dari sumber yang dipilih akan dikirim ke Google. Hasil AI perlu diperiksa dan dapat diedit sebelum disimpan.</p><label className="field">Sumber<select value={sourceId} onChange={e=>setSourceId(e.target.value)}><option value="">Pilih catatan atau dokumen</option>{sources.map(s=><option key={s.id} value={s.id}>{s.kind==='notes'?'Catatan':'Dokumen'} · {s.title}</option>)}</select></label><label className="field">Fokus peta<textarea value={aiPrompt} onChange={e=>setAiPrompt(e.target.value)} maxLength={2000}/></label><label className="checkbox-label"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> Saya setuju mengirim teks sumber terpilih dan instruksi ini ke Google.</label><button className="button primary" onClick={()=>void generateMap()} disabled={busy||!sourceId||!consent}>{busy?'Memproses…':'Buat draf mind map'}</button></div></details>
      </>}
      </div>
    </div>
  </div>;
}
