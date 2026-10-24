//! Versioned backups are staged and verified before the active database is replaced.
use crate::{files::{hash_file, safe_relative}, Result, Store};
use chrono::Utc;
use rusqlite::{backup::Backup, Connection};
use serde::{Deserialize, Serialize};
use std::{collections::{HashMap, HashSet}, fs::{self,File},io::{Read,Write},path::Path,time::Duration};
use zip::{write::SimpleFileOptions, CompressionMethod, ZipArchive, ZipWriter};

const MAX_ARCHIVE_BYTES:u64=2*1024*1024*1024;
#[derive(Serialize,Deserialize)]#[serde(rename_all="camelCase")]
struct Manifest { format:String, version:u32, created_at:String, files:Vec<ManifestFile> }
#[derive(Serialize,Deserialize)]
struct ManifestFile {path:String,size:u64,sha256:String}
fn file_entry(base:&Path,name:String)->Result<ManifestFile>{let path=base.join(&name);Ok(ManifestFile{path:name,size:fs::metadata(&path).map_err(|_|"Berkas cadangan tidak ditemukan.")?.len(),sha256:hash_file(&path)?})}

#[derive(Serialize,Deserialize)]
struct RestoreJournal { rollback:String, committed:bool }
fn write_journal(root:&Path,journal:&RestoreJournal)->Result<()>{let mut file=tempfile::NamedTempFile::new_in(root).map_err(|_|"Jurnal pemulihan tidak dapat dibuat.")?;file.write_all(&serde_json::to_vec(journal).map_err(|_|"Jurnal tidak valid.")?).and_then(|_|file.as_file().sync_all()).map_err(|_|"Jurnal pemulihan tidak dapat disimpan.")?;file.persist(root.join("restore-journal.json")).map_err(|_|"Jurnal pemulihan tidak dapat difinalkan.")?;Ok(())}
/// Resume a crashed restore before opening SQLite, so SQLite never creates an empty replacement.
pub(crate) fn recover_interrupted(root:&Path)->Result<()>{
 let journal_path=root.join("restore-journal.json");if !journal_path.exists(){return Ok(())}
 let bytes=fs::read(&journal_path).map_err(|_|"Jurnal pemulihan tidak dapat dibaca.")?;if bytes.len()>4096{return Err("Jurnal pemulihan tidak valid; cadangan recovery tetap tersedia.".into())}let journal:RestoreJournal=serde_json::from_slice(&bytes).map_err(|_|"Jurnal pemulihan rusak; pulihkan salinan recovery secara manual.")?;
 safe_relative(&journal.rollback)?;if !journal.rollback.starts_with("recovery/restore-")||Path::new(&journal.rollback).components().count()!=2{return Err("Lokasi rollback tidak aman.".into())}
 let rollback=root.join(&journal.rollback);
 if !journal.committed{
  for name in ["mas-ai.sqlite","attachments"]{let original=rollback.join(name);let current=root.join(name);if original.exists(){if current.is_dir(){fs::remove_dir_all(&current).map_err(|_|"Folder pemulihan sementara tidak dapat diganti.")?;}else if current.exists(){fs::remove_file(&current).map_err(|_|"Database pemulihan sementara tidak dapat diganti.")?;}fs::rename(original,current).map_err(|_|"Pemulihan otomatis belum selesai; data recovery tetap tersedia.")?;}}
  for suffix in ["-wal","-shm"]{let path=root.join(format!("mas-ai.sqlite{suffix}"));if path.exists(){fs::remove_file(path).map_err(|_|"Jurnal SQLite pemulihan tidak dapat dibersihkan.")?;}}
 }
 fs::remove_file(journal_path).map_err(|_|"Jurnal pemulihan tidak dapat dibersihkan.")?;
 if rollback.exists(){let _=fs::remove_dir_all(rollback);}Ok(())
}

