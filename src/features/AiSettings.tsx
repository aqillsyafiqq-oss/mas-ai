import { useEffect, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { KeyRound, ShieldCheck, RefreshCw, Trash2 } from 'lucide-react';
import { useApp } from '../lib/context';
import type { AiConfig } from '../lib/types';

type Model = { name: string; displayName: string };
const initial: AiConfig = { hasKey: false, model: '', freeTierConfirmed: false, language: 'id' };

export default function AiSettings() {
  const { notify } = useApp();
  const [config, setConfig] = useState<AiConfig>(initial);
  const [key, setKey] = useState('');
  const [models, setModels] = useState<Model[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (isTauri()) void invoke<AiConfig>('ai_config').then(setConfig).catch(e => setStatus(String(e)));
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true); setStatus('');
    try { await action(); } catch (error) { setStatus(String(error)); notify(String(error), 'error'); }
    finally { setBusy(false); }
  }
  async function save() {
    await run(async () => {
      const result = await invoke<AiConfig>('ai_save_config', { model: config.model, freeTierConfirmed: config.freeTierConfirmed, language: config.language, key: key || null });
      setConfig(result); setKey(''); setStatus('Pengaturan tersimpan. API key tidak disertakan dalam backup.');
    });
  }
  async function test() {
    await run(async () => {
      const available = await invoke<Model[]>('ai_models'); setModels(available);
      setStatus(available.length ? `Koneksi berhasil. ${available.length} model mendukung generateContent. Periksa harga dan Free Tier sebelum memilih.` : 'Tidak ada model yang tersedia untuk key ini. AI tetap dinonaktifkan.');
      if (config.model && !available.some(m => m.name === config.model)) setConfig(old => ({ ...old, model: '', freeTierConfirmed: false }));
    });
  }
  async function removeKey() {
    if (!window.confirm('Hapus API key Gemini dari Windows Credential Manager?')) return;
    await run(async () => { await invoke('ai_remove_key'); setConfig(old => ({ ...old, hasKey: false, freeTierConfirmed: false })); setKey(''); setStatus('API key dihapus. Fitur offline tetap tersedia.'); });
  }

  return <section className="panel stack" aria-labelledby="gemini-settings-title">
    <div className="row"><KeyRound aria-hidden="true" size={21} /><h2 id="gemini-settings-title">Google Gemini</h2><span className="badge">Opsional</span></div>
    <p className="muted">Catatan tetap lokal. Hanya pertanyaan dan materi yang Anda pilih dikirim ke Google setelah persetujuan pada operasi AI.</p>
    {!isTauri() && <p role="status" className="notice">Pengaturan API key tersedia pada aplikasi desktop Windows. Pratinjau browser tidak menyimpan key.</p>}
    <label className="field">API key
      <input type="password" autoComplete="off" spellCheck={false} value={key} onChange={e => setKey(e.target.value)} placeholder={config.hasKey ? 'Key tersimpan — kosongkan untuk mempertahankan' : 'Tempel API key dari Google AI Studio'} disabled={busy || !isTauri()} />
    </label>
    <p className="muted"><ShieldCheck size={15} aria-hidden="true" /> Key disimpan oleh Windows Credential Manager, terpisah dari database dan backup.</p>
    <div className="toolbar">
      <button className="button primary" disabled={busy || !isTauri()} onClick={() => void save()}>Simpan pengaturan</button>
      <button className="button" disabled={busy || !config.hasKey || !isTauri()} onClick={() => void test()}><RefreshCw size={16} aria-hidden="true" /> Uji koneksi & muat model</button>
      {config.hasKey && <button className="button danger" disabled={busy} onClick={() => void removeKey()}><Trash2 size={16} aria-hidden="true" /> Hapus key</button>}
    </div>
    <label className="field">Model yang dipilih
      <select value={config.model} disabled={busy || !isTauri()} onChange={e => setConfig(old => ({ ...old, model: e.target.value, freeTierConfirmed: false }))}>
        <option value="">Pilih setelah menguji koneksi</option>
        {config.model && !models.some(m => m.name === config.model) && <option value={config.model}>{config.model} (tersimpan; muat ulang untuk memeriksa)</option>}
        {models.map(model => <option key={model.name} value={model.name}>{model.displayName} · {model.name.replace('models/', '')}</option>)}
      </select>
    </label>
    <p className="muted">Daftar model Google tidak menyatakan kelayakan Free Tier atau status billing akun. Aplikasi tidak dapat menjamin biaya nol. Periksa model dan negara Anda pada <a href="https://ai.google.dev/gemini-api/docs/pricing" target="_blank" rel="noreferrer">harga resmi Gemini</a> dan gunakan proyek tanpa billing berbayar jika membutuhkan batas biaya nol. Tidak ada perpindahan model atau aktivasi billing otomatis.</p>
    <label className="row"><input type="checkbox" checked={config.freeTierConfirmed} disabled={!config.model || busy || !isTauri()} onChange={e => setConfig(old => ({ ...old, freeTierConfirmed: e.target.checked }))} /> Saya telah memverifikasi model ini memenuhi Free Tier untuk akun saya dan proyek tidak menggunakan billing berbayar.</label>
    <label className="field">Bahasa jawaban default<select value={config.language} onChange={e => setConfig(old => ({ ...old, language: e.target.value as 'id' | 'en' }))}><option value="id">Bahasa Indonesia</option><option value="en">English</option></select></label>
    <p className="muted">Status: {config.hasKey && config.model && config.freeTierConfirmed ? 'siap meminta AI dengan persetujuan' : 'AI belum diaktifkan'}. Kuota tersisa tidak tersedia melalui API ini; penggunaan token ditampilkan setelah respons jika disediakan Google.</p>
    {(status || busy) && <p role="status" className="notice">{busy ? 'Memproses pengaturan…' : status}</p>}
  </section>;
}
