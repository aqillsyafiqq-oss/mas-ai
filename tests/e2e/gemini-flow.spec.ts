import {test,expect} from '@playwright/test';

test('simulated desktop: save dummy key, list/select/save model, close/reopen and receive Tutor generateContent answer',async({context,page})=>{
 // TEST ONLY. Production never stores credentials in localStorage. This stub keeps
 // only hasKey, not even the dummy key value, across a fresh browser window.
 await context.addInitScript(()=>{
  Object.defineProperty(window,'isTauri',{value:true});
  const read=()=>JSON.parse(localStorage.getItem('test-ai-config')??'{"hasKey":false,"model":"","freeTierConfirmed":false,"language":"id"}');
  Object.defineProperty(window,'__TAURI_INTERNALS__',{value:{invoke:async(command:string,args:Record<string,unknown>={})=>{
   const history=JSON.parse(localStorage.getItem('test-commands')??'[]');history.push({command,model:args.model});localStorage.setItem('test-commands',JSON.stringify(history));
   if(command==='ai_config')return read();
   if(command==='ai_save_config'){
    const old=read();const saved={hasKey:!!args.key||old.hasKey,model:args.model,freeTierConfirmed:args.freeTierConfirmed,language:args.language};localStorage.setItem('test-ai-config',JSON.stringify(saved));return saved;
   }
   if(command==='ai_models'){if(!read().hasKey)throw 'Key belum tersimpan';return [{name:'models/gemini-simulated',displayName:'Simulated Gemini'}];}
   if(command==='ai_generate'){
    const saved=read();if(!saved.hasKey||!saved.freeTierConfirmed||saved.model!=='models/gemini-simulated')throw 'Konfigurasi belum tersimpan';
    const request=args.request as {consent:boolean;prompt:string};if(!request.consent)throw 'Persetujuan diperlukan';
    const failure=localStorage.getItem('test-next-failure');if(failure)throw failure;
    return {text:'Jawaban simulasi generateContent: gaya adalah massa dikali percepatan.',model:saved.model,citations:[]};
   }
   if(command==='entity_count')return 0;
   if(command==='entity_list')return [];
   if(command==='storage_info')return {databaseBytes:0,attachmentBytes:0};
   if(command==='entity_put')return {id:'conversation-simulated',data:args.data,parentId:null,revision:1,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),deletedAt:null};
   throw `Unexpected test command ${command}`;
  }}});
 });
 await page.goto('/');
 await page.getByRole('navigation',{name:'Navigasi utama'}).getByRole('button',{name:'Pengaturan',exact:true}).click();
 await page.getByLabel('API key',{exact:true}).fill('dummy-key-never-real');await page.getByRole('button',{name:'Simpan pengaturan',exact:true}).click();
 await expect(page.getByRole('button',{name:'Muat daftar model'})).toBeEnabled();await page.getByRole('button',{name:'Muat daftar model'}).click();
 await page.getByLabel('Model yang dipilih').selectOption('models/gemini-simulated');await page.getByRole('checkbox').check();
 await page.getByRole('button',{name:'Simpan pengaturan',exact:true}).click();await expect(page.getByText(/AI Tutor memakai pengaturan yang sudah tersimpan/)).toBeVisible();
 await page.close();const reopened=await context.newPage();await reopened.goto('/');
 await reopened.getByRole('navigation',{name:'Navigasi utama'}).getByRole('button',{name:'AI Tutor',exact:true}).click();
 await expect(reopened.getByText(/Model tersimpan: models\/gemini-simulated/)).toBeVisible();
 await reopened.getByLabel('Pertanyaan Anda').fill('Apa itu gaya?');await reopened.getByRole('checkbox').check();await reopened.getByRole('button',{name:'Kirim ke Gemini'}).click();
 await expect(reopened.getByText('Jawaban simulasi generateContent: gaya adalah massa dikali percepatan.',{exact:true})).toBeVisible();
 // A listed model may later return 404. No fallback, no key/model overwrite, no fake answer.
 for(const error of ['Google menolak model (HTTP 404).','Tidak dapat menghubungi Google. Periksa koneksi internet atau firewall.']){
  await reopened.evaluate(value=>localStorage.setItem('test-next-failure',value),error);
  await reopened.getByLabel('Pertanyaan Anda').fill('Pertanyaan berikutnya');await reopened.getByRole('checkbox').check();await reopened.getByRole('button',{name:'Kirim ke Gemini'}).click();
  await expect(reopened.locator('main').getByRole('alert')).toHaveText(error);
 }
 const result=await reopened.evaluate(()=>({config:JSON.parse(localStorage.getItem('test-ai-config')!),commands:JSON.parse(localStorage.getItem('test-commands')!),stored:JSON.stringify(localStorage)}));
 expect(result.config.model).toBe('models/gemini-simulated');expect(result.config.hasKey).toBe(true);expect(result.stored).not.toContain('dummy-key-never-real');
 expect(result.commands.filter((c:{command:string})=>c.command==='ai_generate')).toHaveLength(3);
 expect(result.commands.filter((c:{command:string})=>c.command==='ai_save_config')).toHaveLength(2);
});
