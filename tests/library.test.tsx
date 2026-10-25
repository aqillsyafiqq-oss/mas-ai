import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import Library from '../src/features/Library';
import {AppContext,type AppContextValue} from '../src/lib/context';
const api=vi.hoisted(()=>({list:vi.fn(),nativeCommand:vi.fn(),put:vi.fn(),remove:vi.fn()}));
vi.mock('../src/lib/api',()=>({...api,desktop:true}));
afterEach(cleanup);
const value:AppContextValue={notify:vi.fn(),navigate:vi.fn(),refresh:vi.fn(),refreshKey:0,setNavigationGuard:vi.fn()};
it('renames attachments through the safe command without reloading media per title keystroke',async()=>{
 const item={id:'file-1',revision:2,parentId:null,data:{title:'Original',size:10,mime:'text/plain',text:'Text',extraction:'teks'}};
 api.list.mockImplementation(async(kind:string)=>kind==='attachments'?[item]:[]);
 api.nativeCommand.mockImplementation(async(command:string)=>command==='attachment_read'?{bytes:[65],mime:'text/plain'}:{...item,revision:3,data:{...item.data,title:'Renamed'}});
 render(<AppContext.Provider value={value}><Library/></AppContext.Provider>);
 fireEvent.click(await screen.findByRole('button',{name:'Original'}));await waitFor(()=>expect(api.nativeCommand).toHaveBeenCalledWith('attachment_read',{id:'file-1'}));
 fireEvent.change(screen.getByLabelText('Judul'),{target:{value:'Renamed'}});fireEvent.click(screen.getByRole('button',{name:'Simpan judul'}));
 await waitFor(()=>expect(api.nativeCommand).toHaveBeenCalledWith('attachment_rename',{id:'file-1',title:'Renamed',revision:2}));
 expect(api.put).not.toHaveBeenCalled();expect(api.nativeCommand.mock.calls.filter(([cmd])=>cmd==='attachment_read')).toHaveLength(1);
});
