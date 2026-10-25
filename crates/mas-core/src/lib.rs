//! Native-only, allowlisted SQLite storage. No SQL or filesystem paths are accepted from UI.
pub mod ai;
pub mod gemini;
pub mod backup;
pub mod files;

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{path::{Path, PathBuf}, time::Duration};

pub type Result<T> = std::result::Result<T, String>;
pub const KINDS: &[&str] = &["subjects", "notebooks", "sections", "notes", "tags", "attachments", "conversations", "summaries", "decks", "cards", "reviews", "quizzes", "questions", "attempts", "mindmaps", "sessions", "settings"];

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entity { pub id: String, pub parent_id: Option<String>, pub data: Value, pub created_at: String, pub updated_at: String, pub revision: i64, pub deleted_at: Option<String> }

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListOptions { pub parent_id: Option<String>, pub query: Option<String>, pub limit: Option<usize>, pub offset: Option<usize>, pub include_deleted: Option<bool> }

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WriteOperation { pub kind: String, pub data: Value, pub id: Option<String>, pub parent_id: Option<String>, pub revision: Option<i64>, #[serde(default)] pub clear_parent: bool }

pub struct Store { pub(crate) connection: Connection, root: PathBuf }

fn db_error(_: rusqlite::Error) -> String { "Operasi database gagal. Data sebelumnya tetap disimpan; coba lagi atau pulihkan cadangan.".into() }
pub(crate) fn safe_kind(kind: &str) -> Result<&str> { if KINDS.contains(&kind) { Ok(kind) } else { Err("Jenis data tidak diizinkan.".into()) } }
fn parent_kind(kind: &str) -> Option<&'static str> { match kind { "notebooks" => Some("subjects"), "sections" => Some("notebooks"), "notes" => Some("sections"), "attachments" => Some("notes"), "cards" => Some("decks"), "reviews" => Some("cards"), "questions" | "attempts" => Some("quizzes"), _ => None } }
fn validate_id(id: &str) -> Result<()> { if id.is_empty() || id.len() > 128 || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') { Err("Identitas data tidak valid.".into()) } else { Ok(()) } }
fn read_entity(row: &rusqlite::Row<'_>) -> rusqlite::Result<Entity> {
    let data: String = row.get(2)?;
    Ok(Entity { id: row.get(0)?, parent_id: row.get(1)?, data: serde_json::from_str(&data).map_err(|e| rusqlite::Error::FromSqlConversionFailure(2, rusqlite::types::Type::Text, Box::new(e)))?, created_at: row.get(3)?, updated_at: row.get(4)?, revision: row.get(5)?, deleted_at: row.get(6)? })
}

impl Store {
    pub fn open(root: &Path) -> Result<Self> {
        backup::recover_interrupted(root)?;
        Self::open_without_recovery(root)
    }
    pub(crate) fn open_without_recovery(root: &Path) -> Result<Self> {
        std::fs::create_dir_all(root.join("attachments")).map_err(|_| "Folder data tidak dapat dibuat.")?;
        let connection = Connection::open(root.join("mas-ai.sqlite")).map_err(db_error)?;
        connection.busy_timeout(Duration::from_secs(5)).map_err(db_error)?;
        connection.execute_batch("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;").map_err(db_error)?;
        let mut store = Self { connection, root: root.to_path_buf() };
        store.migrate()?;
        Ok(store)
    }
    pub fn root(&self) -> &Path { &self.root }
    pub fn count(&self, kind:&str)->Result<u64>{safe_kind(kind)?;self.connection.query_row(&format!("SELECT count(*) FROM {kind} WHERE deleted_at IS NULL"),[],|row|row.get(0)).map_err(db_error)}
    fn migrate(&mut self) -> Result<()> {
        let version: i64 = self.connection.query_row("PRAGMA user_version", [], |r| r.get(0)).map_err(db_error)?;
        if version > 1 { return Err("Database dibuat oleh Mas AI versi lebih baru. Perbarui aplikasi sebelum membukanya.".into()); }
        if version == 1 { return Ok(()); }
        let transaction = self.connection.transaction().map_err(db_error)?;
        for kind in KINDS {
            let parent = parent_kind(kind).map(|p| format!(" REFERENCES {p}(id) ON DELETE RESTRICT")).unwrap_or_default();
            transaction.execute_batch(&format!("CREATE TABLE {kind} (id TEXT PRIMARY KEY, parent_id TEXT{parent}, data TEXT NOT NULL CHECK(json_valid(data)), created_at TEXT NOT NULL, updated_at TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0), deleted_at TEXT); CREATE INDEX {kind}_parent ON {kind}(parent_id,deleted_at,updated_at); CREATE INDEX {kind}_updated ON {kind}(deleted_at,updated_at);")).map_err(db_error)?;
        }
        transaction.execute_batch("CREATE VIRTUAL TABLE notes_fts USING fts5(id UNINDEXED,title,text,tags,tokenize='unicode61');
          CREATE TRIGGER notes_fts_insert AFTER INSERT ON notes BEGIN INSERT INTO notes_fts(id,title,text,tags) VALUES(new.id,json_extract(new.data,'$.title'),json_extract(new.data,'$.text'),json_extract(new.data,'$.tags')); END;
          CREATE TRIGGER notes_fts_update AFTER UPDATE OF data ON notes BEGIN DELETE FROM notes_fts WHERE id=old.id; INSERT INTO notes_fts(id,title,text,tags) VALUES(new.id,json_extract(new.data,'$.title'),json_extract(new.data,'$.text'),json_extract(new.data,'$.tags')); END;
          CREATE TRIGGER notes_fts_delete AFTER DELETE ON notes BEGIN DELETE FROM notes_fts WHERE id=old.id; END;
          PRAGMA user_version=1;").map_err(db_error)?;
        transaction.commit().map_err(db_error)
    }
    pub fn get(&self, kind: &str, id: &str) -> Result<Entity> {
        safe_kind(kind)?; validate_id(id)?;
        self.connection.query_row(&format!("SELECT id,parent_id,data,created_at,updated_at,revision,deleted_at FROM {kind} WHERE id=?1"), [id], read_entity).optional().map_err(db_error)?.ok_or_else(|| "Data tidak ditemukan.".into())
    }
    pub fn list(&self, kind: &str, options: ListOptions) -> Result<Vec<Entity>> {
        safe_kind(kind)?;
        if let Some(parent) = &options.parent_id { validate_id(parent)?; }
        let limit = options.limit.unwrap_or(100).clamp(1, 500) as i64;
        let offset = options.offset.unwrap_or(0).min(10_000_000) as i64;
        let query = options.query.unwrap_or_default();
        if query.len() > 500 { return Err("Pencarian terlalu panjang.".into()); }
        let use_fts = kind == "notes" && !query.trim().is_empty();
        let search = if use_fts { query.split_whitespace().take(20).map(|word| format!("\"{}\"*", word.replace('"', "\"\""))).collect::<Vec<_>>().join(" AND ") } else { format!("%{}%", query.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_")) };
        let search_clause = if use_fts { "id IN (SELECT id FROM notes_fts WHERE notes_fts MATCH ?3)" } else { "data LIKE ?3 ESCAPE '\\'" };
        let sql = format!("SELECT id,parent_id,data,created_at,updated_at,revision,deleted_at FROM {kind} WHERE (?1 OR deleted_at IS NULL) AND (?2 IS NULL OR parent_id=?2) AND {search_clause} ORDER BY updated_at DESC,id LIMIT ?4 OFFSET ?5");
        let mut stmt = self.connection.prepare(&sql).map_err(db_error)?;
        let rows = stmt.query_map(params![options.include_deleted.unwrap_or(false),options.parent_id,search,limit,offset], read_entity).map_err(db_error)?;
        rows.collect::<std::result::Result<Vec<_>,_>>().map_err(db_error)
    }
    pub fn put(&mut self, kind: &str, data: Value, id: Option<String>, parent_id: Option<String>, revision: Option<i64>) -> Result<Entity> {
        Ok(self.batch(vec![WriteOperation {kind:kind.into(),data,id,parent_id,revision,clear_parent:false}])?.remove(0))
    }
    pub fn batch(&mut self, operations: Vec<WriteOperation>) -> Result<Vec<Entity>> {
        if operations.is_empty() || operations.len() > 200 { return Err("Jumlah perubahan harus 1–200.".into()); }
        self.connection.execute_batch("BEGIN IMMEDIATE").map_err(db_error)?;
        let result = (|| operations.into_iter().map(|op| self.write_one(op)).collect::<Result<Vec<_>>>())();
        match result { Ok(values) => { self.connection.execute_batch("COMMIT").map_err(db_error)?; Ok(values) }, Err(error) => { let _ = self.connection.execute_batch("ROLLBACK"); Err(error) } }
    }
    fn write_one(&self, op: WriteOperation) -> Result<Entity> {
        let kind = safe_kind(&op.kind)?;
        if !op.data.is_object() || op.data.to_string().len() > 2 * 1024 * 1024 { return Err("Data harus berupa objek dan tidak boleh melebihi 2 MB.".into()); }
        if kind == "settings" && contains_secret(&op.data) { return Err("Rahasia hanya boleh disimpan dalam Windows Credential Manager.".into()); }
        let id = op.id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string()); validate_id(&id)?;
        let old = self.connection.query_row(&format!("SELECT id,parent_id,data,created_at,updated_at,revision,deleted_at FROM {kind} WHERE id=?1"), [&id], read_entity).optional().map_err(db_error)?;
        if let Some(existing) = &old {
            if existing.deleted_at.is_some() { return Err("Pulihkan data dari sampah sebelum mengubahnya.".into()); }
            if op.revision != Some(existing.revision) { return Err("Catatan telah berubah. Muat ulang sebelum menyimpan agar perubahan tidak tertimpa.".into()); }
            if kind == "attachments" && ["path","hash","size","mime","filename"].iter().any(|key| op.data[*key] != existing.data[*key]) { return Err("Metadata berkas asli tidak boleh diubah.".into()); }
        } else if op.revision.is_some() { return Err("Data yang akan diperbarui sudah tidak tersedia.".into()); }
        if op.clear_parent && op.parent_id.is_some() {return Err("Induk tidak dapat dipilih dan dikosongkan bersamaan.".into());}
        let parent_id = if op.clear_parent { None } else { op.parent_id.or_else(|| old.as_ref().and_then(|old| old.parent_id.clone())) };
        if let Some(parent) = &parent_id {
            validate_id(parent)?;
            let table = parent_kind(kind).ok_or("Jenis data ini tidak memiliki induk.")?;
            let active: bool = self.connection.query_row(&format!("SELECT EXISTS(SELECT 1 FROM {table} WHERE id=?1 AND deleted_at IS NULL)"), [parent], |r|r.get(0)).map_err(db_error)?;
            if !active { return Err("Induk data tidak ditemukan atau sudah dihapus.".into()); }
        }
        if kind == "attachments" { self.validate_attachment_metadata(&op.data)?; }
        let now = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true);
        let created = old.as_ref().map(|o| o.created_at.clone()).unwrap_or_else(||now.clone());
        let next_revision = old.as_ref().map(|o|o.revision+1).unwrap_or(1);
        self.connection.execute(&format!("INSERT INTO {kind}(id,parent_id,data,created_at,updated_at,revision) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(id) DO UPDATE SET parent_id=excluded.parent_id,data=excluded.data,updated_at=excluded.updated_at,revision=excluded.revision"), params![id,parent_id,op.data.to_string(),created,now,next_revision]).map_err(db_error)?;
        self.get(kind,&id)
    }

    /// UI can rename a file but cannot replace its path/hash/MIME or extracted source.
    pub fn rename_attachment(&mut self, id: &str, title: &str, revision: i64) -> Result<Entity> {
        let title=title.trim();
        if title.is_empty() || title.chars().count()>200 || title.chars().any(char::is_control) {return Err("Judul wajib berisi 1–200 karakter tanpa karakter kontrol.".into())}
        let old=self.get("attachments",id)?;let mut data=old.data;data["title"]=serde_json::json!(title);
        self.put("attachments",data,Some(id.into()),old.parent_id,Some(revision))
    }
    pub fn delete(&mut self, kind: &str, id: &str) -> Result<()> {
        let existing = self.get(kind,id)?;
        if existing.deleted_at.is_some() { return Ok(()); }
        let now = Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Nanos,true);
        self.connection.execute_batch("BEGIN IMMEDIATE").map_err(db_error)?;
        let result = self.change_deleted(kind,id,&now,false);
        match result { Ok(()) => self.connection.execute_batch("COMMIT").map_err(db_error),Err(error)=>{let _=self.connection.execute_batch("ROLLBACK");Err(error)} }
    }
    pub fn restore(&mut self, kind: &str, id: &str) -> Result<Entity> {
        let existing = self.get(kind,id)?;
        let Some(marker) = existing.deleted_at else { return Ok(existing); };
        if let (Some(parent),Some(table)) = (&existing.parent_id,parent_kind(kind)) { if self.get(table,parent)?.deleted_at.is_some() { return Err("Pulihkan induk data terlebih dahulu.".into()); } }
        self.connection.execute_batch("BEGIN IMMEDIATE").map_err(db_error)?;
        let result = self.change_deleted(kind,id,&marker,true);
        match result { Ok(()) => { self.connection.execute_batch("COMMIT").map_err(db_error)?; self.get(kind,id) },Err(error)=>{let _=self.connection.execute_batch("ROLLBACK");Err(error)} }
    }
    fn change_deleted(&self,kind:&str,id:&str,marker:&str,restore:bool)->Result<()> {
        safe_kind(kind)?;
        for child in KINDS.iter().filter(|child|parent_kind(child)==Some(kind)) {
            let mut statement=self.connection.prepare(&format!("SELECT id FROM {child} WHERE parent_id=?1 AND {}",if restore {"deleted_at=?2"}else{"deleted_at IS NULL AND ?2 IS NOT NULL"})).map_err(db_error)?;
            let ids=statement.query_map(params![id,marker],|r|r.get::<_,String>(0)).map_err(db_error)?.collect::<std::result::Result<Vec<_>,_>>().map_err(db_error)?;
            for child_id in ids { self.change_deleted(child,&child_id,marker,restore)?; }
        }
        self.connection.execute(&format!("UPDATE {kind} SET deleted_at=?1,revision=revision+1 WHERE id=?2"),params![if restore {None}else{Some(marker)},id]).map_err(db_error)?;
        Ok(())
    }
    pub fn integrity_check(&self) -> Result<()> {
        let value:String=self.connection.query_row("PRAGMA integrity_check",[],|r|r.get(0)).map_err(db_error)?;
        if value!="ok" { return Err("Pemeriksaan integritas database gagal.".into()); }
        let violations:i64=self.connection.query_row("SELECT count(*) FROM pragma_foreign_key_check",[],|r|r.get(0)).map_err(db_error)?;
        if violations!=0 { return Err("Hubungan database tidak valid.".into()); }
        Ok(())
    }
}
fn contains_secret(value:&Value)->bool { match value { Value::Object(map)=>map.iter().any(|(key,value)|{ let key=key.to_lowercase().replace(['_','-'],""); matches!(key.as_str(),"apikey"|"secret"|"password"|"token"|"accesstoken") || contains_secret(value) }),Value::Array(values)=>values.iter().any(contains_secret),_=>false } }

#[cfg(test)]
mod tests {
 use super::*; use serde_json::json;
 #[test] fn migrations_crud_restart_search_and_conflicts() { let dir=tempfile::tempdir().unwrap();let mut store=Store::open(dir.path()).unwrap();let subject=store.put("subjects",json!({"title":"Fisika"}),None,None,None).unwrap();let notebook=store.put("notebooks",json!({"title":"Mekanika"}),None,Some(subject.id.clone()),None).unwrap();let section=store.put("sections",json!({"title":"Gaya"}),None,Some(notebook.id.clone()),None).unwrap();let note=store.put("notes",json!({"title":"Newton","text":"Gaya sama dengan massa kali percepatan","tags":["ujian"]}),None,Some(section.id.clone()),None).unwrap();assert_eq!(store.list("notes",ListOptions{query:Some("percepatan".into()),..Default::default()}).unwrap().len(),1);assert!(store.put("notes",json!({"title":"stale"}),Some(note.id.clone()),None,Some(99)).is_err());drop(store);let mut store=Store::open(dir.path()).unwrap();assert_eq!(store.get("notes",&note.id).unwrap().data["title"],"Newton");store.delete("subjects",&subject.id).unwrap();assert!(store.list("notes",Default::default()).unwrap().is_empty());store.restore("subjects",&subject.id).unwrap();assert_eq!(store.list("notes",Default::default()).unwrap().len(),1);store.integrity_check().unwrap(); }
 #[test] fn batch_rolls_back_and_rejects_boundaries() {let dir=tempfile::tempdir().unwrap();let mut store=Store::open(dir.path()).unwrap();let result=store.batch(vec![WriteOperation{kind:"decks".into(),data:json!({"title":"test"}),id:Some("deck".into()),parent_id:None,revision:None,clear_parent:false},WriteOperation{kind:"cards".into(),data:json!({"front":"q","back":"a"}),id:None,parent_id:Some("missing".into()),revision:None,clear_parent:false}]);assert!(result.is_err());assert!(store.list("decks",Default::default()).unwrap().is_empty());assert!(store.list("notes; DROP TABLE notes",Default::default()).is_err());assert!(store.put("settings",json!({"apiKey":"never-store"}),None,None,None).is_err());assert!(store.get("notes","../outside").is_err());}
 #[test] fn independently_deleted_child_stays_deleted_after_parent_restore(){let dir=tempfile::tempdir().unwrap();let mut store=Store::open(dir.path()).unwrap();let deck=store.put("decks",json!({"title":"deck"}),None,None,None).unwrap();let card=store.put("cards",json!({"front":"q","back":"a"}),None,Some(deck.id.clone()),None).unwrap();store.delete("cards",&card.id).unwrap();store.delete("decks",&deck.id).unwrap();store.restore("decks",&deck.id).unwrap();assert!(store.get("cards",&card.id).unwrap().deleted_at.is_some());}
}

/// A second process must never keep a SQLite handle open during restore replacement.
/// Keep this file handle alive for the whole native application lifetime.
pub fn lock_workspace(root: &Path) -> Result<std::fs::File> {
    std::fs::create_dir_all(root).map_err(|_| "Folder data tidak dapat dibuat.")?;
    let file=std::fs::OpenOptions::new().create(true).truncate(false).read(true).write(true).open(root.join("workspace.lock")).map_err(|_| "Kunci ruang kerja tidak dapat dibuka.")?;
    file.try_lock().map_err(|_| "AQIL AI atau Mas AI masih membuka ruang kerja ini. Tutup jendela lain sebelum melanjutkan.".to_string())?;
    Ok(file)
}
#[cfg(test)] mod audit_regressions {
    use super::*;use serde_json::json;use std::sync::atomic::AtomicBool;
    #[test] fn moving_to_inbox_clears_parent_without_changing_schema() {
        let dir=tempfile::tempdir().unwrap();let mut store=Store::open(dir.path()).unwrap();
        let section=store.put("sections",json!({"title":"old Mas AI section"}),None,None,None).unwrap();
        let note=store.put("notes",json!({"title":"Existing note"}),None,Some(section.id),None).unwrap();
        let updated=store.batch(vec![WriteOperation{kind:"notes".into(),id:Some(note.id.clone()),data:note.data,parent_id:None,revision:Some(note.revision),clear_parent:true}]).unwrap();
        assert_eq!(updated[0].parent_id,None);drop(store);
        assert_eq!(Store::open(dir.path()).unwrap().get("notes",&note.id).unwrap().parent_id,None);
    }
    #[test] fn rename_keeps_attachment_integrity_and_rejects_conflict() {
        let dir=tempfile::tempdir().unwrap();let mut store=Store::open(dir.path()).unwrap();let file=store.import_bytes("old.txt",b"original",None,&AtomicBool::new(false)).unwrap();
        let renamed=store.rename_attachment(&file.id,"New title",file.revision).unwrap();assert_eq!(renamed.data["hash"],file.data["hash"]);
        assert!(store.rename_attachment(&file.id,"stale",file.revision).is_err());assert!(store.rename_attachment(&file.id," ",renamed.revision).is_err());
        assert_eq!(store.read_attachment(&file.id).unwrap().bytes,b"original");
    }
    #[test] fn workspace_lock_blocks_second_instance_and_releases_on_close() {
        let dir=tempfile::tempdir().unwrap();let lock=lock_workspace(dir.path()).unwrap();assert!(lock_workspace(dir.path()).is_err());drop(lock);assert!(lock_workspace(dir.path()).is_ok());
    }
}
