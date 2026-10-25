import { useEffect, useRef, useState } from 'react';
import { Node, mergeAttributes, type JSONContent } from '@tiptap/core';
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type NodeViewProps } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';
import katex from 'katex';
import { invoke } from '@tauri-apps/api/core';
import { Bold, Italic, Underline, Highlighter, List, ListOrdered, ListTodo, Table2, Link, ImagePlus, Sigma, Quote, Code2, Undo2, Redo2 } from 'lucide-react';
import { list } from '../lib/api';
import type { AttachmentData, Entity } from '../lib/types';
import { safeLink } from '../lib/notebook';
import 'katex/dist/katex.min.css';
import './notebook.css';

const lowlight = createLowlight(common);
function MathView({ node, selected }: NodeViewProps) {
  const html = katex.renderToString(String(node.attrs.latex).slice(0,5000), { throwOnError: false, trust: false, strict: 'warn', output: 'htmlAndMathml', maxSize:10, maxExpand:1000 });
  return <NodeViewWrapper as="span" className={`math-inline ${selected ? 'selected' : ''}`} contentEditable={false} title={String(node.attrs.latex)}><span dangerouslySetInnerHTML={{ __html: html }} /></NodeViewWrapper>;
}
const MathInline = Node.create({
  name: 'mathInline', group: 'inline', inline: true, atom: true,
  addAttributes: () => ({ latex: { default: '' } }),
  parseHTML: () => [{ tag: 'span[data-math]', getAttrs: node => ({ latex: (node as HTMLElement).getAttribute('data-math') ?? '' }) }],
  renderHTML: ({ HTMLAttributes }) => ['span', { 'data-math': HTMLAttributes.latex }, String(HTMLAttributes.latex ?? '')],
  addNodeView: () => ReactNodeViewRenderer(MathView),
});
function AttachmentImageView({ node, selected }: NodeViewProps) {
  const [source, setSource] = useState(''); const [error, setError] = useState(false);
  useEffect(() => {
    let disposed = false; let url = '';
    void invoke<{bytes:number[];mime:string;filename:string}>('attachment_read', {id:String(node.attrs.attachmentId)})
      .then(result => { if (disposed) return; if (!['image/png','image/jpeg','image/webp'].includes(result.mime)) throw new Error('Format gambar tidak didukung'); url = URL.createObjectURL(new Blob([new Uint8Array(result.bytes)], {type:result.mime})); setSource(url); })
      .catch(() => { if (!disposed) setError(true); });
    return () => { disposed = true; if (url) URL.revokeObjectURL(url); };
  }, [node.attrs.attachmentId]);
  return <NodeViewWrapper className={`note-image ${selected ? 'selected' : ''}`} contentEditable={false}>{source ? <img src={source} alt={String(node.attrs.alt ?? 'Gambar catatan')} loading="lazy" /> : <span className="muted">{error ? 'Gambar tidak tersedia. Periksa pustaka dokumen.' : 'Memuat gambar…'}</span>}</NodeViewWrapper>;
}
const AttachmentImage = Node.create({
  name: 'image', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ attachmentId: {default:''}, alt: {default:'Gambar'} }),
  parseHTML: () => [{ tag: 'img[data-attachment-id]', getAttrs: node => ({attachmentId:(node as HTMLElement).getAttribute('data-attachment-id') ?? '', alt:(node as HTMLElement).getAttribute('alt') ?? 'Gambar'}) }],
  renderHTML: ({HTMLAttributes}) => ['img', mergeAttributes({'data-attachment-id':HTMLAttributes.attachmentId, alt:HTMLAttributes.alt})],
  addNodeView: () => ReactNodeViewRenderer(AttachmentImageView),
});

