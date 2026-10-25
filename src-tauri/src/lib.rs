mod ai;
use mas_core::{Entity,ListOptions,Store,WriteOperation};
use serde_json::Value;
use std::{io::Write,sync::{Mutex,atomic::{AtomicBool,Ordering}}};
use tauri::{Manager,State};
use tauri_plugin_dialog::DialogExt;

pub struct AppState {pub store:Mutex<Store>,pub import_cancel:AtomicBool,pub _workspace_lock:std::fs::File}
fn lock_error()->String{"Penyimpanan sedang tidak tersedia. Mulai ulang aplikasi.".into()}

#[tauri::command]
async fn entity_list(app:tauri::AppHandle,kind:String,options:Option<ListOptions>)->Result<Vec<Entity>,String>{tauri::async_runtime::spawn_blocking(move||app.state::<AppState>().store.lock().map_err(|_|lock_error())?.list(&kind,options.unwrap_or_default())).await.map_err(|_|lock_error())?}
#[tauri::command]
async fn entity_get(app:tauri::AppHandle,kind:String,id:String)->Result<Entity,String>{tauri::async_runtime::spawn_blocking(move||app.state::<AppState>().store.lock().map_err(|_|lock_error())?.get(&kind,&id)).await.map_err(|_|lock_error())?}
#[tauri::command]
async fn entity_count(app:tauri::AppHandle,kind:String)->Result<u64,String>{tauri::async_runtime::spawn_blocking(move||app.state::<AppState>().store.lock().map_err(|_|lock_error())?.count(&kind)).await.map_err(|_|lock_error())?}
#[tauri::command]
async fn entity_put(app:tauri::AppHandle,kind:String,data:Value,id:Option<String>,parent_id:Option<String>,revision:Option<i64>,clear_parent:Option<bool>)->Result<Entity,String>{if kind=="attachments"{return Err("Metadata lampiran dikelola melalui impor berkas.".into())}tauri::async_runtime::spawn_blocking(move||app.state::<AppState>().store.lock().map_err(|_|lock_error())?.batch(vec![WriteOperation{kind,data,id,parent_id,revision,clear_parent:clear_parent.unwrap_or(false)}]).map(|mut rows|rows.remove(0))).await.map_err(|_|lock_error())?}
#[tauri::command]
async fn entity_batch(app:tauri::AppHandle,operations:Vec<WriteOperation>)->Result<Vec<Entity>,String>{if operations.iter().any(|op|op.kind=="attachments"){return Err("Metadata lampiran dikelola melalui impor berkas.".into())}tauri::async_runtime::spawn_blocking(move||app.state::<AppState>().store.lock().map_err(|_|lock_error())?.batch(operations)).await.map_err(|_|lock_error())?}
#[tauri::command]
async fn entity_delete(app:tauri::AppHandle,kind:String,id:String)->Result<(),String>{tauri::async_runtime::spawn_blocking(move||app.state::<AppState>().store.lock().map_err(|_|lock_error())?.delete(&kind,&id)).await.map_err(|_|lock_error())?}
#[tauri::command]
async fn entity_restore(app:tauri::AppHandle,kind:String,id:String)->Result<Entity,String>{tauri::async_runtime::spawn_blocking(move||app.state::<AppState>().store.lock().map_err(|_|lock_error())?.restore(&kind,&id)).await.map_err(|_|lock_error())?}

