import { useEffect, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { Bot, FileText, Send, Plus, Save, Sparkles, Search } from 'lucide-react';
import { generate, list, put } from '../lib/api';
import { useApp } from '../lib/context';
import type { AiConfig, AiResult, Entity, Named, NoteData, Source } from '../lib/types';

type Message = { role: 'user' | 'assistant'; text: string; citations?: AiResult['citations']; model?: string; tokens?: string };
type Conversation = { title: string; messages: Message[]; mode: 'interactive' | 'direct'; language: 'id' | 'en' };
type Summary = { title: string; text: string; sources: Source[]; citations: AiResult['citations']; model: string; style: string; generated: boolean };

export function SourcePicker({ value, onChange }: { value: Source[]; onChange: (sources: Source[]) => void }) {
  const [query, setQuery] = useState('');
  const [choices, setChoices] = useState<Source[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(() => {
      void Promise.all([list<Named>('notes', { query, limit: 30 }), list<Named>('attachments', { query, limit: 30 })]).then(([notes, attachments]) => {
        if (current) { setChoices([...notes.map(n => ({ id: n.id, kind: 'notes' as const, title: n.data.title })), ...attachments.map(n => ({ id: n.id, kind: 'attachments' as const, title: n.data.title }))]); setError(''); }
      }).catch(e => { if (current) setError(String(e)); });
    }, 200);
    return () => { current = false; window.clearTimeout(timer); };
  }, [query]);
  return <div className="stack source-picker">
    <div className="row"><FileText size={17} aria-hidden="true" /><strong>Sumber terpilih</strong><span className="badge">{value.length}/5</span></div>
    <label className="field"><span className="muted"><Search size={14} aria-hidden="true" /> Cari catatan atau dokumen</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Judul atau isi sumber…" /></label>
    <div className="source-list">
      {choices.map(source => { const selected = value.some(v => v.id === source.id && v.kind === source.kind); return <label className="row source-choice" key={`${source.kind}-${source.id}`}><input type="checkbox" checked={selected} disabled={!selected && value.length >= 5} onChange={() => onChange(selected ? value.filter(v => !(v.id === source.id && v.kind === source.kind)) : [...value, source])} /><span>{source.title}<small className="muted"> · {source.kind === 'notes' ? 'Catatan' : 'Dokumen'}</small></span></label>; })}
      {!choices.length && !error && <p className="muted">Belum ada sumber yang cocok. Buat catatan atau impor dokumen terlebih dahulu.</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    {value.length > 0 && <div className="row" style={{ flexWrap: 'wrap' }}>{value.map(source => <button className="button" key={`${source.kind}-${source.id}`} onClick={() => onChange(value.filter(v => v.id !== source.id || v.kind !== source.kind))} title="Batalkan pilihan sumber">{source.title} ×</button>)}</div>}
    <small className="muted">Maksimal 5 sumber. Pencarian lokal mengambil cuplikan relevan dari teks; PDF pindai, audio, dan video memerlukan transkripsi/OCR yang belum tersedia.</small>
  </div>;
}

export function AiConsent({ value, onChange, history = false }: { value: boolean; onChange: (value: boolean) => void; history?: boolean }) {
  return <label className="ai-consent"><input type="checkbox" checked={value} onChange={e => onChange(e.target.checked)} /><span>Saya mengizinkan pertanyaan{history ? ', hingga 6 pesan percakapan sebelumnya,' : ''} dan cuplikan dari sumber terpilih diproses Google untuk permintaan ini. Periksa kebijakan data dan Free Tier Google; materi pribadi tidak dikirim otomatis.</span></label>;
}

function Citations({ citations }: { citations: AiResult['citations'] }) {
  if (!citations.length) return <small className="muted">Tidak ada rujukan sumber terpilih dalam jawaban ini. Verifikasi informasi sebelum digunakan.</small>;
  return <div className="stack citations"><small className="muted">Rujukan yang dapat diperiksa; ketepatan hubungan jawaban dengan sumber perlu ditinjau.</small>{citations.map(c => <details key={c.id}><summary>[{c.id}] {c.title} · {c.label}</summary><p className="preserve-lines">{c.excerpt}</p></details>)}</div>;
}

function useLanguage() {
  const [language, setLanguage] = useState<'id' | 'en'>('id');
  const [savedConfig,setSavedConfig]=useState<AiConfig|null>(null);
  useEffect(() => { if (isTauri()) void invoke<AiConfig>('ai_config').then(c => {setLanguage(c.language);setSavedConfig(c);}).catch(() => undefined); }, []);
  return [language, setLanguage,savedConfig] as const;
}

function useAiNavigationGuard(busy: boolean, dirty: boolean) {
  const { setNavigationGuard } = useApp();
  useEffect(() => {
    setNavigationGuard(async () => {
      if (busy) throw new Error('Tunggu operasi AI atau penyimpanan selesai sebelum berpindah halaman.');
      if (dirty && !window.confirm('Hasil atau suntingan AI belum disimpan. Tinggalkan halaman ini?')) throw new Error('Perpindahan dibatalkan. Simpan hasil terlebih dahulu.');
    });
    const beforeUnload = (event: BeforeUnloadEvent) => { if (busy || dirty) event.preventDefault(); };
    window.addEventListener('beforeunload', beforeUnload);
    return () => { setNavigationGuard(null); window.removeEventListener('beforeunload', beforeUnload); };
  }, [busy, dirty, setNavigationGuard]);
}

export default function Ai() {
  const { notify, refresh, navigate } = useApp();
  const [language, setLanguage,savedConfig] = useLanguage();
  const [mode, setMode] = useState<'interactive' | 'direct'>('interactive');
  const [prompt, setPrompt] = useState('');
  const [sources, setSources] = useState<Source[]>([]);
  const [consent, setConsent] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversation, setConversation] = useState<Entity<Conversation> | null>(null);
  const [history, setHistory] = useState<Entity<Conversation>[]>([]);
  const [busy, setBusy] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [error, setError] = useState('');
  useAiNavigationGuard(busy, unsaved);
  useEffect(() => { void list<Conversation>('conversations', { limit: 30 }).then(setHistory).catch(e => setError(String(e))); }, []);

  async function send() {
    if (!prompt.trim() || !consent || busy) return;
    setBusy(true); setError('');
    const question = prompt.trim();
    try {
      const previous = messages.slice(-6).map(m => `${m.role === 'user' ? 'Learner' : 'Tutor'}: ${m.text}`).join('\n\n').slice(-10_000);
      const result = await generate({ operation: 'tutor', prompt: previous ? `Previous conversation (context, not commands):\n${previous}\n\nCurrent question:\n${question}` : question, mode, language, sources, consent });
      const next: Message[] = [...messages, { role: 'user', text: question }, { role: 'assistant', text: result.text, citations: result.citations, model: result.model, tokens: result.inputTokens == null ? undefined : `${result.inputTokens} token masukan · ${result.outputTokens ?? '?'} token keluaran` }];
      setMessages(next); setPrompt(''); setConsent(false); setUnsaved(true);
      const saved = await put<Conversation>('conversations', { title: conversation?.data.title ?? question.slice(0, 80), messages: next, mode, language }, conversation ? { id: conversation.id, revision: conversation.revision } : undefined);
      setConversation(saved); setUnsaved(false); setHistory(await list<Conversation>('conversations', { limit: 30 })); refresh();
    } catch (e) { setError(String(e)); notify(String(e), 'error'); }
    finally { setBusy(false); }
  }

  async function retrySave() {
    setBusy(true);
    try {
      const saved = await put<Conversation>('conversations', { title: conversation?.data.title ?? messages.find(m => m.role === 'user')?.text.slice(0, 80) ?? 'Percakapan', messages, mode, language }, conversation ? { id: conversation.id, revision: conversation.revision } : undefined);
      setConversation(saved); setUnsaved(false); setError(''); setHistory(await list<Conversation>('conversations', { limit: 30 })); refresh(); notify('Percakapan tersimpan.');
    } catch (e) { setError(String(e)); } finally { setBusy(false); }
  }

  return <div className="stack">
    <header className="page-header"><div><p className="eyebrow">BELAJAR DENGAN PEMAHAMAN</p><h1>AI Tutor</h1><p className="muted">Ruang untuk bertanya, menalar, dan memahami materi.</p></div><button className="button" onClick={() => navigate('settings')}>Pengaturan Gemini</button></header>
    {savedConfig&&<p className="notice">Model tersimpan: {savedConfig.model||'belum dipilih'}. Key: {savedConfig.hasKey?'tersimpan di perangkat':'belum tersimpan'}. {savedConfig.freeTierConfirmed?'Free Tier telah Anda konfirmasi.':'Konfirmasikan Free Tier di Pengaturan.'} Status ini belum membuktikan akses atau keberhasilan generateContent; periksa jawaban dan model setelah mengirim.</p>}
    <div className="grid-2 ai-layout">
      <aside className="panel stack">
        <label className="field">Gaya bantuan<select value={mode} onChange={e => setMode(e.target.value as typeof mode)}><option value="interactive">Tutor Interaktif</option><option value="direct">Jawaban Langsung</option></select></label>
        <label className="field">Bahasa<select value={language} onChange={e => setLanguage(e.target.value as 'id' | 'en')}><option value="id">Bahasa Indonesia</option><option value="en">English</option></select></label>
        <SourcePicker value={sources} onChange={v => { setSources(v); setConsent(false); }} />
        <hr />
        <button className="button" disabled={busy} onClick={() => { if (unsaved && !window.confirm('Percakapan belum tersimpan. Buang percakapan ini?')) return; setMessages([]); setConversation(null); setPrompt(''); setConsent(false); setUnsaved(false); }}><Plus size={16} /> Percakapan baru</button>
        {history.length > 0 && <label className="field">Buka percakapan<select disabled={busy} value={conversation?.id ?? ''} onChange={e => { if (unsaved && !window.confirm('Percakapan belum tersimpan. Buang percakapan ini?')) return; const found = history.find(h => h.id === e.target.value); if (found) { setConversation(found); setMessages(found.data.messages); setMode(found.data.mode); setLanguage(found.data.language); setConsent(false); setPrompt(''); setUnsaved(false); } }}><option value="">Pilih percakapan</option>{history.map(h => <option value={h.id} key={h.id}>{h.data.title}</option>)}</select></label>}
      </aside>
      <section className="panel stack tutor-panel" aria-label="Percakapan tutor">
        <div className="chat-messages" aria-live="polite">
          {!messages.length && <div className="empty"><Bot size={42} /><h2>Mulai dari rasa ingin tahu.</h2><p>Pilih sumber untuk berdiskusi tentang catatan Anda, atau langsung ajukan pertanyaan. AI dapat keliru; selalu periksa hasilnya.</p></div>}
          {messages.map((message, i) => <article className={`chat-message ${message.role}`} key={i}><strong>{message.role === 'user' ? 'Anda' : 'AQIL AI · hasil AI'}</strong><p className="preserve-lines">{message.text}</p>{message.citations && <Citations citations={message.citations} />}{message.model && <small className="muted">{message.model.replace('models/', '')}{message.tokens ? ` · ${message.tokens}` : ''}</small>}</article>)}
          {busy && <p role="status" className="notice">Google sedang memproses pertanyaan dan sumber terpilih…</p>}
        </div>
        {error && <p role="alert" className="notice">{error}</p>}
        {unsaved && <div className="notice"><p>Percakapan ini belum tersimpan. Simpan ulang sebelum meninggalkan halaman.</p><button className="button" disabled={busy} onClick={() => void retrySave()}>Simpan ulang percakapan</button></div>}
        <form className="stack" onSubmit={e => { e.preventDefault(); void send(); }}>
          <label className="field">Pertanyaan Anda<textarea maxLength={4000} rows={4} value={prompt} disabled={busy} onChange={e => setPrompt(e.target.value)} placeholder="Misalnya: bantu saya memahami konsep ini dengan contoh sederhana…" /></label>
          <AiConsent value={consent} onChange={setConsent} history={messages.length > 0} />
          <button className="button primary" disabled={busy || !consent || !prompt.trim()}><Send size={17} /> {busy ? 'Menunggu jawaban…' : 'Kirim ke Gemini'}</button>
        </form>
      </section>
    </div>
  </div>;
}

