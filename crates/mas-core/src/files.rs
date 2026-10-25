use crate::{Entity, Result, Store};
use quick_xml::{events::Event, Reader};
use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{fs::{self, File}, io::{Read, Write}, path::{Component, Path}, sync::atomic::{AtomicBool, Ordering}};

pub const MAX_IMPORT_BYTES: u64 = 100 * 1024 * 1024;
const MAX_DOCUMENT_BYTES: u64 = 25 * 1024 * 1024;
const MAX_TEXT_BYTES: usize = 800_000;

#[derive(Serialize)]
pub struct AttachmentBytes { pub bytes: Vec<u8>, pub mime: String, pub filename: String }
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct StorageInfo { pub database_bytes:u64, pub attachment_bytes:u64 }

pub(crate) fn hash_bytes(bytes: &[u8]) -> String { format!("{:x}",Sha256::digest(bytes)) }
pub(crate) fn hash_file(path:&Path)->Result<String>{let mut file=File::open(path).map_err(|_|"Berkas tidak dapat dibaca.")?;let mut hash=Sha256::new();let mut buffer=[0;65536];loop{let n=file.read(&mut buffer).map_err(|_|"Pembacaan berkas gagal.")?;if n==0{break}hash.update(&buffer[..n]);}Ok(format!("{:x}",hash.finalize()))}
pub(crate) fn safe_relative(path: &str)->Result<()> { let p=Path::new(path);if path.is_empty()||path.contains('\\')||path.contains(':')||p.is_absolute()||!p.components().all(|c|matches!(c,Component::Normal(_))) {Err("Jalur berkas tidak aman.".into())}else{Ok(())} }
fn mime_for(ext:&str,bytes:&[u8])->Result<&'static str>{
 let valid = |yes,mime| if yes {Ok(mime)}else{Err("Isi berkas tidak cocok dengan ekstensi yang dipilih.".into())};
 match ext {
 "txt"=>{std::str::from_utf8(bytes).map_err(|_|"Berkas teks harus UTF-8.")?;Ok("text/plain")},
 "md"=>{std::str::from_utf8(bytes).map_err(|_|"Markdown harus UTF-8.")?;Ok("text/markdown")},
 "pdf"=>valid(bytes.starts_with(b"%PDF-"),"application/pdf"),
 "docx"=>valid(bytes.starts_with(b"PK\x03\x04"),"application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
 "pptx"=>valid(bytes.starts_with(b"PK\x03\x04"),"application/vnd.openxmlformats-officedocument.presentationml.presentation"),
 "png"=>valid(bytes.starts_with(b"\x89PNG\r\n\x1a\n"),"image/png"),
 "jpg"|"jpeg"=>valid(bytes.starts_with(b"\xff\xd8\xff"),"image/jpeg"),
 "webp"=>valid(bytes.starts_with(b"RIFF")&&bytes.get(8..12)==Some(b"WEBP"),"image/webp"),
 "wav"=>valid(bytes.starts_with(b"RIFF")&&bytes.get(8..12)==Some(b"WAVE"),"audio/wav"),
 "mp3"=>valid(bytes.starts_with(b"ID3")||(bytes.first()==Some(&255)&&bytes.get(1).is_some_and(|b|b&0xe0==0xe0)),"audio/mpeg"),
 "ogg"=>valid(bytes.starts_with(b"OggS"),"audio/ogg"),
 "m4a"=>valid(bytes.get(4..8)==Some(b"ftyp"),"audio/mp4"),
 "mp4"=>valid(bytes.get(4..8)==Some(b"ftyp"),"video/mp4"),
 "webm"=>valid(bytes.starts_with(b"\x1a\x45\xdf\xa3"),"video/webm"),
 _=>Err("Format belum didukung. Gunakan PDF, DOCX, PPTX, TXT, MD, PNG, JPEG, WebP, MP3, WAV, OGG, M4A, MP4, atau WebM.".into())
 }
}

