import { useEffect } from 'react';
import { useApp } from './context';

/** Prevents accidental route changes while an operation or unsaved learning session is active. */
export function useLearningGuard(dirty:boolean,busy:boolean) {
  const {setNavigationGuard}=useApp();
  useEffect(()=>{
    setNavigationGuard(async()=>{
      if(busy)throw new Error('Tunggu sampai operasi penyimpanan selesai.');
      if(dirty&&!window.confirm('Ada draf atau sesi latihan yang belum disimpan. Tinggalkan halaman dan buang perubahan?'))throw new Error('Tetap di halaman; perubahan belum dibuang.');
    });
    const beforeUnload=(event:BeforeUnloadEvent)=>{if(dirty||busy){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',beforeUnload);
    return()=>{setNavigationGuard(null);window.removeEventListener('beforeunload',beforeUnload);};
  },[dirty,busy,setNavigationGuard]);
}
