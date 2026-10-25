import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, FileText, FolderPlus, Plus, Search, Settings2, Archive, Trash2, Copy, Download, Printer, Save, RotateCcw, Paperclip } from 'lucide-react';
import NotebookEditor, { Modal } from '../components/NotebookEditor';
import { batch, exportFile, get, list, put, remove, restore, type Operation } from '../lib/api';
import { useApp } from '../lib/context';
import { AutosaveQueue, emptyNote, parseTags, toMarkdown, validRecovery, type SaveState } from '../lib/notebook';
import type { Entity, EntityKind, Named, NoteData, AttachmentData } from '../lib/types';

type HierarchyKind = 'subjects'|'notebooks'|'sections';
type ActionDialog = {mode:'create'|'manage'|'delete';kind:HierarchyKind|'notes';item?:Entity<Named>;parentId?:string|null};
const names = {subjects:'mata kuliah',notebooks:'notebook',sections:'bagian',notes:'halaman'};
const journalKey=(id:string)=>`mas-ai:note-recovery:v1:${id}`;
const describeError=(error:unknown)=>error instanceof Error?error.message:String(error);
async function duplicateHierarchy(kind:HierarchyKind|'notes',original:Entity<Named>) {
  const operations:Operation[]=[];
  const childKind:{[key:string]:HierarchyKind|'notes'|undefined}={subjects:'notebooks',notebooks:'sections',sections:'notes'};
  const collect=async(currentKind:HierarchyKind|'notes',item:Entity<Named>,parentId:string|null,root=false)=>{
    if(operations.length>=200)throw new Error('Salinan ini melebihi 200 item. Salin per notebook atau bagian agar semua perubahan dapat disimpan sekaligus dengan aman.');
    const id=crypto.randomUUID();operations.push({kind:currentKind,id,parentId,data:{...item.data,title:root?`${item.data.title} (salinan)`:item.data.title,archived:false}});
    const nextKind=childKind[currentKind];if(!nextKind)return;
    for(let offset=0;;offset+=100){const children=await list<Named>(nextKind,{parentId:item.id,limit:100,offset});for(const child of children)await collect(nextKind,child,id);if(children.length<100)break;}
  };
  await collect(kind,original,original.parentId,true);await batch(operations);
}
export default function Notebooks() {
  const {notify,refresh,setNavigationGuard,navigate} = useApp();
  const [subjects,setSubjects]=useState<Entity<Named>[]>([]); const [notebooks,setNotebooks]=useState<Entity<Named>[]>([]); const [sections,setSections]=useState<Entity<Named>[]>([]);
  const [subjectId,setSubjectId]=useState(''); const [notebookId,setNotebookId]=useState(''); const [sectionId,setSectionId]=useState(''); const [scope,setScope]=useState<'all'|'hierarchy'>('all');
  const [notes,setNotes]=useState<Entity<NoteData>[]>([]); const [query,setQuery]=useState(''); const [view,setView]=useState<'active'|'archived'|'trash'>('active');
  const [hasMore,setHasMore]=useState(false); const [offset,setOffset]=useState(0); const [loading,setLoading]=useState(false); const [busy,setBusy]=useState(false);
  const [active,setActive]=useState<Entity<NoteData>|null>(null); const activeRef=useRef<Entity<NoteData>|null>(null);
  const [draft,setDraft]=useState<NoteData>(emptyNote()); const draftRef=useRef(draft); const [tagsInput,setTagsInput]=useState('');
  const [saveState,setSaveState]=useState<SaveState>('saved'); const [saveError,setSaveError]=useState('');
  const queueRef=useRef<AutosaveQueue<NoteData>|null>(null); const loadGeneration=useRef(0); const openGeneration=useRef(0);
  const [recovery,setRecovery]=useState<{revision:number;data:NoteData}|null>(null);
  const [dialog,setDialog]=useState<ActionDialog|null>(null); const [attachments,setAttachments]=useState<Entity<AttachmentData>[]>([]);

  const flush=useCallback(async()=>{await queueRef.current?.flush();},[]);
  useEffect(()=>{setNavigationGuard(flush);return()=>{setNavigationGuard(null);queueRef.current?.dispose();};},[flush,setNavigationGuard]);
  useEffect(()=>{const handler=(event:BeforeUnloadEvent)=>{if(saveState!=='saved'){event.preventDefault();event.returnValue='';void queueRef.current?.flush().catch(()=>undefined);}};window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler);},[saveState]);

  const openNote=useCallback(async(id:string)=>{
    const generation=++openGeneration.current;
    try {
      await queueRef.current?.flush();
      const item=await get<NoteData>('notes',id);
      if(generation!==openGeneration.current)return;
      if(!item)throw new Error('Halaman tidak ditemukan.');
      activeRef.current=item;setActive(item);draftRef.current=item.data;setDraft(item.data);setTagsInput(item.data.tags.join(', '));setSaveState('saved');setSaveError('');setRecovery(null);
      try{const saved=JSON.parse(localStorage.getItem(journalKey(id))??'null') as unknown;if(validRecovery(saved))setRecovery(saved);}catch{/* A malformed journal must never replace valid database content. */}
      let revision=item.revision;
      queueRef.current=item.deletedAt?null:new AutosaveQueue<NoteData>(async data=>{
        const updated=await put<NoteData>('notes',data,{id,parentId:item.parentId,revision}); revision=updated.revision;
        if(activeRef.current?.id===id){activeRef.current=updated;setActive(updated);}
        setNotes(items=>items.map(note=>note.id===id?updated:note));
        try{const saved=JSON.parse(localStorage.getItem(journalKey(id))??'null') as unknown;if(validRecovery(saved))localStorage.setItem(journalKey(id),JSON.stringify({...saved,revision}));}catch{/* Native save has succeeded; later journal cleanup retries. */}
      },(state,error)=>{if(activeRef.current?.id===id){setSaveState(state);if(error)setSaveError(describeError(error));}},data=>{
        if(data)localStorage.setItem(journalKey(id),JSON.stringify({revision,data}));else localStorage.removeItem(journalKey(id));
      });
      void list<AttachmentData>('attachments',{parentId:id,limit:50}).then(setAttachments).catch(()=>setAttachments([]));
    } catch(error){notify(describeError(error),'error');}
  },[notify]);

  useEffect(()=>{const id=sessionStorage.getItem('mas-ai-open-note');if(id){sessionStorage.removeItem('mas-ai-open-note');void openNote(id);}},[openNote]);

  const loadNotes=useCallback(async(more=false)=>{
    const generation=++loadGeneration.current;setLoading(true);
    if(scope==='hierarchy'&&!sectionId){setNotes([]);setHasMore(false);setOffset(0);setLoading(false);return;}
    try{
      const nextOffset=more?offset:0;
      const found=await list<NoteData>('notes',{...(scope==='hierarchy'&&sectionId?{parentId:sectionId}:{}),query:query.trim()||undefined,limit:40,offset:nextOffset,includeDeleted:view==='trash'});
      if(generation!==loadGeneration.current)return;
      const filtered=found.filter(note=>view==='trash'?!!note.deletedAt:!note.deletedAt&&(view==='archived'?!!note.data.archived:!note.data.archived));
      setNotes(items=>more?[...items,...filtered]:filtered);setOffset(nextOffset+found.length);setHasMore(found.length===40);
    }catch(error){notify(describeError(error),'error');}finally{if(generation===loadGeneration.current)setLoading(false);}
  },[notify,offset,query,scope,sectionId,view]);
  const loadNotesRef=useRef(loadNotes);loadNotesRef.current=loadNotes;
  useEffect(()=>{const timer=setTimeout(()=>{void loadNotesRef.current();},200);return()=>clearTimeout(timer);},[query,scope,sectionId,view]);
  const selectNotebook=useCallback(async(id:string)=>{setNotebookId(id);const items=id?await list<Named>('sections',{parentId:id,limit:200,includeDeleted:true}):[];setSections(items);setSectionId(items.find(item=>!item.deletedAt&&!item.data.archived)?.id??'');},[]);
  const selectSubject=useCallback(async(id:string)=>{setSubjectId(id);const items=id?await list<Named>('notebooks',{parentId:id,limit:200,includeDeleted:true}):[];setNotebooks(items);await selectNotebook(items.find(item=>!item.deletedAt&&!item.data.archived)?.id??'');},[selectNotebook]);
  const reloadHierarchy=useCallback(async()=>{const items=await list<Named>('subjects',{limit:200,includeDeleted:true});setSubjects(items);},[]);
  useEffect(()=>{let cancelled=false;void list<Named>('subjects',{limit:200,includeDeleted:true}).then(async items=>{if(cancelled)return;setSubjects(items);if(items.length)await selectSubject(items.find(item=>!item.deletedAt)?.id??'');}).catch(error=>notify(describeError(error),'error'));return()=>{cancelled=true;};},[selectSubject,notify]);

  const changeDraft=(changes:Partial<NoteData>)=>{const next={...draftRef.current,...changes};draftRef.current=next;setDraft(next);queueRef.current?.schedule(next);};
  const run=async(operation:()=>Promise<void>)=>{setBusy(true);try{await operation();}catch(error){notify(describeError(error),'error');}finally{setBusy(false);}};
  const createPage=()=>void run(async()=>{if(scope==='hierarchy'&&!sectionId)throw new Error('Pilih atau buat bagian terlebih dahulu, atau buka Semua catatan untuk menulis di kotak masuk.');await flush();const item=await put<NoteData>('notes',emptyNote(),{parentId:scope==='hierarchy'?sectionId||null:null});await loadNotesRef.current();await openNote(item.id);refresh();});
  const duplicate=()=>void run(async()=>{if(!activeRef.current)return;await flush();const item=await put<NoteData>('notes',{...draftRef.current,title:`${draftRef.current.title} (salinan)`,archived:false},{parentId:activeRef.current.parentId});await loadNotesRef.current();await openNote(item.id);notify('Salinan halaman dibuat.','success');refresh();});
  const saveCopy=()=>void run(async()=>{if(!activeRef.current)return;const originalId=activeRef.current.id;const item=await put<NoteData>('notes',{...draftRef.current,title:`${draftRef.current.title} (pemulihan)`},{parentId:activeRef.current.parentId});queueRef.current=null;localStorage.removeItem(journalKey(originalId));await openNote(item.id);await loadNotesRef.current();notify('Draf diselamatkan sebagai halaman baru.','success');});
  const restoreCurrent=()=>void run(async()=>{if(!active)return;await restore('notes',active.id);await loadNotesRef.current();await openNote(active.id);refresh();});
  const restoreDraft=(asCopy:boolean)=>void run(async()=>{
    if(!recovery||!active)return;
    if(asCopy){const item=await put<NoteData>('notes',{...recovery.data,title:`${recovery.data.title} (pemulihan)`},{parentId:active.parentId});localStorage.removeItem(journalKey(active.id));setRecovery(null);await openNote(item.id);await loadNotesRef.current();}
    else{changeDraft(recovery.data);setTagsInput(recovery.data.tags.join(', '));setRecovery(null);await flush();}
  });
  const afterAction=async(action:ActionDialog)=>{
    await reloadHierarchy();if(subjectId)await selectSubject(subjectId);await loadNotesRef.current();
    if(action.kind==='notes'&&action.item&&action.item.id===activeRef.current?.id){if(action.mode==='delete'){activeRef.current=null;setActive(null);queueRef.current=null;}else await openNote(action.item.id);}
    setDialog(null);refresh();
  };
  const hierarchyRow=(kind:HierarchyKind,items:Entity<Named>[],value:string,onChange:(id:string)=>Promise<void>,parentId?:string)=> <label className="hierarchy-row"><span>{names[kind]}</span><div className="row"><select value={value} aria-label={`Pilih ${names[kind]}`} onChange={event=>{const id=event.target.value;void run(async()=>{await flush();await onChange(id);setScope('hierarchy');});}}><option value="">Pilih {names[kind]}…</option>{items.map(item=><option value={item.id} key={item.id}>{item.deletedAt?'[Sampah] ':item.data.archived?'[Arsip] ':''}{item.data.title}</option>)}</select><button aria-label={`Tambah ${names[kind]}`} title={`Tambah ${names[kind]}`} disabled={busy||(kind!=='subjects'&&!parentId)} onClick={()=>setDialog({mode:'create',kind,parentId})}><Plus size={15}/></button><button aria-label={`Kelola ${names[kind]}`} title={`Kelola ${names[kind]}`} disabled={!value||busy} onClick={()=>setDialog({mode:'manage',kind,item:items.find(item=>item.id===value)})}><Settings2 size={15}/></button></div></label>;

  return <div className="notebook-feature">
    <div className="page-header"><div><div className="eyebrow">RUANG UNTUK IDEMU</div><h1>Notebook</h1><p className="muted">Susun pemahaman, satu halaman setiap hari.</p></div><button className="button primary" onClick={createPage} disabled={busy}><Plus size={17}/> Halaman baru</button></div>
    <div className="notebook-workspace">
      <aside className="notebook-sidebar panel" aria-label="Navigasi notebook">
        <button className={`all-notes-button ${scope==='all'?'active':''}`} onClick={()=>setScope('all')}><BookOpen size={17}/> Semua catatan</button>
        <div className="hierarchy-controls">
          {hierarchyRow('subjects',subjects,subjectId,selectSubject)}
          {hierarchyRow('notebooks',notebooks,notebookId,selectNotebook,subjectId)}
          {hierarchyRow('sections',sections,sectionId,async id=>{setSectionId(id);},notebookId)}
          {subjects.length>=200||notebooks.length>=200||sections.length>=200?<p className="muted">Navigasi menampilkan maksimal 200 item per tingkat. Gunakan pencarian semua catatan.</p>:null}
        </div>
        <div className="note-search"><Search size={16}/><input aria-label="Cari catatan" placeholder="Judul, isi, atau tag…" value={query} maxLength={500} onChange={event=>setQuery(event.target.value)}/></div>
        <div className="note-list-heading"><span>{scope==='all'?'Semua halaman':'Halaman di bagian'}</span><select aria-label="Tampilan halaman" value={view} onChange={event=>setView(event.target.value as typeof view)}><option value="active">Aktif</option><option value="archived">Arsip</option><option value="trash">Sampah</option></select></div>
        <div className="note-list" aria-busy={loading}>
          {notes.map(note=><button className={`note-list-item ${active?.id===note.id?'active':''}`} key={note.id} onClick={()=>void openNote(note.id)}><div className="row"><FileText size={15}/><strong>{note.data.title||'Tanpa judul'}</strong></div><p>{note.data.text.slice(0,90)||'Halaman kosong. Mulai tulis idemu.'}</p><span>{new Date(note.updatedAt).toLocaleDateString('id-ID',{day:'numeric',month:'short'})}{note.data.tags.length?` · #${note.data.tags[0]}`:''}</span></button>)}
          {!notes.length&&!loading&&<div className="empty"><FileText size={26}/><p>{scope==='hierarchy'&&!sectionId?'Pilih atau buat bagian untuk melihat halaman.':query?'Belum ada hasil pencarian.':'Belum ada halaman di tampilan ini.'}</p></div>}
          {loading&&<p className="muted" role="status">Memuat halaman…</p>}
          {hasMore&&<button onClick={()=>void loadNotes(true)} disabled={loading}>Muat halaman berikutnya</button>}
        </div>
      </aside>
      <section className="note-editor-panel panel">
        {active?<>
          <div className="note-meta-bar"><span className={`save-status ${saveState}`} role="status">{active.deletedAt?'Di sampah':saveState==='saved'?'● Tersimpan lokal':saveState==='saving'?'Menyimpan…':saveState==='pending'?'Perubahan belum tersimpan':'Gagal menyimpan'}</span><div className="row">
            <button title="Salin halaman" aria-label="Salin halaman" disabled={busy||!!active.deletedAt} onClick={duplicate}><Copy size={16}/></button>
            <button title="Atur halaman" aria-label="Atur halaman" disabled={busy} onClick={()=>setDialog({mode:'manage',kind:'notes',item:active})}><Settings2 size={16}/></button>
            <button title="Ekspor Markdown" aria-label="Ekspor Markdown" onClick={()=>void run(async()=>{await flush();await exportFile(`${draftRef.current.title.replace(/[<>:"/\\|?*]/g,'_')||'Catatan'}.md`,toMarkdown(draftRef.current),'text/markdown');})}><Download size={16}/></button>
            <button title="Cetak / simpan PDF" aria-label="Cetak / simpan PDF" onClick={()=>void run(async()=>{await flush();window.print();})}><Printer size={16}/></button>
          </div></div>
          {saveState==='error'&&<div className="notebook-alert" role="alert"><p>{saveError||'Penyimpanan gagal. Draf pemulihan dipertahankan jika ruang penyimpanan tersedia.'}</p><div className="row"><button onClick={()=>void run(flush)}><Save size={15}/> Coba simpan lagi</button><button onClick={saveCopy}>Simpan sebagai salinan</button></div></div>}
          {recovery&&<div className="notebook-alert"><strong>Draf belum tersimpan ditemukan</strong><p>{recovery.revision===active.revision?'Pulihkan perubahan dari sesi sebelumnya.':'Halaman asli sudah berubah. Draf dapat dipulihkan sebagai salinan agar data tidak tertimpa.'}</p><div className="row"><button onClick={()=>restoreDraft(recovery.revision!==active.revision)}>Pulihkan draf{recovery.revision!==active.revision?' sebagai salinan':''}</button><button onClick={()=>{localStorage.removeItem(journalKey(active.id));setRecovery(null);}}>Gunakan versi tersimpan</button></div></div>}
          {active.deletedAt?<div className="empty"><Trash2 size={36}/><h2>{active.data.title}</h2><p>Halaman berada di sampah. Pulihkan untuk mengeditnya.</p><button className="button primary" onClick={restoreCurrent}><RotateCcw size={16}/> Pulihkan halaman</button></div>:recovery?<div className="empty"><FileText size={32}/><h2>{draft.title}</h2><p>Pilih tindakan pemulihan di atas sebelum melanjutkan menulis.</p></div>:<>
            <div className="notebook-print-area">
              <div className="note-title-area"><h1 className="print-note-title">{draft.title}</h1><input className="note-title-input" aria-label="Judul halaman" value={draft.title} maxLength={200} placeholder="Tanpa judul" onChange={event=>changeDraft({title:event.target.value})}/><label className="tag-field">Tag<input aria-label="Tag halaman" value={tagsInput} placeholder="matematika, semester 1" onChange={event=>{setTagsInput(event.target.value);changeDraft({tags:parseTags(event.target.value)});}}/></label>{draft.generated&&<span className="badge">Dibuat dengan AI · Periksa kembali isinya</span>}</div>
              <NotebookEditor noteId={active.id} content={draft.content} onChange={(content,text)=>changeDraft({content,text})} onSave={()=>void run(flush)}/>
            </div>
            <div className="note-footer"><span>{draft.text.trim()?draft.text.trim().split(/\s+/).length:0} kata · Ctrl+S untuk simpan</span><button onClick={()=>navigate('library')}><Paperclip size={14}/> Kelola lampiran{attachments.length?` (${attachments.length})`:''}</button></div>
          </>}
        </>:<div className="empty notebook-welcome"><div className="notebook-welcome-icon"><BookOpen size={38}/></div><h2>Tempat pemikiranmu tumbuh</h2><p>Pilih halaman atau buat catatan pertama.<br/>Semua tulisan disimpan di perangkatmu.</p><div className="row"><button className="button primary" onClick={createPage}><Plus size={17}/> Tulis catatan</button><button onClick={()=>setDialog({mode:'create',kind:'subjects'})}><FolderPlus size={17}/> Mata kuliah baru</button></div></div>}
      </section>
    </div>
    {dialog&&<EntityDialog action={dialog} flush={flush} onClose={()=>setDialog(null)} onDone={()=>afterAction(dialog)} onDelete={()=>setDialog({...dialog,mode:'delete'})}/>}
  </div>;
}