fn extract_xml(bytes:&[u8])->Result<String>{
 let mut reader=Reader::from_reader(bytes);let mut output=String::new();let mut in_text=false;
 loop {match reader.read_event().map_err(|_|"Struktur dokumen XML rusak.")?{
 Event::Start(e)=>{let name=e.name();in_text=matches!(name.as_ref(),b"w:t"|b"a:t");},
 Event::Text(e) if in_text=>{let decoded=e.decode().map_err(|_|"Encoding dokumen tidak didukung.")?;output.push_str(&quick_xml::escape::unescape(&decoded).map_err(|_|"Teks XML tidak valid.")?);},
 Event::GeneralRef(e) if in_text=>{let decoded=e.decode().map_err(|_|"Entitas XML tidak valid.")?;output.push_str(&quick_xml::escape::unescape(&format!("&{decoded};")).map_err(|_|"Entitas XML tidak didukung.")?);},
 Event::End(e)=>{if matches!(e.name().as_ref(),b"w:p"|b"a:p"){output.push('\n')}in_text=false;},
 Event::DocType(_)=>return Err("Dokumen dengan definisi entitas XML tidak diizinkan.".into()),
 Event::Eof=>break,_=>{}}
 if output.len()>MAX_TEXT_BYTES{return Err("Teks dokumen terlalu besar; pisahkan menjadi berkas lebih kecil.".into())}
 }Ok(output)
}
fn extract_office(bytes:&[u8],ext:&str)->Result<Vec<Value>>{
 let mut archive=zip::ZipArchive::new(std::io::Cursor::new(bytes)).map_err(|_|"Dokumen Office rusak.")?;
 if archive.len()>5000{return Err("Dokumen Office memiliki terlalu banyak bagian.".into())}
 let mut total=0u64;let mut names=Vec::new();
 for i in 0..archive.len(){let file=archive.by_index(i).map_err(|_|"Dokumen Office tidak dapat dibaca.")?;total=total.saturating_add(file.size());if total>100*1024*1024||file.size()>32*1024*1024{return Err("Ukuran dokumen setelah dekompresi terlalu besar.".into())}let name=file.name();safe_relative(name.trim_end_matches('/'))?;if ext=="docx"&&name=="word/document.xml"||ext=="pptx"&&name.starts_with("ppt/slides/slide")&&name.ends_with(".xml")&&!name.contains("/_rels/"){names.push(name.to_owned());}}
 if names.is_empty(){return Err("Struktur DOCX/PPTX tidak valid.".into())}
 names.sort_by_key(|name|name.strip_prefix("ppt/slides/slide").and_then(|s|s.strip_suffix(".xml")).and_then(|s|s.parse::<u32>().ok()).unwrap_or(0));
 let mut sources=Vec::new();let mut total_text=0;
 for name in names {let mut contents=Vec::new();archive.by_name(&name).map_err(|_|"Bagian dokumen hilang.")?.take(32*1024*1024+1).read_to_end(&mut contents).map_err(|_|"Bagian dokumen tidak terbaca.")?;let text=extract_xml(&contents)?;total_text+=text.len();if total_text>MAX_TEXT_BYTES{return Err("Teks dokumen terlalu besar; pisahkan dokumen.".into())}let label=if ext=="pptx"{format!("Slide {}",name.trim_start_matches("ppt/slides/slide").trim_end_matches(".xml"))}else{"Dokumen utama".into()};sources.push(json!({"label":label,"text":text}));}
 Ok(sources)
}

