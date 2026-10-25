import { invoke, isTauri } from '@tauri-apps/api/core';
import type { AiRequest, AiResult, Entity, EntityKind, ListOptions } from './types';

export const desktop = isTauri();
const kinds: EntityKind[] = ['subjects','notebooks','sections','notes','tags','attachments','conversations','summaries','decks','cards','reviews','quizzes','questions','attempts','mindmaps','sessions','settings'];
export interface PutOptions {id?: string;parentId?: string|null;revision?: number}
export interface Operation extends PutOptions {kind:EntityKind;data:unknown}
let browserDb: Promise<IDBDatabase> | undefined;
function database() {
  browserDb ??= new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('mas-ai-development-v1',1);
    request.onupgradeneeded=()=>{ for(const kind of kinds) request.result.createObjectStore(kind,{keyPath:'id'}); };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(new Error('Penyimpanan browser tidak tersedia. Gunakan aplikasi desktop.'));
  });
  return browserDb;
}
function request<T>(req:IDBRequest<T>):Promise<T>{return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
function completed(tx:IDBTransaction){return new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('Transaksi dibatalkan.'));});}
export function nativeCommand<T>(command:string,args?:Record<string,unknown>):Promise<T>{
  if(!desktop) return Promise.reject(new Error('Fitur ini memerlukan aplikasi desktop AQIL AI.'));
  return invoke<T>(command,args);
}
export async function list<T=Record<string,unknown>>(kind:EntityKind,options:ListOptions={}):Promise<Entity<T>[]> {
  if(desktop) return invoke('entity_list',{kind,options});
  const db=await database();
  const rows=await request(db.transaction(kind).objectStore(kind).getAll()) as Entity<T>[];
  const query=options.query?.toLocaleLowerCase();
  return rows.filter(x=>(options.includeDeleted||!x.deletedAt)&&(!options.parentId||x.parentId===options.parentId)&&(!query||JSON.stringify(x.data).toLocaleLowerCase().includes(query)))
    .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id)).slice(options.offset??0,(options.offset??0)+Math.min(options.limit??200,500));
}
export async function all<T=Record<string,unknown>>(kind:EntityKind,options:Omit<ListOptions,'offset'|'limit'>={}):Promise<Entity<T>[]> {
  const rows:Entity<T>[]=[];
  for(let offset=0;;offset+=500){const page=await list<T>(kind,{...options,limit:500,offset});rows.push(...page);if(page.length<500)return rows;}
}
export async function count(kind:EntityKind):Promise<number>{
  if(desktop)return invoke('entity_count',{kind});
  const db=await database();const rows=await request(db.transaction(kind).objectStore(kind).getAll()) as Entity[];return rows.filter(row=>!row.deletedAt).length;
}
export async function get<T=Record<string,unknown>>(kind:EntityKind,id:string):Promise<Entity<T>> {
  if(desktop) return invoke('entity_get',{kind,id});
  const db=await database();const row=await request(db.transaction(kind).objectStore(kind).get(id));
  if(!row) throw new Error('Data tidak ditemukan.');return row;
}
export async function batch(operations:Operation[]):Promise<Entity[]> {
  if(desktop) return invoke('entity_batch',{operations:operations.map(op=>({...op,clearParent:op.parentId===null}))});
  if(!operations.length)return [];
  const db=await database();const tx=db.transaction([...new Set(operations.map(o=>o.kind))],'readwrite');
  const done=completed(tx);const results:Entity[]=[];
  try{
    for(const op of operations){
      const table=tx.objectStore(op.kind);const id=op.id??crypto.randomUUID();const old=await request(table.get(id)) as Entity|undefined;
      if(old&&op.revision!==old.revision) throw new Error('Data berubah di tempat lain. Buka ulang sebelum menyimpan.');
      const now=new Date().toISOString();
      const row:Entity={id,parentId:op.parentId===undefined?(old?.parentId??null):op.parentId,data:op.data as Record<string,unknown>,createdAt:old?.createdAt??now,updatedAt:now,revision:(old?.revision??0)+1,deletedAt:old?.deletedAt??null};
      await request(table.put(row));results.push(row);
    }
    await done;return results;
  }catch(error){try{tx.abort();}catch{/* already ended */}await done.catch(()=>{});throw error;}
}
export async function put<T>(kind:EntityKind,data:T,options:PutOptions={}):Promise<Entity<T>> {
  if(desktop) return invoke('entity_put',{kind,data,...options,clearParent:options.parentId===null});
  return (await batch([{kind,data,...options}]))[0] as Entity<T>;
}
async function deletion(kind:EntityKind,id:string,deleted:boolean){
  if(desktop)return invoke<void>(deleted?'entity_delete':'entity_restore',{kind,id});
  const db=await database();const tx=db.transaction(kind,'readwrite');const done=completed(tx);const table=tx.objectStore(kind);const row=await request(table.get(id)) as Entity|undefined;
  if(row){row.deletedAt=deleted?new Date().toISOString():null;row.updatedAt=new Date().toISOString();row.revision++;table.put(row);}await done;
}
export const remove=(kind:EntityKind,id:string)=>deletion(kind,id,true);
export const restore=(kind:EntityKind,id:string)=>deletion(kind,id,false);
export const generate=(request:AiRequest)=>nativeCommand<AiResult>('ai_generate',{request});
export async function exportFile(filename:string,content:string|Uint8Array,mime='text/plain'):Promise<void>{
  const bytes=typeof content==='string'?new TextEncoder().encode(content):content;
  if(desktop){await nativeCommand('export_file',{filename,bytes:Array.from(bytes)});return;}
  const url=URL.createObjectURL(new Blob([bytes as BlobPart],{type:mime}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
