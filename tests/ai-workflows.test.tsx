import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AppContext, type AppContextValue } from '../src/lib/context';
import AiSettings from '../src/features/AiSettings';
import { Summaries } from '../src/features/Ai';
import type { AiConfig } from '../src/lib/types';
const mocks=vi.hoisted(()=>({invoke:vi.fn(),list:vi.fn(),put:vi.fn(),generate:vi.fn()}));
vi.mock('@tauri-apps/api/core',()=>({invoke:mocks.invoke,isTauri:()=>true}));
vi.mock('../src/lib/api',()=>({list:mocks.list,put:mocks.put,generate:mocks.generate}));
const context:AppContextValue={notify:vi.fn(),navigate:vi.fn(),refresh:vi.fn(),refreshKey:0,setNavigationGuard:vi.fn()};
const config:AiConfig={hasKey:true,model:'models/gemini-saved',freeTierConfirmed:true,language:'id'};
function mount(element:React.ReactNode){return render(<AppContext.Provider value={context}>{element}</AppContext.Provider>);}
afterEach(cleanup);
beforeEach(()=>{vi.clearAllMocks();mocks.invoke.mockImplementation(async(command:string)=>{if(command==='ai_config'||command==='ai_save_config')return config;if(command==='ai_models')return [{name:'models/gemini-new',displayName:'New model'}];if(command==='ai_probe_model')return 'Uji berhasil';});mocks.list.mockResolvedValue([]);});
describe('Gemini settings regression',()=>{
 it('retains the saved model if listing omits it; never silently switches',async()=>{
  mount(<AiSettings/>);await waitFor(()=>expect(screen.getByLabelText('Model yang dipilih')).toHaveValue(config.model));
  fireEvent.click(screen.getByRole('button',{name:'Muat daftar model'}));
  await screen.findByText('Model tersimpan tidak muncul dalam daftar. Pilih model tersedia, simpan, lalu uji model.');
  expect(screen.getByLabelText('Model yang dipilih')).toHaveValue(config.model);
  expect(mocks.invoke.mock.calls.some(([cmd])=>cmd==='ai_save_config')).toBe(false);
 });
 it('requires new Free Tier permission after changing model, probes exact draft and saves without replacing key',async()=>{
  mount(<AiSettings/>);await waitFor(()=>expect(screen.getByRole('button',{name:'Muat daftar model'})).toBeEnabled());
  fireEvent.click(screen.getByRole('button',{name:'Muat daftar model'}));await screen.findByRole('option',{name:/New model/});
  fireEvent.change(screen.getByLabelText('Model yang dipilih'),{target:{value:'models/gemini-new'}});
  expect(screen.getByRole('button',{name:'Uji model terpilih'})).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'Uji model terpilih'}));
  await waitFor(()=>expect(mocks.invoke).toHaveBeenCalledWith('ai_probe_model',{model:'models/gemini-new',freeTierConfirmed:true}));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Simpan pengaturan'})).toBeEnabled());fireEvent.click(screen.getByRole('button',{name:'Simpan pengaturan'}));
  await waitFor(()=>expect(mocks.invoke).toHaveBeenCalledWith('ai_save_config',{model:'models/gemini-new',freeTierConfirmed:true,language:'id',key:null}));
 });
 it('clears successful probe status on a failed retry and preserves stored settings',async()=>{
  mount(<AiSettings/>);await waitFor(()=>expect(screen.getByRole('button',{name:'Uji model terpilih'})).toBeEnabled());
  fireEvent.click(screen.getByRole('button',{name:'Uji model terpilih'}));await screen.findByText(/model berhasil menjawab uji/);
  mocks.invoke.mockRejectedValueOnce('Google menolak model (HTTP 404).');
  fireEvent.click(screen.getByRole('button',{name:'Uji model terpilih'}));await screen.findByText('Google menolak model (HTTP 404).');
  expect(screen.queryByText(/model berhasil menjawab uji/)).not.toBeInTheDocument();expect(screen.getByLabelText('Model yang dipilih')).toHaveValue(config.model);
 });
});
it('reopening and editing a summary preserves original source provenance',async()=>{
 const source={id:'note-1',kind:'notes',title:'Original source'};
 const data={title:'Saved summary',text:'Old text',sources:[source],citations:[],model:'models/gemini-saved',style:'Ringkasan Mendalam',generated:true};
 const entity={id:'summary-1',parentId:null,data,revision:1,createdAt:'2026-01-01',updatedAt:'2026-01-01',deletedAt:null};
 mocks.list.mockImplementation(async(kind:string)=>kind==='summaries'?[entity]:[]);mocks.put.mockResolvedValue({...entity,revision:2});
 mount(<Summaries/>);fireEvent.change(await screen.findByLabelText('Ringkasan tersimpan'),{target:{value:'summary-1'}});
 fireEvent.change(screen.getByLabelText('Isi ringkasan'),{target:{value:'Edited text'}});fireEvent.click(screen.getByRole('button',{name:'Simpan ringkasan'}));
 await waitFor(()=>expect(mocks.put).toHaveBeenCalledWith('summaries',expect.objectContaining({text:'Edited text',sources:[source],style:'Ringkasan Mendalam'}),{id:'summary-1',revision:1}));
});