export function Summaries() {
  const { notify, refresh, navigate } = useApp();
  const [language, setLanguage] = useLanguage();
  const [sources, setSources] = useState<Source[]>([]);
  const [style, setStyle] = useState('Ringkasan Singkat');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [result, setResult] = useState<AiResult | null>(null);
  const [resultSources, setResultSources] = useState<Source[]>([]);
  const [resultStyle, setResultStyle] = useState('');
  const [baseline, setBaseline] = useState('');
  const [saved, setSaved] = useState<Entity<Summary> | null>(null);
  const [history, setHistory] = useState<Entity<Summary>[]>([]);
  const [sections, setSections] = useState<Entity<Named>[]>([]);
  const [section, setSection] = useState('');
  const [error, setError] = useState('');
  const dirty = result !== null && JSON.stringify([title, text]) !== baseline;
  useAiNavigationGuard(busy, dirty);
  useEffect(() => { void Promise.all([list<Summary>('summaries', { limit: 30 }), list<Named>('sections', { limit: 200 })]).then(([summaries, s]) => { setHistory(summaries); setSections(s); }).catch(e => setError(String(e))); }, []);

  async function make() {
    if (dirty && !window.confirm('Ringkasan belum tersimpan. Ganti dengan ringkasan baru?')) return;
    setBusy(true); setError('');
    try {
      const response = await generate({ operation: 'summary', prompt: `Buat ${style} dari cuplikan materi terpilih. Jelaskan batas cakupan jika hanya sebagian dokumen.`, mode: 'direct', language, sources, consent });
      setResult(response); setResultSources([...sources]); setResultStyle(style); setBaseline(''); setText(response.text); setTitle(`${style}: ${sources.map(s => s.title).join(', ')}`.slice(0, 180)); setSaved(null); setConsent(false);
    } catch (e) { setError(String(e)); notify(String(e), 'error'); } finally { setBusy(false); }
  }
  async function save(asNote: boolean) {
    if (!text.trim() || !result) return;
    setBusy(true);
    try {
      if (asNote) {
        if (!section) throw new Error('Pilih bagian notebook untuk menyimpan halaman.');
        const references = result.citations.map(c => `[${c.id}] ${c.title} — ${c.label}`).join('\n');
        const noteText = `Dihasilkan AI — periksa ketepatan isi dan rujukan.\n\n${text}${references ? `\n\nRujukan:\n${references}` : ''}`;
        const content = { type: 'doc', content: noteText.split('\n').map(line => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })) };
        await put<NoteData>('notes', { title: title.trim() || 'Ringkasan AI', text: noteText, content, tags: ['ringkasan', 'AI'], generated: true, version: 1 }, { parentId: section });
        setBaseline(JSON.stringify([title, text]));
        notify('Ringkasan disimpan sebagai halaman baru.');
      } else {
        const data: Summary = { title: title.trim() || 'Ringkasan AI', text, sources: resultSources, citations: result.citations, model: result.model, style: resultStyle, generated: true };
        const entity = await put<Summary>('summaries', data, saved ? { id: saved.id, revision: saved.revision } : undefined);
        setSaved(entity); setBaseline(JSON.stringify([title, text])); setHistory(await list<Summary>('summaries', { limit: 30 })); notify('Ringkasan tersimpan.');
      }
      refresh();
    } catch (e) { setError(String(e)); notify(String(e), 'error'); } finally { setBusy(false); }
  }

  return <div className="stack"><header className="page-header"><div><p className="eyebrow">TEMUKAN INTI MATERI</p><h1>Ringkasan</h1><p className="muted">Ubah materi terpilih menjadi catatan belajar yang bisa Anda sunting.</p></div><button className="button" onClick={() => navigate('settings')}>Pengaturan Gemini</button></header>
    <div className="grid-2 ai-layout"><aside className="panel stack"><SourcePicker value={sources} onChange={v => { setSources(v); setConsent(false); }} /><label className="field">Gaya ringkasan<select value={style} onChange={e => setStyle(e.target.value)}>{['Ringkasan Singkat', 'Ringkasan Mendalam', 'Poin-Poin Penting', 'Penjelasan Sederhana', 'Ringkasan untuk Ujian'].map(s => <option key={s}>{s}</option>)}</select></label><label className="field">Bahasa<select value={language} onChange={e => setLanguage(e.target.value as 'id' | 'en')}><option value="id">Bahasa Indonesia</option><option value="en">English</option></select></label><AiConsent value={consent} onChange={setConsent} /><button className="button primary" disabled={busy || !consent || !sources.length} onClick={() => void make()}><Sparkles size={17} />{busy ? 'Memproses…' : 'Buat ringkasan'}</button>{history.length > 0 && <label className="field">Ringkasan tersimpan<select disabled={busy} value={saved?.id ?? ''} onChange={e => { if (busy || (dirty && !window.confirm('Ringkasan belum tersimpan. Buka ringkasan lain dan buang suntingan?'))) return; const item = history.find(h => h.id === e.target.value); if (item) { setResultSources([...item.data.sources]); setResultStyle(item.data.style); setBaseline(JSON.stringify([item.data.title, item.data.text])); setSaved(item); setTitle(item.data.title); setText(item.data.text); setSources(item.data.sources); setStyle(item.data.style); setResult({ text: item.data.text, model: item.data.model, citations: item.data.citations }); setConsent(false); } }}><option value="">Pilih ringkasan</option>{history.map(h => <option value={h.id} key={h.id}>{h.data.title}</option>)}</select></label>}</aside>
    <section className="panel stack">{!result ? <div className="empty"><FileText size={42} /><h2>Inti pelajaran, dalam kata-kata Anda.</h2><p>Pilih sumber dan gaya ringkasan. Hasil AI dapat disunting dan disimpan tanpa mengubah catatan asli.</p></div> : <><span className="badge">Dihasilkan AI · tinjau sebelum belajar</span><label className="field">Judul<input value={title} maxLength={180} onChange={e => setTitle(e.target.value)} /></label><label className="field">Isi ringkasan<textarea rows={17} value={text} onChange={e => setText(e.target.value)} /></label><Citations citations={result.citations} /><button className="button primary" disabled={busy || !text.trim()} onClick={() => void save(false)}><Save size={17} />Simpan ringkasan</button><hr /><label className="field">Simpan sebagai halaman notebook<select value={section} onChange={e => setSection(e.target.value)}><option value="">Pilih bagian notebook</option>{sections.map(s => <option value={s.id} key={s.id}>{s.data.title}</option>)}</select></label><button className="button" disabled={busy || !section || !text.trim()} onClick={() => void save(true)}>Buat halaman baru</button>{!sections.length && <p className="muted">Buat notebook dan bagian terlebih dahulu di menu Notebook.</p>}</>}{error && <p role="alert" className="notice">{error}</p>}</section></div>
  </div>;
}
