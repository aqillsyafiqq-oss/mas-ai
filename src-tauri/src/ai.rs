use crate::AppState;
use mas_core::ai::{self, AiRequest, Citation, Material};
use mas_core::gemini::{GeminiClient, Model};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::State;

const CONFIG_ID: &str = "ai-configuration";
static GENERATING: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConfig { pub has_key: bool, pub model: String, pub free_tier_confirmed: bool, pub language: String }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiResult { pub text: String, pub citations: Vec<Citation>, pub model: String, pub input_tokens: Option<u64>, pub output_tokens: Option<u64> }

#[cfg(windows)]
fn key_entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new("id.masai.desktop", "gemini-api-key").map_err(|_| "Windows Credential Manager tidak dapat dibuka.".into())
}
#[cfg(windows)]
fn read_key() -> Result<Option<String>, String> {
    match key_entry()?.get_password() {
        Ok(key) => Ok(Some(key)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err("API key tidak dapat dibaca dari Windows Credential Manager.".into()),
    }
}
#[cfg(not(windows))]
fn read_key() -> Result<Option<String>, String> { Ok(None) }
#[cfg(windows)]
fn save_key(key: &str) -> Result<(), String> { key_entry()?.set_password(key).map_err(|_| "API key gagal disimpan di Windows Credential Manager.".into()) }
#[cfg(not(windows))]
fn save_key(_: &str) -> Result<(), String> { Err("Penyimpanan key aman pada rilis ini tersedia di Windows. Tidak ada fallback key dalam teks biasa.".into()) }
#[cfg(windows)]
fn delete_key() -> Result<(), String> {
    match key_entry()?.delete_credential() { Ok(()) | Err(keyring::Error::NoEntry) => Ok(()), Err(_) => Err("API key gagal dihapus dari Windows Credential Manager.".into()) }
}
#[cfg(not(windows))]
fn delete_key() -> Result<(), String> { Ok(()) }

fn load_config(state: &AppState) -> Result<AiConfig, String> {
    let store = state.store.lock().map_err(|_| "Penyimpanan sedang tidak tersedia.")?;
    let data = store.get("settings", CONFIG_ID).ok().map(|v| v.data).unwrap_or(json!({}));
    Ok(AiConfig {
        has_key: read_key()?.is_some(),
        model: data.get("model").and_then(Value::as_str).unwrap_or("").to_owned(),
        free_tier_confirmed: data.get("freeTierConfirmed").and_then(Value::as_bool).unwrap_or(false),
        language: data.get("language").and_then(Value::as_str).filter(|v| *v == "en").unwrap_or("id").to_owned(),
    })
}

#[tauri::command]
pub fn ai_config(state: State<'_, AppState>) -> Result<AiConfig, String> { load_config(&state) }

#[tauri::command]
pub async fn ai_save_config(state: State<'_, AppState>, model: String, free_tier_confirmed: bool, language: String, key: Option<String>) -> Result<AiConfig, String> {
    if !["id", "en"].contains(&language.as_str()) || (!model.is_empty() && !ai::validate_model(&model)) {
        return Err("Pengaturan model atau bahasa tidak valid.".into());
    }
    if model.is_empty() && free_tier_confirmed { return Err("Pilih model sebelum mengonfirmasi Free Tier.".into()); }
    if let Some(key) = key.filter(|v| !v.is_empty()) {
        let normalized = ai::normalize_api_key(&key)?;
        save_key(normalized)?;
    }
    // The model list is not proof of generation access (legacy models can be restricted).
    if !model.is_empty() && read_key()?.is_none() { return Err("Simpan API key terlebih dahulu.".into()); }
    {
        let mut store = state.store.lock().map_err(|_| "Penyimpanan sedang tidak tersedia.")?;
        let revision = store.get("settings", CONFIG_ID).ok().map(|v|v.revision);
        store.put("settings", json!({"title":"Pengaturan Gemini","model":model,"freeTierConfirmed":free_tier_confirmed,"language":language}), Some(CONFIG_ID.into()),None,revision)?;
    }
    load_config(&state)
}

#[tauri::command]
pub fn ai_remove_key(state: State<'_, AppState>) -> Result<(), String> {
    delete_key()?;
    let mut store = state.store.lock().map_err(|_| "Penyimpanan sedang tidak tersedia.")?;
    if let Ok(old) = store.get("settings", CONFIG_ID) {
        let mut data=old.data; data["freeTierConfirmed"]=json!(false);
        store.put("settings",data,Some(CONFIG_ID.into()),None,Some(old.revision))?;
    }
    Ok(())
}

#[tauri::command]
pub async fn ai_models() -> Result<Vec<Model>, String> {
    GeminiClient::new(&read_key()?.ok_or("Simpan API key Gemini terlebih dahulu.")?)?.models().await
}

// Explicit runtime validation; never sends notes or user prompts.
#[tauri::command]
pub async fn ai_probe_model(model: String, free_tier_confirmed: bool) -> Result<String, String> {
    ai::validate_probe(&model, free_tier_confirmed)?;
    if !ai::validate_model(&model) { return Err("Pilih model yang valid.".into()); }
    let key = read_key()?.ok_or("Simpan API key terlebih dahulu.")?;
    let payload = json!({
        "contents": [{"role": "user", "parts": [{"text": "Balas satu kata: OK"}]}],
        "generationConfig": {"maxOutputTokens": 1024}
    });
    let body = GeminiClient::new(&key)?.generate(&model, &payload).await?;
    let (answer, _, _) = ai::extract_response(&body)?;
    if answer.trim().is_empty() { return Err("Google tidak mengembalikan jawaban uji.".into()); }
    Ok("Uji berhasil: Google menghasilkan jawaban dengan model ini.".into())
}

struct GeneratingGuard;
impl Drop for GeneratingGuard { fn drop(&mut self) { GENERATING.store(false,Ordering::Release); } }

#[tauri::command]
pub async fn ai_generate(state: State<'_, AppState>, request: AiRequest) -> Result<AiResult, String> {
    ai::validate_request(&request)?;
    if GENERATING.compare_exchange(false,true,Ordering::AcqRel,Ordering::Acquire).is_err() {
        return Err("Permintaan AI lain sedang diproses. Tunggu sampai selesai.".into());
    }
    let _guard = GeneratingGuard;
    let config = load_config(&state)?;
    if !config.free_tier_confirmed || !ai::validate_model(&config.model) {
        return Err("AI dinonaktifkan. Pilih model tersedia dan konfirmasi kelayakan Free Tier di Pengaturan.".into());
    }
    let key = read_key()?.ok_or("API key belum disimpan. Buka Pengaturan Gemini.")?;
    let materials = {
        let store = state.store.lock().map_err(|_| "Penyimpanan sedang tidak tersedia.")?;
        let mut materials = Vec::new();
        for source in &request.sources {
            let entity = store.get(&source.kind,&source.id)?;
            if entity.deleted_at.is_some() { return Err("Salah satu sumber telah dihapus. Pilih ulang sumber.".into()); }
            let title: String = entity.data.get("title").and_then(Value::as_str).unwrap_or("Sumber lokal").chars().take(200).collect();
            let initial_count = materials.len();
            let mut remaining = 500_000usize;
            if source.kind == "attachments" {
                if let Some(sections) = entity.data.get("sources").and_then(Value::as_array) {
                    for section in sections {
                        if let Some(text) = section.get("text").and_then(Value::as_str) {
                            if remaining == 0 { break; }
                            let bounded: String = text.chars().take(remaining).collect();
                            remaining -= bounded.chars().count();
                            if !bounded.trim().is_empty() {
                                materials.push(Material {title:title.clone(),label:section.get("label").and_then(Value::as_str).unwrap_or("Dokumen").chars().take(200).collect(),text:bounded});
                            }
                        }
                    }
                }
            }
            if materials.len() == initial_count {
                let text=entity.data.get("text").and_then(Value::as_str).unwrap_or("");
                if text.trim().is_empty() { return Err(format!("Sumber ‘{title}’ tidak memiliki teks yang dapat diproses. OCR dan transkripsi belum tersedia.")); }
                materials.push(Material {title,label:if source.kind=="notes" {"Catatan".into()} else {"Dokumen".into()},text:text.chars().take(500_000).collect()});
            }
        }
        materials
    };
    let citations = ai::retrieve(&materials, &request.prompt);
    if !request.sources.is_empty() && citations.is_empty() { return Err("Sumber terpilih tidak memiliki teks yang dapat diproses.".into()); }
    let mut content = format!("USER REQUEST:\n{}\n\nSELECTED SOURCE EXCERPTS:\n",request.prompt);
    for citation in &citations {
        content.push_str(&format!("\n<SOURCE id=\"{}\">\nTitle: {}\nLocation: {}\n{}\n</SOURCE>\n",citation.id,citation.title,citation.label,citation.excerpt));
    }
    let mut generation = json!({"temperature":0.35,"maxOutputTokens":8192});
    if ["cards","quiz","mindmap"].contains(&request.operation.as_str()) { generation["responseMimeType"]=json!("application/json"); }
    let payload = json!({"systemInstruction":{"parts":[{"text":ai::system_instruction(&request)}]},"contents":[{"role":"user","parts":[{"text":content}]}],"generationConfig":generation});
    let body=GeminiClient::new(&key)?.generate(&config.model,&payload).await?;
    let (text,input_tokens,output_tokens)=ai::extract_response(&body)?;
    let (text,used)=ai::sanitize_citations(&text,&citations);
    Ok(AiResult {text,citations:used,model:config.model,input_tokens,output_tokens})
}

#[cfg(all(test, windows))]
mod credential_tests {
    #[test]
    fn isolated_dummy_credential_roundtrip_does_not_access_user_key() {
        let service=format!("id.masai.desktop.ci.{}.{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos());
        let entry=keyring::Entry::new(&service,"dummy-integration-test").unwrap();
        entry.set_password("dummy-not-a-google-key").unwrap();
        let read=entry.get_password();let deleted=entry.delete_credential();
        assert_eq!(read.unwrap(),"dummy-not-a-google-key");deleted.unwrap();
    }
}
