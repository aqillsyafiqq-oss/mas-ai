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

test('mind map edits survive navigation and reopening',async({page})=>{
 await page.goto('/');const nav=page.getByRole('navigation',{name:'Navigasi utama'});
 await nav.getByRole('button',{name:'Mind Map',exact:true}).click();
 await page.getByLabel('Judul peta baru').fill('Sistem saraf');await page.getByRole('button',{name:'Buat mind map',exact:true}).click();
 await page.getByRole('button',{name:'Tambah cabang',exact:true}).click();
 await page.getByLabel('Label simpul').fill('Neuron');
 await nav.getByRole('button',{name:'Beranda',exact:true}).click();await page.reload();
 await nav.getByRole('button',{name:'Mind Map',exact:true}).click();await page.getByRole('navigation',{name:'Daftar mind map'}).getByRole('button',{name:/Sistem saraf/}).click();
 await expect(page.locator('.react-flow__node').filter({hasText:'Neuron'})).toBeVisible();
 await expect(page.getByLabel('Judul mind map')).toHaveValue('Sistem saraf');
});

test('calendar completion persists and statistics reflect it; theme survives reload',async({page})=>{
 await page.goto('/');const nav=page.getByRole('navigation',{name:'Navigasi utama'});
 await nav.getByRole('button',{name:'Kalender Belajar',exact:true}).click();await page.getByRole('button',{name:'Jadwalkan belajar'}).click();
 await page.getByLabel('Judul',{exact:true}).fill('Sesi audit');
 await page.getByRole('button',{name:'Simpan kegiatan',exact:true}).click();await expect(page.getByRole('heading',{name:'Sesi audit'})).toBeVisible();
 await page.getByRole('button',{name:'Tandai selesai',exact:true}).click();await expect(page.getByRole('button',{name:'Tandai belum selesai'})).toBeVisible();
 await nav.getByRole('button',{name:'Statistik',exact:true}).click();await expect(page.locator('.stats-card').filter({hasText:'Sesi belajar selesai'}).locator('strong')).toHaveText('1');
 await nav.getByRole('button',{name:'Pengaturan',exact:true}).click();await page.getByRole('button',{name:'Terang',exact:true}).click();
 await expect(page.locator('html')).toHaveAttribute('data-theme','light');await page.reload();await expect(page.locator('html')).toHaveAttribute('data-theme','light');
});
