import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Check, Layers3, Pencil, Plus, Trash2 } from 'lucide-react';
import { batch, list, put, remove } from '../lib/api';
import { useApp } from '../lib/context';
import { isDue, newCard, parseGeneratedCards, scheduleReview } from '../lib/learning';
import type { ReviewData, ReviewRating } from '../lib/learning';
import type { CardData, Entity, Named } from '../lib/types';
import LearningGenerator from '../components/LearningGenerator';
import { useLearningGuard } from '../lib/useLearningGuard';

const ratings: {value:ReviewRating;label:string}[] = [{value:'lupa',label:'Lupa'},{value:'sulit',label:'Sulit'},{value:'cukup',label:'Cukup'},{value:'mudah',label:'Mudah'}];
const message = (error:unknown) => error instanceof Error ? error.message : String(error);
export default function Flashcards() {
  const {notify,refresh} = useApp();
  const [decks,setDecks] = useState<Entity<Named>[]>([]);
  const [deck,setDeck] = useState<Entity<Named>|null>(null);
  const [deckTitle,setDeckTitle] = useState('');
  const [cards,setCards] = useState<Entity<CardData>[]>([]);
  const [reviews,setReviews] = useState<Entity<ReviewData>[]>([]);
  const [page,setPage] = useState(0);
  const [hasMore,setHasMore] = useState(false);
  const [editing,setEditing] = useState<Entity<CardData>|null>(null);
  const [front,setFront] = useState('');
  const [back,setBack] = useState('');
  const [reviewQueue,setReviewQueue] = useState<Entity<CardData>[]|null>(null);
  const [showBack,setShowBack] = useState(false);
  const [reviewed,setReviewed] = useState(0);
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [showAi,setShowAi] = useState(false);
  const [drafts,setDrafts] = useState<CardData[]>([]);
  useLearningGuard(Boolean(front.trim()||back.trim()||drafts.length),busy);
  const loadDecks = useCallback(async () => {setDecks(await list<Named>('decks',{limit:200}));},[]);
  const loadCards = useCallback(async (id:string,offset=0) => {
    setLoading(true);
    try {
      const items = await list<CardData>('cards',{parentId:id,limit:101,offset});
      setCards(items.slice(0,100));setHasMore(items.length>100);
    } finally {setLoading(false);}
  },[]);
  useEffect(()=>{loadDecks().catch(e=>notify(message(e),'error')).finally(()=>setLoading(false));},[loadDecks,notify]);
  useEffect(()=>{if(deck) loadCards(deck.id,page*100).catch(e=>notify(message(e),'error'));},[deck,loadCards,page,notify]);
  function chooseDeck(item:Entity<Named>) {
    if ((front.trim()||back.trim()||drafts.length) && !window.confirm('Ada draf kartu yang belum disimpan. Pindah deck dan buang draf?')) return;
    setDeck(item);setDeckTitle(item.data.title);setPage(0);setEditing(null);setFront('');setBack('');setDrafts([]);setReviewQueue(null);setReviews([]);
  }
  async function createDeck() {
    const title=deckTitle.trim(); if (!title) return;
    setBusy(true);
    try {const item=await put<Named>('decks',{title});await loadDecks();chooseDeck(item);refresh();notify('Deck dibuat.','success');}
    catch(e){notify(message(e),'error');}finally{setBusy(false);}
  }
  async function renameDeck() {
    if(!deck||!deckTitle.trim())return;
    setBusy(true);try {const updated=await put<Named>('decks',{...deck.data,title:deckTitle.trim()},{id:deck.id,revision:deck.revision});setDeck(updated);await loadDecks();notify('Nama deck disimpan.','success');}catch(e){notify(message(e),'error');}finally{setBusy(false);}
  }
  async function saveCard() {
    if(!deck)return;setBusy(true);
    try {
      const initial=newCard(front,back);
      const data=editing?{...editing.data,front:initial.front,back:initial.back}:initial;
      await put<CardData>('cards',data,{id:editing?.id,parentId:deck.id,revision:editing?.revision});
      setEditing(null);setFront('');setBack('');await loadCards(deck.id,page*100);refresh();notify('Kartu disimpan.','success');
    }catch(e){notify(message(e),'error');}finally{setBusy(false);}
  }
  async function deleteCard(card:Entity<CardData>) {
    if(!window.confirm('Hapus kartu ini beserta penggunaannya dalam review berikutnya?'))return;
    setBusy(true);try{await remove('cards',card.id);if(deck)await loadCards(deck.id,page*100);refresh();}catch(e){notify(message(e),'error');}finally{setBusy(false);}
  }
  async function startReview() {
    if(!deck)return;setBusy(true);
    try {
      // Fetch in bounded pages; only due cards retained, maximum 200 per session.
      const due:Entity<CardData>[]=[];let offset=0;
      while(due.length<200) {
        const items=await list<CardData>('cards',{parentId:deck.id,limit:100,offset});
        due.push(...items.filter(c=>isDue(c.data)));if(items.length<100)break;offset+=100;
      }
      setReviewQueue(due.slice(0,200));setShowBack(false);setReviewed(0);
    }catch(e){notify(message(e),'error');}finally{setBusy(false);}
  }
  async function rate(rating:ReviewRating) {
    const current=reviewQueue?.[0];if(!current||busy)return;setBusy(true);
    try {
      const scheduled=scheduleReview(current.data,rating);
      await batch([{kind:'cards',data:scheduled.card,id:current.id,parentId:current.parentId,revision:current.revision},{kind:'reviews',data:scheduled.review,parentId:current.id}]);
      setReviewQueue(queue=>queue?.slice(1)||[]);setReviewed(n=>n+1);setShowBack(false);refresh();
    }catch(e){notify(`Review belum tersimpan: ${message(e)}`,'error');}finally{setBusy(false);}
  }
  async function showHistory(card:Entity<CardData>) {
    setBusy(true);try{setReviews(await list<ReviewData>('reviews',{parentId:card.id,limit:30}));notify(`Riwayat kartu: ${card.data.front.slice(0,50)}`,'info');}catch(e){notify(message(e),'error');}finally{setBusy(false);}
  }
  async function saveDrafts() {
    if(!deck||!drafts.length)return;setBusy(true);
    try {
      const validated=drafts.map(d=>({...newCard(d.front,d.back),generated:true}));
      await batch(validated.map(data=>({kind:'cards' as const,data,parentId:deck.id})));
      setDrafts([]);await loadCards(deck.id,page*100);refresh();notify('Draf AI ditambahkan ke deck.','success');
    }catch(e){notify(message(e),'error');}finally{setBusy(false);}
  }
  const current=reviewQueue?.[0];
  return <div className="stack">
    <header className="page-header"><div><span className="eyebrow">INGAT LEBIH LAMA</span><h1>Flashcards</h1><p className="muted">Belajar sedikit demi sedikit dengan review terjadwal.</p></div><Layers3 size={32}/></header>
    <div className="grid-2" style={{gridTemplateColumns:'minmax(220px, 0.7fr) minmax(0, 2fr)'}}>
      <aside className="panel stack"><h2>Deck saya</h2><label className="field">Nama deck<input maxLength={200} value={deckTitle} onChange={e=>setDeckTitle(e.target.value)} placeholder="Contoh: Anatomi dasar"/></label>
        <button className="button primary" disabled={busy||!deckTitle.trim()} onClick={()=>void createDeck()}><Plus size={16}/>Buat deck baru</button>
        {deck&&<button className="button" disabled={busy||!deckTitle.trim()||deckTitle===deck.data.title} onClick={()=>void renameDeck()}>Simpan nama deck</button>}
        {decks.length===0&&!loading&&<p className="empty">Buat deck pertama, lalu tambahkan pertanyaan dan jawaban.</p>}
        <div className="stack">{decks.map(item=><button className={`button ${deck?.id===item.id?'primary':''}`} key={item.id} onClick={()=>chooseDeck(item)} disabled={busy} style={{justifyContent:'flex-start',textAlign:'left'}}><Layers3 size={16}/>{item.data.title}</button>)}</div>
        {decks.length===200&&<p className="muted">Menampilkan 200 deck terbaru.</p>}
        <p className="muted">SM-2: Lupa mengulang besok; interval keberhasilan dimulai 1 hari, 6 hari, lalu menyesuaikan kemudahan kartu.</p>
      </aside>
      <main className="stack">
        {!deck?<div className="panel empty"><Layers3 size={40}/><h2>Pengetahuan tumbuh melalui pengulangan</h2><p>Pilih atau buat deck untuk mulai belajar. Semua kartu dan review tersimpan lokal.</p></div>:
        reviewQueue!==null?<section className="panel stack"><div className="row"><button className="button" disabled={busy} onClick={()=>{setReviewQueue(null);void loadCards(deck.id,page*100).catch(e=>notify(message(e),'error'));}}><ArrowLeft size={16}/>Kembali</button><span className="badge">{reviewed} selesai · {reviewQueue.length} tersisa</span></div>
          {current?<><p className="muted">{deck.data.title}</p><div className="flashcard-face" style={{padding:'36px 16px',textAlign:'center',minHeight:160,whiteSpace:'pre-wrap'}}><h2>{current.data.front}</h2>{showBack&&<p style={{marginTop:28}}>{current.data.back}</p>}</div>
          {!showBack?<button className="button primary" onClick={()=>setShowBack(true)}>Tampilkan jawaban</button>:<div className="toolbar">{ratings.map(r=><button className="button" key={r.value} disabled={busy} onClick={()=>void rate(r.value)}>{r.label}<small> · {scheduleReview(current.data,r.value).card.interval} hari</small></button>)}</div>}
          <p className="muted">Nilai seberapa baik Anda mengingat jawaban. Jadwal berubah setelah review berhasil disimpan.</p></>:<div className="empty"><Check size={36}/><h2>{reviewed?'Review selesai':'Belum ada kartu jatuh tempo'}</h2><p>{reviewed?`${reviewed} kartu sudah dipelajari. Kembali nanti sesuai jadwal.`:'Tambahkan kartu baru atau tunggu tanggal review berikutnya.'}</p></div>}
        </section>:
        <><section className="panel stack"><div className="row" style={{justifyContent:'space-between'}}><h2>{deck.data.title}</h2><button className="button primary" disabled={busy} onClick={()=>void startReview()}>Mulai review</button></div><p className="muted">{cards.filter(c=>isDue(c.data)).length} jatuh tempo pada halaman ini. Sesi review memeriksa semua kartu, maksimal 200 kartu per sesi.</p>
          <h3>{editing?'Edit kartu':'Kartu baru'}</h3><label className="field">Pertanyaan<textarea value={front} maxLength={10000} onChange={e=>setFront(e.target.value)} rows={3} placeholder="Apa yang ingin Anda ingat?"/></label><label className="field">Jawaban<textarea value={back} maxLength={20000} onChange={e=>setBack(e.target.value)} rows={3} placeholder="Tulis jawaban yang ringkas dan akurat"/></label>
          <div className="toolbar"><button className="button primary" disabled={busy||!front.trim()||!back.trim()} onClick={()=>void saveCard()}>{editing?'Simpan perubahan':'Tambah kartu'}</button>{editing&&<button className="button" onClick={()=>{setEditing(null);setFront('');setBack('');}}>Batal edit</button>}<button className="button" onClick={()=>setShowAi(!showAi)}>{showAi?'Tutup pembuat AI':'Buat dengan AI'}</button></div>
        </section>
        {showAi&&<LearningGenerator operation="cards" onGenerated={text=>setDrafts(parseGeneratedCards(text))}/>}
        {drafts.length>0&&<section className="panel stack"><h3>Periksa {drafts.length} draf AI</h3><p className="muted">Hasil AI dapat salah. Edit sebelum menambahkan ke deck.</p>{drafts.map((draft,index)=><div className="panel stack" key={index}><label className="field">Pertanyaan {index+1}<textarea value={draft.front} onChange={e=>setDrafts(items=>items.map((d,i)=>i===index?{...d,front:e.target.value}:d))}/></label><label className="field">Jawaban<textarea value={draft.back} onChange={e=>setDrafts(items=>items.map((d,i)=>i===index?{...d,back:e.target.value}:d))}/></label><button className="button danger" onClick={()=>setDrafts(items=>items.filter((_,i)=>i!==index))}>Buang draf ini</button></div>)}<div className="toolbar"><button className="button primary" disabled={busy} onClick={()=>void saveDrafts()}>Simpan semua draf</button><button className="button" onClick={()=>setDrafts([])}>Buang semua draf</button></div></section>}
        <section className="panel stack"><h3>Kartu dalam deck</h3>{loading?<p role="status">Memuat kartu…</p>:cards.length===0?<p className="empty">Belum ada kartu pada halaman ini.</p>:cards.map(card=><article className="panel stack" key={card.id}><strong style={{whiteSpace:'pre-wrap'}}>{card.data.front}</strong><p className="muted" style={{whiteSpace:'pre-wrap'}}>{card.data.back}</p><span className="badge">{isDue(card.data)?'Saatnya review':`Review ${new Date(card.data.due).toLocaleDateString('id-ID')}`} · interval {card.data.interval} hari{card.data.generated?' · Dibuat AI':''}</span><div className="toolbar"><button className="button" disabled={busy} onClick={()=>{setEditing(card);setFront(card.data.front);setBack(card.data.back);window.scrollTo({top:0,behavior:'instant'});}}><Pencil size={14}/>Edit</button><button className="button" disabled={busy} onClick={()=>void showHistory(card)}>Riwayat</button><button className="button danger" disabled={busy} onClick={()=>void deleteCard(card)}><Trash2 size={14}/>Hapus</button></div></article>)}<div className="toolbar"><button className="button" disabled={page===0||busy} onClick={()=>setPage(n=>n-1)}>Sebelumnya</button><span>Halaman {page+1}</span><button className="button" disabled={!hasMore||busy} onClick={()=>setPage(n=>n+1)}>Berikutnya</button></div></section>
        {reviews.length>0&&<section className="panel stack"><h3>30 review terbaru pada kartu terpilih</h3>{reviews.map(review=><p key={review.id}>{new Date(review.data.reviewedAt).toLocaleString('id-ID')} · {review.data.rating} · interval {review.data.interval} hari</p>)}</section>}</>}
      </main>
    </div>
  </div>;
}
