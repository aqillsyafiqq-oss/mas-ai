import { describe,expect,it } from 'vitest';
import { batch,get,list,put,remove,restore } from '../src/lib/api';
describe('persistent development adapter contract',()=>{
  it('preserves updates, searches tags, and rejects lost updates',async()=>{
    const note=await put('notes',{title:'Integral',text:'Luas di bawah kurva',tags:['kalkulus']});
    const saved=await put('notes',{...note.data,title:'Integral tentu'},{id:note.id,revision:note.revision});
    expect((await get('notes',note.id)).data.title).toBe('Integral tentu');
    expect((await list('notes',{query:'kalkulus'})).some(n=>n.id===note.id)).toBe(true);
    await expect(put('notes',{title:'stale'},{id:note.id,revision:note.revision})).rejects.toThrow('berubah');
    await remove('notes',note.id);expect((await list('notes')).some(n=>n.id===note.id)).toBe(false);
    await restore('notes',note.id);expect((await get('notes',note.id)).revision).toBe(saved.revision+2);
  });
  it('rolls back every operation when a batch conflicts',async()=>{
    const deck=await put('decks',{title:'Existing'});const newId=crypto.randomUUID();
    await expect(batch([{kind:'decks',id:newId,data:{title:'Must roll back'}},{kind:'decks',id:deck.id,revision:999,data:{title:'Invalid'}}])).rejects.toThrow();
    await expect(get('decks',newId)).rejects.toThrow('tidak ditemukan');
  });
});
