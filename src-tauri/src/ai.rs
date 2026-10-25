use crate::AppState;
use mas_core::ai::{self, AiRequest, Citation, Material};
use reqwest::{header::{HeaderMap, HeaderValue}, Client, Response};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{sync::atomic::{AtomicBool, Ordering}, time::Duration};
use tauri::State;

const CONFIG_ID: &str = "ai-configuration";
const API: &str = "https://generativelanguage.googleapis.com/v1beta";
static GENERATING: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConfig { pub has_key: bool, pub model: String, pub free_tier_confirmed: bool, pub language: String }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Model { pub name: String, pub display_name: String }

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

fn client(key: &str) -> Result<Client, String> {
    let mut header = HeaderValue::from_str(key).map_err(|_| "Format API key tidak valid.")?;
    header.set_sensitive(true);
    let mut headers = HeaderMap::new(); headers.insert("x-goog-api-key", header);
    Client::builder().default_headers(headers).timeout(Duration::from_secs(60))
        .connect_timeout(Duration::from_secs(15)).redirect(reqwest::redirect::Policy::none())
        .build().map_err(|_| "Klien koneksi aman tidak dapat dibuat.".into())
}

fn network_error(error: reqwest::Error) -> String {
    if error.is_timeout() { "Waktu tunggu Google habis. Periksa koneksi, lalu coba lagi.".into() }
    else { "Tidak dapat menghubungi Google. Periksa koneksi internet atau firewall.".into() }
}

async fn json_response(mut response: Response) -> Result<Value, String> {
    if !response.status().is_success() { return Err(ai::provider_error(response.status().as_u16()).into()); }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(network_error)? {
        if bytes.len() + chunk.len() > 1_000_000 { return Err("Respons Google melebihi batas aman aplikasi.".into()); }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|_| "Format respons Google tidak valid.".into())
}

async fn discover(key: &str) -> Result<Vec<Model>, String> {
    let client = client(key)?;
    let mut models = Vec::new();
    let mut next = String::new();
    for _ in 0..10 {
        let mut request = client.get(format!("{API}/models")).query(&[("pageSize", "100")]);
        if !next.is_empty() { request = request.query(&[("pageToken", next.as_str())]); }
        let body = json_response(request.send().await.map_err(network_error)?).await?;
        for model in body.get("models").and_then(Value::as_array).into_iter().flatten() {
            let Some(name) = model.get("name").and_then(Value::as_str) else { continue; };
            if !ai::validate_model(name) { continue; }
            let supports = model.get("supportedGenerationMethods").and_then(Value::as_array)
                .is_some_and(|methods| methods.iter().any(|v| v.as_str() == Some("generateContent")));
            if supports { models.push(Model {name:name.to_owned(),display_name:model.get("displayName").and_then(Value::as_str).unwrap_or(name).chars().take(150).collect()}); }
        }
        next = body.get("nextPageToken").and_then(Value::as_str).unwrap_or("").to_owned();
        if next.is_empty() { break; }
    }
    models.sort_by(|a,b|a.name.cmp(&b.name)); models.dedup_by(|a,b|a.name==b.name);
    Ok(models)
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
    discover(&read_key()?.ok_or("Simpan API key Gemini terlebih dahulu.")?).await
}

// Explicit runtime validation; never sends notes or user prompts.
#[tauri::command]
pub async fn ai_probe_model(model: String) -> Result<String, String> {
    if !ai::validate_model(&model) { return Err("Pilih model yang valid.".into()); }
    let key = read_key()?.ok_or("Simpan API key terlebih dahulu.")?;
    let payload = json!({
        "contents": [{"role": "user", "parts": [{"text": "Balas satu kata: OK"}]}],
        "generationConfig": {"maxOutputTokens": 64}
    });
    let response = client(&key)?.post(format!("{API}/{model}:generateContent"))
        .json(&payload).send().await.map_err(network_error)?;
    let body = json_response(response).await?;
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
    let body=json_response(client(&key)?.post(format!("{API}/{}:generateContent",config.model)).json(&payload).send().await.map_err(network_error)?).await?;
    let (text,input_tokens,output_tokens)=ai::extract_response(&body)?;
    let (text,used)=ai::sanitize_citations(&text,&citations);
    Ok(AiResult {text,citations:used,model:config.model,input_tokens,output_tokens})
}