impl Store {
 pub(crate) fn validate_attachment_metadata(&self,data:&Value)->Result<()> {
  let relative=data["path"].as_str().ok_or("Jalur lampiran tidak valid.")?;safe_relative(relative)?;
  if Path::new(relative).components().count()!=1{return Err("Jalur lampiran harus berada di folder lampiran.".into())}
  let base=self.root().join("attachments").canonicalize().map_err(|_|"Folder lampiran tidak ditemukan.")?;
  let actual=base.join(relative).canonicalize().map_err(|_|"Berkas lampiran tidak ditemukan.")?;
  if !actual.starts_with(&base)||!actual.is_file(){return Err("Berkas berada di luar penyimpanan Mas AI.".into())}
  let expected=data["hash"].as_str().ok_or("Hash lampiran tidak valid.")?;
  if expected.len()!=64||!expected.bytes().all(|b|b.is_ascii_hexdigit()){return Err("Hash lampiran tidak valid.".into())}
  Ok(())
 }
 pub fn import_file(&mut self,path:&Path,parent_id:Option<String>,cancel:&AtomicBool)->Result<Entity>{
  let meta=fs::metadata(path).map_err(|_|"Berkas tidak dapat dibaca.")?;if !meta.is_file()||meta.len()==0||meta.len()>MAX_IMPORT_BYTES{return Err("Impor dibatasi 100 MB per berkas dan berkas tidak boleh kosong.".into())}
  let filename=path.file_name().and_then(|n|n.to_str()).ok_or("Nama berkas tidak valid.")?;
  let mut bytes=Vec::with_capacity(meta.len() as usize);let mut input=File::open(path).map_err(|_|"Berkas tidak dapat dibuka.")?;let mut chunk=[0;65536];loop{if cancel.load(Ordering::Relaxed){return Err("Impor dibatalkan.".into())}let read=input.read(&mut chunk).map_err(|_|"Berkas gagal dibaca.")?;if read==0{break}bytes.extend_from_slice(&chunk[..read]);if bytes.len() as u64>MAX_IMPORT_BYTES{return Err("Berkas melebihi batas ukuran.".into())}}
  self.import_bytes(filename,&bytes,parent_id,cancel)
 }
 pub fn import_bytes(&mut self,filename:&str,bytes:&[u8],parent_id:Option<String>,cancel:&AtomicBool)->Result<Entity>{
  if filename.is_empty()||filename.len()>240||filename.contains(['/', '\\', ':'])||bytes.is_empty()||bytes.len() as u64>MAX_IMPORT_BYTES{return Err("Nama atau ukuran berkas tidak valid.".into())}
  let ext=Path::new(filename).extension().and_then(|e|e.to_str()).unwrap_or("").to_lowercase();let mime=mime_for(&ext,bytes)?;
  let is_doc=matches!(ext.as_str(),"pdf"|"docx"|"pptx"|"txt"|"md");if is_doc&&bytes.len() as u64>MAX_DOCUMENT_BYTES{return Err("Dokumen teks dibatasi 25 MB agar aplikasi tetap responsif.".into())}
  let mut extraction="Tidak ada ekstraksi teks untuk media. OCR dan transkripsi belum tersedia.".to_owned();
  let sources=match ext.as_str(){
   "txt"|"md"=>{let text=std::str::from_utf8(bytes).map_err(|_|"Teks bukan UTF-8.")?;if text.len()>MAX_TEXT_BYTES{return Err("Teks dibatasi 800 KB. Pisahkan dokumen terlebih dahulu.".into())}extraction="Teks berhasil diekstrak.".into();vec![json!({"label":"Dokumen","text":text})]},
   "docx"|"pptx"=>{extraction="Teks berhasil diekstrak; pemformatan asli mungkin berbeda.".into();extract_office(bytes,&ext)?},
   "pdf"=>{let text=pdf_extract::extract_text_from_mem(bytes).map_err(|_|"PDF tidak dapat diekstrak: mungkin terenkripsi atau rusak.")?;if text.len()>MAX_TEXT_BYTES{return Err("Teks PDF dibatasi 800 KB. Pisahkan PDF terlebih dahulu.".into())}extraction=if text.trim().is_empty(){"PDF tanpa teks yang dapat diekstrak, kemungkinan hasil pindai. OCR belum tersedia.".into()}else{"Teks PDF berhasil diekstrak. Nomor halaman tidak tersedia pada ekstraksi ini.".into()};vec![json!({"label":"Dokumen PDF (halaman tidak tersedia)","text":text})]},
   _=>Vec::new()
  };
  if cancel.load(Ordering::Relaxed){return Err("Impor dibatalkan.".into())}
  let text=sources.iter().filter_map(|s|s["text"].as_str()).collect::<Vec<_>>().join("\n\n");
  let id=uuid::Uuid::new_v4().to_string();let relative=format!("{id}.{ext}");let target=self.root().join("attachments").join(&relative);let mut temp=tempfile::NamedTempFile::new_in(self.root().join("attachments")).map_err(|_|"Tidak dapat menyiapkan berkas impor.")?;temp.write_all(bytes).and_then(|_|temp.as_file().sync_all()).map_err(|_|"Berkas tidak dapat disimpan; periksa ruang disk.")?;temp.persist_noclobber(&target).map_err(|_|"Berkas impor gagal difinalkan.")?;
  let result=self.put("attachments",json!({"title":filename,"filename":filename,"mime":mime,"size":bytes.len(),"hash":hash_bytes(bytes),"path":relative,"text":text,"sources":sources,"extraction":extraction}),Some(id),parent_id,None);
  if result.is_err(){let _=fs::remove_file(&target);}result
 }
 pub fn read_attachment(&self,id:&str)->Result<AttachmentBytes>{let entity=self.get("attachments",id)?;if entity.deleted_at.is_some(){return Err("Lampiran berada di sampah.".into())}self.validate_attachment_metadata(&entity.data)?;let path=self.root().join("attachments").join(entity.data["path"].as_str().ok_or("Jalur tidak valid.")?);let size=fs::metadata(&path).map_err(|_|"Berkas tidak ditemukan.")?.len();if size>MAX_IMPORT_BYTES{return Err("Berkas terlalu besar.".into())}let bytes=fs::read(path).map_err(|_|"Lampiran tidak dapat dibaca.")?;if hash_bytes(&bytes)!=entity.data["hash"].as_str().unwrap_or(""){return Err("Integritas lampiran gagal. Pulihkan dari cadangan.".into())}Ok(AttachmentBytes{bytes,mime:entity.data["mime"].as_str().unwrap_or("application/octet-stream").into(),filename:entity.data["filename"].as_str().unwrap_or("lampiran").into()})}
 pub fn storage_info(&self)->Result<StorageInfo>{let database_bytes=["mas-ai.sqlite","mas-ai.sqlite-wal"].iter().map(|name|fs::metadata(self.root().join(name)).map(|m|m.len()).unwrap_or(0)).sum();let mut attachment_bytes=0;for entry in fs::read_dir(self.root().join("attachments")).map_err(|_|"Folder lampiran tidak terbaca.")?{let entry=entry.map_err(|_|"Lampiran tidak terbaca.")?;if entry.file_type().map_err(|_|"Lampiran tidak terbaca.")?.is_file(){attachment_bytes+=entry.metadata().map_err(|_|"Lampiran tidak terbaca.")?.len();}}Ok(StorageInfo{database_bytes,attachment_bytes})}
}