impl Store {
 pub fn create_backup(&self,destination:&Path)->Result<()> {
  self.integrity_check()?;
  let staging=tempfile::tempdir().map_err(|_|"Folder sementara tidak tersedia.")?;
  let db_path=staging.path().join("mas-ai.sqlite");
  {let mut snapshot=Connection::open(&db_path).map_err(|_|"Snapshot database gagal dibuat.")?;let backup=Backup::new(&self.connection,&mut snapshot).map_err(|_|"Snapshot database gagal dibuat.")?;backup.run_to_completion(128,Duration::from_millis(5),None).map_err(|_|"Snapshot database gagal diselesaikan.")?;}
  let mut files=vec![file_entry(staging.path(),"mas-ai.sqlite".into())?];
  let mut statement=self.connection.prepare("SELECT data FROM attachments").map_err(|_|"Metadata lampiran gagal dibaca.")?;
  let records=statement.query_map([],|row|row.get::<_,String>(0)).map_err(|_|"Metadata lampiran gagal dibaca.")?;
  let mut names=HashSet::new();
  for record in records {let value:serde_json::Value=serde_json::from_str(&record.map_err(|_|"Metadata lampiran rusak.")?).map_err(|_|"Metadata lampiran rusak.")?;self.validate_attachment_metadata(&value)?;let name=format!("attachments/{}",value["path"].as_str().ok_or("Jalur lampiran hilang.")?);if names.insert(name.clone()){let entry=file_entry(self.root(),name)?;if entry.sha256!=value["hash"].as_str().unwrap_or(""){return Err("Integritas lampiran gagal; cadangan tidak dibuat.".into())}files.push(entry);}}
  if files.iter().map(|f|f.size).sum::<u64>()>MAX_ARCHIVE_BYTES{return Err("Cadangan dibatasi total 2 GB pada versi ini.".into())}
  let manifest=Manifest{format:"mas-ai-backup".into(),version:1,created_at:Utc::now().to_rfc3339(),files};
  let parent=destination.parent().ok_or("Lokasi cadangan tidak valid.")?;
  let mut output=tempfile::NamedTempFile::new_in(parent).map_err(|_|"Lokasi cadangan tidak dapat ditulis.")?;
  {let mut zip=ZipWriter::new(output.as_file_mut());let options=SimpleFileOptions::default().compression_method(CompressionMethod::Deflated).unix_permissions(0o600);
   zip.start_file("manifest.json",options).map_err(|_|"Arsip cadangan gagal dibuat.")?;zip.write_all(&serde_json::to_vec_pretty(&manifest).map_err(|_|"Manifest gagal dibuat.")?).map_err(|_|"Manifest gagal disimpan.")?;
   for entry in &manifest.files {zip.start_file(&entry.path,options).map_err(|_|"Berkas gagal ditambahkan ke cadangan.")?;let base=if entry.path=="mas-ai.sqlite"{staging.path()}else{self.root()};let mut file=File::open(base.join(&entry.path)).map_err(|_|"Berkas cadangan gagal dibaca.")?;std::io::copy(&mut file,&mut zip).map_err(|_|"Cadangan gagal ditulis. Periksa ruang disk.")?;}
   zip.finish().map_err(|_|"Arsip cadangan gagal difinalkan.")?;
  }
  output.as_file().sync_all().map_err(|_|"Cadangan gagal disinkronkan ke disk.")?;
  output.persist(destination).map_err(|_|"Cadangan gagal disimpan ke lokasi tujuan.")?;
  Ok(())
 }
 pub fn restore_backup(&mut self,archive_path:&Path)->Result<String>{
  let size=fs::metadata(archive_path).map_err(|_|"Cadangan tidak dapat dibuka.")?.len();if size>MAX_ARCHIVE_BYTES{return Err("Arsip melebihi batas 2 GB.".into())}
  let file=File::open(archive_path).map_err(|_|"Cadangan tidak dapat dibuka.")?;let mut archive=ZipArchive::new(file).map_err(|_|"Format cadangan bukan ZIP yang valid.")?;
  if archive.len()>10001{return Err("Cadangan memiliki terlalu banyak berkas.".into())}
  let manifest:Manifest={let mut file=archive.by_name("manifest.json").map_err(|_|"Manifest cadangan tidak ditemukan.")?;if file.size()>2*1024*1024{return Err("Manifest terlalu besar.".into())}let mut bytes=Vec::new();file.read_to_end(&mut bytes).map_err(|_|"Manifest rusak.")?;serde_json::from_slice(&bytes).map_err(|_|"Manifest bukan JSON yang valid.")?};
  if manifest.format!="mas-ai-backup"||manifest.version!=1{return Err("Versi atau format cadangan tidak didukung.".into())}
  let mut expected=HashMap::new();let mut total=0u64;
  for entry in &manifest.files {safe_relative(&entry.path)?;let is_db=entry.path=="mas-ai.sqlite";let is_attachment=entry.path.starts_with("attachments/")&&Path::new(&entry.path).components().count()==2;if !is_db&&!is_attachment{return Err("Cadangan berisi lokasi berkas yang tidak diizinkan.".into())}let limit=if is_db{512*1024*1024}else{crate::files::MAX_IMPORT_BYTES};if entry.size>limit||entry.sha256.len()!=64||!entry.sha256.bytes().all(|b|b.is_ascii_hexdigit()){return Err("Ukuran atau hash manifest tidak valid.".into())}total=total.saturating_add(entry.size);if total>MAX_ARCHIVE_BYTES||expected.insert(entry.path.clone(),entry).is_some(){return Err("Cadangan terlalu besar atau mengandung jalur duplikat.".into())}}
  if !expected.contains_key("mas-ai.sqlite")||archive.len()!=manifest.files.len()+1{return Err("Isi cadangan tidak cocok dengan manifest.".into())}
  let parent=self.root().parent().ok_or("Folder data tidak valid.")?.to_path_buf();
  let staging=tempfile::Builder::new().prefix("mas-ai-restore-").tempdir_in(&parent).map_err(|_|"Folder pemulihan sementara tidak dapat dibuat.")?;
  fs::create_dir(staging.path().join("attachments")).map_err(|_|"Folder lampiran sementara gagal dibuat.")?;
  let mut seen=HashSet::new();
  for i in 0..archive.len(){let mut entry=archive.by_index(i).map_err(|_|"Arsip tidak dapat dibaca.")?;let name=entry.name().to_owned();safe_relative(&name)?;if !seen.insert(name.clone()){return Err("Arsip memiliki nama berkas duplikat.".into())}if entry.unix_mode().is_some_and(|mode|mode&0o170000==0o120000)||entry.is_dir(){return Err("Tautan simbolik dan direktori dalam arsip tidak diizinkan.".into())}if name=="manifest.json"{continue}let info=expected.get(&name).ok_or("Berkas tidak tercantum di manifest.")?;if entry.size()!=info.size{return Err("Ukuran berkas tidak sesuai manifest.".into())}let target=staging.path().join(&name);let mut output=File::options().create_new(true).write(true).open(&target).map_err(|_|"Berkas pemulihan tidak dapat dibuat.")?;let written=std::io::copy(&mut entry.by_ref().take(info.size+1),&mut output).map_err(|_|"Arsip rusak atau pemeriksaan CRC gagal.")?;output.sync_all().map_err(|_|"Berkas pemulihan gagal disimpan.")?;if written!=info.size||hash_file(&target)?!=info.sha256{return Err("Integritas cadangan gagal. Data aktif tidak diubah.".into())}}
  {
   let staged=Store::open(staging.path())?;staged.integrity_check()?;
   let mut statement=staged.connection.prepare("SELECT data FROM attachments").map_err(|_|"Database pemulihan tidak valid.")?;
   for record in statement.query_map([],|row|row.get::<_,String>(0)).map_err(|_|"Lampiran pemulihan tidak valid.")?{let value:serde_json::Value=serde_json::from_str(&record.map_err(|_|"Lampiran pemulihan tidak valid.")?).map_err(|_|"Lampiran pemulihan tidak valid.")?;staged.validate_attachment_metadata(&value)?;let path=staged.root().join("attachments").join(value["path"].as_str().ok_or("Jalur hilang.")?);if hash_file(&path)?!=value["hash"].as_str().unwrap_or(""){return Err("Hash lampiran tidak cocok dengan database cadangan.".into())}}
   staged.connection.execute_batch("PRAGMA wal_checkpoint(TRUNCATE)").map_err(|_|"Database pemulihan belum siap.")?;
  }
  let recovery_dir=self.root().join("recovery");fs::create_dir_all(&recovery_dir).map_err(|_|"Folder pemulihan tidak dapat dibuat.")?;
  let recovery_path=recovery_dir.join(format!("before-restore-{}.masbackup",Utc::now().format("%Y%m%d-%H%M%S-%f")));
  self.create_backup(&recovery_path)?;
  self.connection.execute_batch("PRAGMA wal_checkpoint(TRUNCATE)").map_err(|_|"Database aktif belum siap dipulihkan.")?;
  let root=self.root().to_owned();let rollback_name=format!("recovery/restore-{}",uuid::Uuid::new_v4());let rollback=root.join(&rollback_name);fs::create_dir(&rollback).map_err(|_|"Folder rollback tidak tersedia.")?;
  let mut journal=RestoreJournal{rollback:rollback_name,committed:false};
  let memory=Connection::open_in_memory().map_err(|_|"Pemulihan tidak dapat dimulai.")?;
  write_journal(&root,&journal)?;
  let old=std::mem::replace(&mut self.connection,memory);if let Err((connection,_))=old.close(){self.connection=connection;let _=fs::remove_file(root.join("restore-journal.json"));return Err("Database sedang digunakan. Coba pemulihan kembali.".into())}
  let current_db=root.join("mas-ai.sqlite");let current_files=root.join("attachments");
  let replace_result=(||->Result<Store>{fs::rename(&current_db,rollback.join("mas-ai.sqlite")).map_err(|_|"Database aktif tidak dapat dipindahkan.")?;fs::rename(&current_files,rollback.join("attachments")).map_err(|_|"Lampiran aktif tidak dapat dipindahkan.")?;for suffix in ["-wal","-shm"]{let _=fs::remove_file(root.join(format!("mas-ai.sqlite{suffix}")));}fs::rename(staging.path().join("mas-ai.sqlite"),&current_db).map_err(|_|"Database pemulihan gagal dipindahkan.")?;fs::rename(staging.path().join("attachments"),&current_files).map_err(|_|"Lampiran pemulihan gagal dipindahkan.")?;let reopened=Store::open_without_recovery(&root)?;reopened.integrity_check()?;Ok(reopened)})();
  match replace_result{
   Ok(reopened)=>{*self=reopened;journal.committed=true;if let Err(error)=write_journal(&root,&journal){let memory=Connection::open_in_memory().map_err(|_|"Pemulihan tertunda; mulai ulang aplikasi.")?;drop(std::mem::replace(&mut self.connection,memory));recover_interrupted(&root)?;*self=Store::open(&root)?;return Err(error)}recover_interrupted(&root)?;},
   Err(error)=>{recover_interrupted(&root)?;*self=Store::open(&root)?;return Err(error)}
  }
  Ok(format!("Cadangan dipulihkan. Salinan pemulihan sebelumnya: {}",recovery_path.display()))
 }
}

