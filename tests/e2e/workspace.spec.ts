import { test,expect } from '@playwright/test';
test('notebook saves edits across navigation, reload, search and trash recovery',async({page})=>{
  await page.goto('/');
  await page.getByRole('navigation',{name:'Navigasi utama'}).getByRole('button',{name:'Notebook',exact:true}).click();
  await page.getByRole('button',{name:'Halaman baru',exact:true}).click();
  await page.getByRole('textbox',{name:'Judul halaman'}).fill('Konsep gaya Newton');
  await page.locator('.tiptap').fill('Gaya adalah massa dikali percepatan.');
  await page.getByRole('textbox',{name:'Tag halaman'}).fill('fisika, mekanika');
  await page.getByRole('navigation').getByRole('button',{name:'Beranda',exact:true}).click();
  await expect(page.getByRole('button',{name:/Konsep gaya Newton/})).toBeVisible();
  await page.reload();
  await page.getByRole('navigation').getByRole('button',{name:'Notebook',exact:true}).click();
  await page.getByRole('textbox',{name:'Cari catatan'}).fill('mekanika');
  await page.getByRole('button',{name:/Konsep gaya Newton/}).click();
  await expect(page.locator('.tiptap')).toContainText('massa dikali percepatan');
  await page.getByRole('button',{name:'Atur halaman',exact:true}).click();
  await page.getByRole('button',{name:'Hapus',exact:true}).click();
  await page.getByRole('button',{name:'Pindahkan ke sampah',exact:true}).click();
  await page.getByLabel('Tampilan halaman').selectOption('trash');
  await page.getByRole('button',{name:/Konsep gaya Newton/}).click();
  await page.getByRole('button',{name:'Pulihkan halaman',exact:true}).click();
  await expect(page.locator('.tiptap')).toContainText('massa dikali percepatan');
});
test('all main modules open at minimum window size without uncaught errors',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1024,height:700});await page.goto('/');
  for(const label of ['Notebook','AI Tutor','Ringkasan','Mind Map','Flashcards','Latihan Soal','Materi & Dokumen','Kalender Belajar','Statistik','Pengaturan','Beranda']){
    await page.getByRole('navigation',{name:'Navigasi utama'}).getByRole('button',{name:label,exact:true}).click();
    await expect(page.locator('main')).not.toContainText('Bagian ini belum dapat dibuka');
    await expect(page.locator('main h1').first()).toBeVisible();
  }
  expect(errors).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});