export function Modal({title,children,onClose}: {title:string;children:React.ReactNode;onClose:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  return <dialog ref={ref} className="notebook-dialog" aria-label={title} onCancel={event => {event.preventDefault(); onClose();}}><div className="row dialog-heading"><h2>{title}</h2><button type="button" aria-label="Tutup dialog" onClick={onClose}>×</button></div>{children}</dialog>;
}

type Props = {noteId:string;content:Record<string,unknown>;onChange:(content:Record<string,unknown>,text:string)=>void;onSave:()=>void};
export default function NotebookEditor({noteId,content,onChange,onSave}:Props) {
  const changeRef = useRef(onChange); changeRef.current = onChange;
  const saveRef = useRef(onSave); saveRef.current = onSave;
  const [dialog,setDialog] = useState<'link'|'math'|'image'|null>(null); const [value,setValue] = useState(''); const [error,setError] = useState('');
  const [images,setImages] = useState<Entity<AttachmentData>[]>([]);
  const editor = useEditor({
    extensions: [StarterKit.configure({ codeBlock:false, link:{openOnClick:false,autolink:false,protocols:['https','http','mailto'],isAllowedUri:url=>safeLink(url)} }), Highlight, TaskList, TaskItem.configure({nested:true}), Table.configure({resizable:false}), TableRow, TableCell, TableHeader, CodeBlockLowlight.configure({lowlight}), MathInline, AttachmentImage],
    content:content as JSONContent,
    editorProps:{
      attributes:{'aria-label':'Isi catatan','role':'textbox','aria-multiline':'true',spellcheck:'true'},
      handleKeyDown:(_view,event) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); saveRef.current(); return true; } return false; },
      transformPastedHTML: html => {
        const doc = new DOMParser().parseFromString(html,'text/html');
        doc.querySelectorAll('script,style,iframe,object,embed,svg,math,link,meta,img').forEach(el=>el.remove());
        doc.querySelectorAll('*').forEach(el=>{ for(const attr of [...el.attributes]) if(attr.name.startsWith('on')||['style','src','srcset'].includes(attr.name)) el.removeAttribute(attr.name); if(el.hasAttribute('href')&&!safeLink(el.getAttribute('href')??'')) el.removeAttribute('href'); });
        return doc.body.innerHTML;
      },
    },
    onUpdate:({editor:instance})=>changeRef.current(instance.getJSON() as Record<string,unknown>,instance.getText()),
  },[noteId]);
  useEffect(()=>{ if(editor && JSON.stringify(editor.getJSON())!==JSON.stringify(content)) editor.commands.setContent(content as JSONContent,{emitUpdate:false}); },[editor,content]);
  if(!editor) return <div className="empty">Memuat editor…</div>;
  const action=(label:string,icon:React.ReactNode,run:()=>unknown,active=false,disabled=false)=><button type="button" className={active?'active':''} aria-label={label} aria-pressed={active} title={label} disabled={disabled} onClick={()=>{run();}}>{icon}</button>;
  const showDialog=(kind:'link'|'math'|'image')=>{
    setValue(kind==='link'?String(editor.getAttributes('link').href??''):'');setError('');setDialog(kind);
    if(kind==='image') void list<AttachmentData>('attachments',{limit:200}).then(items=>setImages(items.filter(item=>item.data.mime.startsWith('image/')))).catch(err=>setError(String(err)));
  };
  const insert=()=>{
    if(dialog==='link'){ if(value&&!safeLink(value)){setError('Gunakan tautan https://, http://, atau mailto:.');return;} const chain=editor.chain().focus().extendMarkRange('link'); if(value&&editor.state.selection.empty&&!editor.isActive('link'))chain.insertContent({type:'text',text:value,marks:[{type:'link',attrs:{href:value}}]}).run();else if(value) chain.setLink({href:value}).run(); else chain.unsetLink().run(); }
    if(dialog==='math'){if(!value.trim()||value.length>5000){setError('Masukkan rumus LaTeX, maksimal 5.000 karakter.');return;}editor.chain().focus().insertContent({type:'mathInline',attrs:{latex:value.trim()}}).run();}
    if(dialog==='image'){const image=images.find(item=>item.id===value);if(!image){setError('Pilih gambar dari pustaka.');return;}editor.chain().focus().insertContent({type:'image',attrs:{attachmentId:image.id,alt:image.data.title}}).run();}
    setDialog(null);
  };
  return <>
    <div className="editor-toolbar" role="toolbar" aria-label="Format catatan">
      <select aria-label="Gaya paragraf" value={editor.isActive('heading',{level:1})?'h1':editor.isActive('heading',{level:2})?'h2':editor.isActive('heading',{level:3})?'h3':'p'} onChange={event=>{const level=Number(event.target.value.slice(1));if(level)editor.chain().focus().setHeading({level:level as 1|2|3}).run();else editor.chain().focus().setParagraph().run();}}><option value="p">Paragraf</option><option value="h1">Judul 1</option><option value="h2">Judul 2</option><option value="h3">Judul 3</option></select>
      {action('Tebal (Ctrl+B)',<Bold size={16}/>,()=>editor.chain().focus().toggleBold().run(),editor.isActive('bold'))}
      {action('Miring (Ctrl+I)',<Italic size={16}/>,()=>editor.chain().focus().toggleItalic().run(),editor.isActive('italic'))}
      {action('Garis bawah (Ctrl+U)',<Underline size={16}/>,()=>editor.chain().focus().toggleUnderline().run(),editor.isActive('underline'))}
      {action('Sorot',<Highlighter size={16}/>,()=>editor.chain().focus().toggleHighlight().run(),editor.isActive('highlight'))}
      <span className="toolbar-divider"/>
      {action('Daftar poin',<List size={16}/>,()=>editor.chain().focus().toggleBulletList().run(),editor.isActive('bulletList'))}
      {action('Daftar nomor',<ListOrdered size={16}/>,()=>editor.chain().focus().toggleOrderedList().run(),editor.isActive('orderedList'))}
      {action('Checklist',<ListTodo size={16}/>,()=>editor.chain().focus().toggleTaskList().run(),editor.isActive('taskList'))}
      {action('Kutipan',<Quote size={16}/>,()=>editor.chain().focus().toggleBlockquote().run(),editor.isActive('blockquote'))}
      {action('Blok kode',<Code2 size={16}/>,()=>editor.chain().focus().toggleCodeBlock({language:'javascript'}).run(),editor.isActive('codeBlock'))}
      {action('Sisipkan tabel 3 × 3',<Table2 size={16}/>,()=>editor.chain().focus().insertTable({rows:3,cols:3,withHeaderRow:true}).run())}
      {action('Tautan',<Link size={16}/>,()=>showDialog('link'),editor.isActive('link'))}
      {action('Gambar dari pustaka',<ImagePlus size={16}/>,()=>showDialog('image'))}
      {action('Rumus LaTeX',<Sigma size={16}/>,()=>showDialog('math'))}
      <span className="toolbar-divider"/>
      {action('Urungkan (Ctrl+Z)',<Undo2 size={16}/>,()=>editor.chain().focus().undo().run(),false,!editor.can().undo())}
      {action('Ulangi (Ctrl+Shift+Z)',<Redo2 size={16}/>,()=>editor.chain().focus().redo().run(),false,!editor.can().redo())}
    </div>
    {editor.isActive('table')&&<div className="editor-table-actions"><button onClick={()=>editor.chain().focus().addRowAfter().run()}>+ Baris</button><button onClick={()=>editor.chain().focus().addColumnAfter().run()}>+ Kolom</button><button onClick={()=>editor.chain().focus().deleteRow().run()}>Hapus baris</button><button onClick={()=>editor.chain().focus().deleteColumn().run()}>Hapus kolom</button><button onClick={()=>editor.chain().focus().deleteTable().run()}>Hapus tabel</button></div>}
    <EditorContent editor={editor}/>
    {dialog&&<Modal title={dialog==='link'?'Sisipkan tautan':dialog==='math'?'Sisipkan rumus LaTeX':'Pilih gambar'} onClose={()=>setDialog(null)}><form onSubmit={event=>{event.preventDefault();insert();}} className="stack">
      {dialog==='image'?<><p className="muted">Impor gambar melalui Materi &amp; Dokumen terlebih dahulu. Gambar tetap disimpan sebagai berkas lokal.</p><label>Gambar<select autoFocus value={value} onChange={event=>setValue(event.target.value)}><option value="">Pilih gambar…</option>{images.map(item=><option value={item.id} key={item.id}>{item.data.title}</option>)}</select></label></>:<label>{dialog==='link'?'URL (kosongkan untuk menghapus tautan)':'Rumus, contoh: E = mc^2'}<input autoFocus value={value} onChange={event=>setValue(event.target.value)} maxLength={dialog==='link'?2048:5000}/></label>}
      {error&&<p role="alert" className="error-text">{error}</p>}<div className="row"><button type="button" onClick={()=>setDialog(null)}>Batal</button><button type="submit" className="button primary">Sisipkan</button></div>
    </form></Modal>}
  </>;
}