#[cfg(test)]mod tests{use super::*;use serde_json::json;use std::sync::atomic::AtomicBool;
 #[test]fn actual_backup_restores_clean_install_and_keeps_recovery(){let source=tempfile::tempdir().unwrap();let mut store=Store::open(source.path()).unwrap();let note=store.put("notes",json!({"title":"Cadangan","text":"Data penting"}),None,None,None).unwrap();let attachment=store.import_bytes("materi.txt",b"lampiran penting",Some(note.id.clone()),&AtomicBool::new(false)).unwrap();let archive_dir=tempfile::tempdir().unwrap();let archive=archive_dir.path().join("test.masbackup");store.create_backup(&archive).unwrap();let target=tempfile::tempdir().unwrap();let mut restored=Store::open(target.path()).unwrap();restored.restore_backup(&archive).unwrap();assert_eq!(restored.get("notes",&note.id).unwrap().data["text"],"Data penting");assert_eq!(restored.read_attachment(&attachment.id).unwrap().bytes,b"lampiran penting");assert_eq!(fs::read_dir(target.path().join("recovery")).unwrap().count(),1);restored.integrity_check().unwrap();}
 #[test]fn malformed_backup_keeps_current_data(){let dir=tempfile::tempdir().unwrap();let mut store=Store::open(dir.path()).unwrap();let note=store.put("notes",json!({"title":"Keep"}),None,None,None).unwrap();let archive=dir.path().join("bad.zip");let mut zip=ZipWriter::new(File::create(&archive).unwrap());zip.start_file("manifest.json",SimpleFileOptions::default()).unwrap();zip.write_all(br#"{"format":"mas-ai-backup","version":1,"createdAt":"x","files":[{"path":"../evil","size":1,"sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}]}"#).unwrap();zip.start_file("../evil",SimpleFileOptions::default()).unwrap();zip.write_all(b"x").unwrap();zip.finish().unwrap();assert!(store.restore_backup(&archive).is_err());assert_eq!(store.get("notes",&note.id).unwrap().data["title"],"Keep");}
}

#[cfg(test)]mod crash_tests{
 use super::*;use serde_json::json;
 #[test]fn startup_recovers_interrupted_database_replacement(){
  let dir=tempfile::tempdir().unwrap();let mut store=Store::open(dir.path()).unwrap();
  let note=store.put("notes",json!({"title":"Before crash"}),None,None,None).unwrap();
  store.connection.execute_batch("PRAGMA wal_checkpoint(TRUNCATE)").unwrap();drop(store);
  let rollback=dir.path().join("recovery/restore-test");fs::create_dir_all(&rollback).unwrap();
  write_journal(dir.path(),&RestoreJournal{rollback:"recovery/restore-test".into(),committed:false}).unwrap();
  fs::rename(dir.path().join("mas-ai.sqlite"),rollback.join("mas-ai.sqlite")).unwrap();
  fs::rename(dir.path().join("attachments"),rollback.join("attachments")).unwrap();
  fs::write(dir.path().join("mas-ai.sqlite"),b"incomplete replacement").unwrap();
  let recovered=Store::open(dir.path()).unwrap();assert_eq!(recovered.get("notes",&note.id).unwrap().data["title"],"Before crash");
  assert!(!dir.path().join("restore-journal.json").exists());recovered.integrity_check().unwrap();
 }
}