function EntityDialog({action,flush,onClose,onDone,onDelete}:{action:ActionDialog;flush:()=>Promise<void>;onClose:()=>void;onDone:()=>Promise<void>;onDelete:()=>void}) {
  const [title,setTitle]=useState(action.item?.data.title??''); const [archived,setArchived]=useState(!!action.item?.data.archived);const [parentId,setParentId]=useState(action.item?.parentId??action.parentId??'');
  const [parents,setParents]=useState<Entity<Named>[]>([]);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const parentKind:EntityKind|null=action.kind==='notebooks'?'subjects':action.kind==='sections'?'notebooks':action.kind==='notes'?'sections':null;
  useEffect(()=>{if(parentKind)void list<Named>(parentKind,{limit:200}).then(setParents).catch(err=>setError(describeError(err)));},[parentKind]);
  const run=async(operation:()=>Promise<void>)=>{setBusy(true);setError('');try{await flush();await operation();await onDone();}catch(err){setError(describeError(err));}finally{setBusy(false);}};
  const save=()=>void run(async()=>{
    if(!title.trim())throw new Error('Nama tidak boleh kosong.');
    if(action.mode==='create')await put<Named>(action.kind,{title:title.trim(),archived:false},{parentId:parentId||null});
    else if(action.item){const latest=await get<Named>(action.kind,action.item.id);if(!latest)throw new Error('Item tidak ditemukan.');await put(action.kind,{...latest.data,title:title.trim(),archived},{id:latest.id,parentId:parentId||null,revision:latest.revision});}
  });
  return <Modal title={`${action.mode==='create'?'Buat':action.mode==='delete'?'Hapus':'Kelola'} ${names[action.kind]}`} onClose={()=>{if(!busy)onClose();}}>
    {action.mode==='delete'?<div className="stack"><p>Pindahkan <strong>{title}</strong> ke sampah? Item dapat dipulihkan dari pengelola atau tampilan Sampah.</p><p className="muted">Cadangkan data sebelum melakukan perubahan besar pada struktur notebook.</p>{error&&<p role="alert" className="error-text">{error}</p>}<div className="row"><button onClick={onClose} disabled={busy}>Batal</button><button className="button danger" disabled={busy} onClick={()=>void run(async()=>{if(action.item)await remove(action.kind,action.item.id);})}>Pindahkan ke sampah</button></div></div>:<form className="stack" onSubmit={event=>{event.preventDefault();save();}}>
      <label>Nama<input autoFocus maxLength={200} required value={title} onChange={event=>setTitle(event.target.value)} disabled={busy}/></label>
      {parentKind&&<label>{action.kind==='notes'?'Pindahkan ke bagian':action.kind==='sections'?'Notebook induk':'Mata kuliah induk'}<select value={parentId} onChange={event=>setParentId(event.target.value)} disabled={busy}><option value="">Tanpa induk / kotak masuk</option>{parents.map(item=><option key={item.id} value={item.id}>{item.data.title}</option>)}</select></label>}
      {action.mode==='manage'&&!action.item?.deletedAt&&<label className="row"><input type="checkbox" checked={archived} onChange={event=>setArchived(event.target.checked)}/><Archive size={16}/> Arsipkan item</label>}
      {action.mode==='manage'&&!action.item?.deletedAt&&<button type="button" disabled={busy} onClick={()=>void run(async()=>{if(action.item){const latest=await get<Named>(action.kind,action.item.id);await duplicateHierarchy(action.kind,latest);}})}><Copy size={15}/> Buat salinan{action.kind!=='notes'?' beserta halaman':''}</button>}
      {action.item?.deletedAt&&<div className="notebook-alert"><p>Item berada di sampah.</p><button type="button" disabled={busy} onClick={()=>void run(async()=>{if(action.item)await restore(action.kind,action.item.id);})}><RotateCcw size={16}/> Pulihkan item</button></div>}
      {error&&<p role="alert" className="error-text">{error}</p>}
      <div className="dialog-actions"><div>{action.mode==='manage'&&!action.item?.deletedAt&&<button type="button" className="button danger" onClick={onDelete} disabled={busy}><Trash2 size={15}/> Hapus</button>}</div><div className="row"><button type="button" onClick={onClose} disabled={busy}>Batal</button><button type="submit" className="button primary" disabled={busy||!!action.item?.deletedAt}>{busy?'Menyimpan…':'Simpan'}</button></div></div>
    </form>}
  </Modal>;
}