#[tauri::command]
async fn attachment_import(app:tauri::AppHandle,parent_id:Option<String>)->Result<Vec<Entity>,String>{
 tauri::async_runtime::spawn_blocking(move||{
  let selected=app.dialog().file().add_filter("Materi dan media",&["pdf","docx","pptx","txt","md","png","jpg","jpeg","webp","mp3","wav","ogg","m4a","mp4","webm"]).blocking_pick_files();
  let Some(paths)=selected else{return Ok(Vec::new())};if paths.len()>20{return Err("Pilih maksimal 20 berkas sekaligus.".into())}
  let state=app.state::<AppState>();state.import_cancel.store(false,Ordering::Relaxed);let mut store=state.store.lock().map_err(|_|lock_error())?;let mut imported=Vec::new();
  for path in paths {let path=path.into_path().map_err(|_|"Lokasi berkas tidak didukung.")?;match store.import_file(&path,parent_id.clone(),&state.import_cancel){Ok(entity)=>imported.push(entity),Err(error)=>return Err(format!("{error} {} berkas sebelumnya berhasil diimpor dan tetap tersimpan.",imported.len()))}}
  Ok(imported)
 }).await.map_err(|_|"Proses impor tidak dapat diselesaikan.".to_string())?
}
#[tauri::command]
fn attachment_cancel(state:State<'_,AppState>){state.import_cancel.store(true,Ordering::Relaxed);}
#[tauri::command]
async fn attachment_import_bytes(app:tauri::AppHandle,filename:String,bytes:Vec<u8>,parent_id:Option<String>)->Result<Entity,String>{
 if bytes.len()>32*1024*1024{return Err("Rekaman dibatasi 32 MB.".into())}
 tauri::async_runtime::spawn_blocking(move||{let state=app.state::<AppState>();state.import_cancel.store(false,Ordering::Relaxed);let result=state.store.lock().map_err(|_|lock_error())?.import_bytes(&filename,&bytes,parent_id,&state.import_cancel);result}).await.map_err(|_|"Rekaman tidak dapat disimpan.".to_string())?
}
#[tauri::command]
async fn attachment_rename(app:tauri::AppHandle,id:String,title:String,revision:i64)->Result<Entity,String>{tauri::async_runtime::spawn_blocking(move||app.state::<AppState>().store.lock().map_err(|_|lock_error())?.rename_attachment(&id,&title,revision)).await.map_err(|_|lock_error())?}
#[tauri::command]
async fn attachment_read(app:tauri::AppHandle,id:String)->Result<mas_core::files::AttachmentBytes,String>{tauri::async_runtime::spawn_blocking(move||app.state::<AppState>().store.lock().map_err(|_|lock_error())?.read_attachment(&id)).await.map_err(|_|lock_error())?}
#[tauri::command]
async fn storage_info(app:tauri::AppHandle)->Result<mas_core::files::StorageInfo,String>{tauri::async_runtime::spawn_blocking(move||app.state::<AppState>().store.lock().map_err(|_|lock_error())?.storage_info()).await.map_err(|_|lock_error())?}
#[tauri::command]
async fn backup_create(app:tauri::AppHandle)->Result<String,String>{tauri::async_runtime::spawn_blocking(move||{
 let selected=app.dialog().file().set_file_name("AQIL-AI.masbackup").add_filter("Cadangan AQIL AI",&["masbackup"]).blocking_save_file();let Some(path)=selected else{return Ok("Pembuatan cadangan dibatalkan.".into())};let path=path.into_path().map_err(|_|"Lokasi cadangan tidak didukung.")?;app.state::<AppState>().store.lock().map_err(|_|lock_error())?.create_backup(&path)?;Ok("Cadangan berhasil dibuat. API key tidak disertakan.".into())
}).await.map_err(|_|"Cadangan gagal dibuat.".to_string())?}
#[tauri::command]
async fn backup_restore(app:tauri::AppHandle)->Result<String,String>{tauri::async_runtime::spawn_blocking(move||{
 let selected=app.dialog().file().add_filter("Cadangan AQIL AI",&["masbackup","zip"]).blocking_pick_file();let Some(path)=selected else{return Ok("Pemulihan dibatalkan.".into())};let path=path.into_path().map_err(|_|"Lokasi cadangan tidak didukung.")?;app.state::<AppState>().store.lock().map_err(|_|lock_error())?.restore_backup(&path)
}).await.map_err(|_|"Cadangan gagal dipulihkan.".to_string())?}
#[tauri::command]
async fn export_file(app:tauri::AppHandle,filename:String,bytes:Vec<u8>)->Result<String,String>{
 if filename.is_empty()||filename.len()>240||filename.contains(['/', '\\', ':'])||bytes.len()>20*1024*1024{return Err("Nama berkas tidak valid atau ekspor melebihi 20 MB.".into())}
 tauri::async_runtime::spawn_blocking(move||{let Some(path)=app.dialog().file().set_file_name(&filename).blocking_save_file()else{return Err("Ekspor dibatalkan.".into())};let path=path.into_path().map_err(|_|"Lokasi ekspor tidak didukung.")?;let parent=path.parent().ok_or("Lokasi ekspor tidak valid.")?;let mut temporary=tempfile::NamedTempFile::new_in(parent).map_err(|_|"Folder ekspor tidak dapat ditulis.")?;temporary.write_all(&bytes).and_then(|_|temporary.as_file().sync_all()).map_err(|_|"Ekspor gagal. Periksa ruang disk.")?;temporary.persist(path).map_err(|_|"Ekspor gagal difinalkan.")?;Ok("Ekspor disimpan.".into())}).await.map_err(|_|"Ekspor gagal.".to_string())?
}

#[cfg_attr(mobile,tauri::mobile_entry_point)]
pub fn run(){
 tauri::Builder::default().plugin(tauri_plugin_dialog::init()).setup(|app|{let root=app.path().app_data_dir()?;let workspace_lock=mas_core::lock_workspace(&root).map_err(std::io::Error::other)?;let store=Store::open(&root).map_err(std::io::Error::other)?;app.manage(AppState{store:Mutex::new(store),import_cancel:AtomicBool::new(false),_workspace_lock:workspace_lock});Ok(())})
 .invoke_handler(tauri::generate_handler![entity_list,entity_get,entity_count,entity_put,entity_batch,entity_delete,entity_restore,attachment_import,attachment_import_bytes,attachment_read,attachment_rename,attachment_cancel,storage_info,backup_create,backup_restore,export_file,ai::ai_config,ai::ai_save_config,ai::ai_models,ai::ai_probe_model,ai::ai_generate,ai::ai_remove_key])
 .run(tauri::generate_context!()).expect("AQIL AI tidak dapat dimulai. Periksa izin folder data aplikasi.");
}