#[cfg(test)] mod tests {use super::*;#[test]fn import_read_and_validate_content(){let dir=tempfile::tempdir().unwrap();let mut store=Store::open(dir.path()).unwrap();let cancel=AtomicBool::new(false);let a=store.import_bytes("materi.md",b"# Gerak\nEnergi kinetik",None,&cancel).unwrap();assert_eq!(a.data["text"],"# Gerak\nEnergi kinetik");assert_eq!(store.read_attachment(&a.id).unwrap().bytes,b"# Gerak\nEnergi kinetik");assert!(store.import_bytes("fake.pdf",b"not pdf",None,&cancel).is_err());assert!(store.import_bytes("../evil.txt",b"bad",None,&cancel).is_err());cancel.store(true,Ordering::Relaxed);assert!(store.import_bytes("cancel.txt",b"test",None,&cancel).is_err());}#[test]fn traversal_and_xml_guard(){assert!(safe_relative("../evil").is_err());assert!(safe_relative("C:\\evil").is_err());assert!(safe_relative("attachments/a.txt").is_ok());assert_eq!(extract_xml(b"<w:p><w:t>Hello &amp; world</w:t></w:p>").unwrap(),"Hello & world\n");assert!(extract_xml(b"<!DOCTYPE a><w:p/>").is_err());}}
