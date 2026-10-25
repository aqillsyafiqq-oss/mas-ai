import { test,expect } from '@playwright/test';

test('manual flashcard persists and review updates schedule and history',async({page})=>{
  await page.goto('/');
  await page.getByRole('navigation',{name:'Navigasi utama'}).getByRole('button',{name:'Flashcards',exact:true}).click();
  await page.getByLabel('Nama deck').fill('Biologi dasar');
  await page.getByRole('button',{name:'Buat deck baru',exact:true}).click();
  await page.getByLabel('Pertanyaan',{exact:true}).fill('Apa fungsi mitokondria?');
  await page.getByLabel('Jawaban',{exact:true}).fill('Menghasilkan energi dalam bentuk ATP.');
  await page.getByRole('button',{name:'Tambah kartu',exact:true}).click();
  await expect(page.getByText('Apa fungsi mitokondria?',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Mulai review',exact:true}).click();
  await page.getByRole('button',{name:'Tampilkan jawaban',exact:true}).click();
  await expect(page.getByText('Menghasilkan energi dalam bentuk ATP.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:/Cukup.*1 hari/}).click();
  await expect(page.getByRole('heading',{name:'Review selesai',exact:true})).toBeVisible();
  await page.reload();
  await page.getByRole('navigation',{name:'Navigasi utama'}).getByRole('button',{name:'Flashcards',exact:true}).click();
  await page.getByRole('button',{name:'Biologi dasar',exact:true}).click();
  await expect(page.getByText('Apa fungsi mitokondria?',{exact:true})).toBeVisible();
  await expect(page.getByText(/interval 1 hari/)).toBeVisible();
  await page.getByRole('button',{name:'Riwayat',exact:true}).click();
  await expect(page.getByText(/cukup · interval 1 hari/)).toBeVisible();
});

test('manual multiple choice quiz grades locally and persists an attempt',async({page})=>{
  page.on('dialog',dialog=>dialog.accept());
  await page.goto('/');
  await page.getByRole('navigation',{name:'Navigasi utama'}).getByRole('button',{name:'Latihan Soal',exact:true}).click();
  await page.getByLabel('Nama bank').fill('Matematika dasar');
  await page.getByRole('button',{name:'Buat bank baru',exact:true}).click();
  await page.getByRole('button',{name:'Tambah soal',exact:true}).click();
  await page.getByLabel('Topik',{exact:true}).fill('Aritmetika');
  await page.getByLabel('Pertanyaan',{exact:true}).fill('Berapakah 2 + 2?');
  for (const [letter,value] of [['A','3'],['B','4'],['C','5'],['D','6']]) await page.getByLabel(`Pilihan ${letter}`,{exact:true}).fill(value);
  await page.getByRole('radio',{name:'Pilihan 2 adalah jawaban benar',exact:true}).check();
  await page.getByLabel('Pembahasan',{exact:true}).fill('Dua ditambah dua sama dengan empat.');
  await page.getByRole('button',{name:'Simpan soal',exact:true}).click();
  await page.getByRole('button',{name:'Latih halaman ini',exact:true}).click();
  await page.getByLabel('B. 4',{exact:true}).check();
  await page.getByRole('button',{name:'Selesai & lihat pembahasan',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Hasil latihan',exact:true})).toBeVisible();
  await expect(page.getByText('100%',{exact:true})).toBeVisible();
  await expect(page.getByText('Dua ditambah dua sama dengan empat.',{exact:false})).toBeVisible();
  await page.reload();
  await page.getByRole('navigation',{name:'Navigasi utama'}).getByRole('button',{name:'Latihan Soal',exact:true}).click();
  await page.getByRole('button',{name:'Matematika dasar',exact:true}).click();
  await expect(page.getByRole('button',{name:/100%/})).toBeVisible();
});
