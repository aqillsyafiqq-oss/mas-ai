//! Fixed-origin Gemini transport. Tests substitute a loopback server with dummy credentials.
use crate::ai;
use reqwest::{header::{HeaderMap, HeaderValue}, Client, Response};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Model { pub name: String, pub display_name: String }

pub struct GeminiClient { client: Client, base: String }
impl GeminiClient {
    pub fn new(key: &str) -> Result<Self, String> {
        Self::build(key, "https://generativelanguage.googleapis.com/v1beta", false)
    }
    fn build(key: &str, base: &str, loopback_test: bool) -> Result<Self, String> {
        let mut header = HeaderValue::from_str(ai::normalize_api_key(key)?).map_err(|_| "API key tidak dapat dikirim sebagai header aman.")?;
        header.set_sensitive(true);
        let mut headers = HeaderMap::new(); headers.insert("x-goog-api-key", header);
        let builder = Client::builder().default_headers(headers).timeout(Duration::from_secs(60))
            .connect_timeout(Duration::from_secs(15)).redirect(reqwest::redirect::Policy::none());
        let builder = if loopback_test { builder.no_proxy() } else { builder };
        Ok(Self {client: builder.build().map_err(|_| "Klien koneksi aman tidak dapat dibuat.")?, base: base.into()})
    }
    pub async fn models(&self) -> Result<Vec<Model>, String> {
        let mut models = Vec::new(); let mut next = String::new();
        for _ in 0..10 {
            let mut request = self.client.get(format!("{}/models",self.base)).query(&[("pageSize","100")]);
            if !next.is_empty() { request = request.query(&[("pageToken",next.as_str())]); }
            let body = response_json(request.send().await.map_err(network_error)?).await?;
            let entries = body.get("models").and_then(Value::as_array).ok_or("Daftar model Google tidak valid. Coba muat ulang.")?;
            for model in entries {
                let Some(name) = model.get("name").and_then(Value::as_str) else {continue};
                if ai::validate_model(name) && model.get("supportedGenerationMethods").and_then(Value::as_array)
                    .is_some_and(|methods|methods.iter().any(|v|v.as_str()==Some("generateContent"))) {
                    models.push(Model {name:name.into(),display_name:model.get("displayName").and_then(Value::as_str).unwrap_or(name).chars().take(150).collect()});
                }
            }
            next = body.get("nextPageToken").and_then(Value::as_str).unwrap_or("").into();
            if next.is_empty() { models.sort_by(|a,b|a.name.cmp(&b.name));models.dedup_by(|a,b|a.name==b.name);return Ok(models); }
        }
        Err("Daftar model melebihi batas halaman aman. Coba lagi nanti.".into())
    }
    pub async fn generate(&self, model: &str, payload: &Value) -> Result<Value, String> {
        if !ai::validate_model(model) {return Err("Identitas model tidak valid. Muat daftar model dan pilih ulang.".into())}
        response_json(self.client.post(format!("{}/{}:generateContent",self.base,model)).json(payload).send().await.map_err(network_error)?).await
    }
}
fn network_error(error: reqwest::Error) -> String {
    if error.is_timeout() {"Waktu tunggu Google habis. Periksa koneksi, lalu coba lagi.".into()}
    else {"Tidak dapat menghubungi Google. Periksa koneksi internet atau firewall.".into()}
}
async fn response_json(mut response: Response) -> Result<Value, String> {
    let status = response.status().as_u16();
    // Never return Google's free-form error body: it may contain keys or selected material.
    if !response.status().is_success() {
        let mut bytes=Vec::new();
        while let Ok(Some(chunk))=response.chunk().await {if bytes.len()+chunk.len()>64_000 {break}bytes.extend_from_slice(&chunk);}
        // Only allowlisted machine-readable reasons can refine the error. Never echo message.
        let body:Value=serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        let reasons=body.pointer("/error/details").and_then(Value::as_array);
        if let Some(details)=reasons {for detail in details {
            match detail.get("reason").and_then(Value::as_str) {
                Some("API_KEY_INVALID")=>return Err(format!("Google menolak API key (HTTP {status}, API_KEY_INVALID). Periksa key di Google AI Studio; key tersimpan tidak dihapus.")),
                Some("SERVICE_DISABLED")=>return Err(format!("API Google belum diaktifkan untuk proyek ini (HTTP {status}, SERVICE_DISABLED). Periksa pengaturan proyek tanpa mengaktifkan billing otomatis.")),
                Some("API_KEY_SERVICE_BLOCKED" | "API_KEY_HTTP_REFERRER_BLOCKED" | "API_KEY_IP_ADDRESS_BLOCKED")=>return Err(format!("Pembatasan API key menolak akses aplikasi desktop (HTTP {status}). Periksa izin layanan dan pembatasan key di Google.")),
                _=>{}
            }
        }}
        return Err(ai::provider_error(status).into())
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(network_error)? {
        if bytes.len()+chunk.len()>1_000_000 {return Err("Respons Google melebihi batas aman aplikasi.".into())}
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|_| "Format respons Google tidak valid.".into())
}

#[cfg(test)] mod tests {
    use super::*; use serde_json::json; use std::{io::{Read,Write},net::TcpListener};
    fn server(replies: Vec<(u16, Value)>) -> (String, std::thread::JoinHandle<Vec<String>>) {
        let listener=TcpListener::bind("127.0.0.1:0").unwrap();let base=format!("http://{}/v1beta",listener.local_addr().unwrap());
        let handle=std::thread::spawn(move||{let mut paths=Vec::new(); for (status,body) in replies {
            let (mut socket,_)=listener.accept().unwrap();socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
            let mut bytes=Vec::new();let mut buffer=[0;4096];loop {let n=socket.read(&mut buffer).unwrap();bytes.extend_from_slice(&buffer[..n]);if bytes.windows(4).any(|w|w==b"\r\n\r\n"){break}}
            let header=String::from_utf8_lossy(&bytes);paths.push(header.lines().next().unwrap().into());
            let body=body.to_string();write!(socket,"HTTP/1.1 {status} Test\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len()).unwrap();
        }paths}); (base,handle)
    }
    #[tokio::test] async fn http_errors_are_accurate_redacted_and_not_retried() {
        for status in [400,403,404,429,500] {
            let (base,handle)=server(vec![(status,json!({"error":{"message":"DO_NOT_EXPOSE_DUMMY_KEY_OR_NOTE"}}))]);
            let client=GeminiClient::build("dummy-key",&base,true).unwrap();
            let error=client.generate("models/gemini-test",&json!({"contents":[]})).await.unwrap_err();
            assert!(error.contains(&format!("HTTP {status}")));assert!(!error.contains("DO_NOT_EXPOSE"));
            assert_eq!(handle.join().unwrap(),vec!["POST /v1beta/models/gemini-test:generateContent HTTP/1.1"]);
        }
    }
    #[tokio::test] async fn only_allowlisted_provider_reason_is_shown_not_the_raw_message() {
        let (base,handle)=server(vec![(400,json!({"error":{"message":"DUMMY_SECRET","details":[{"reason":"API_KEY_INVALID","metadata":{"secret":"DUMMY_SECRET"}}]}}))]);
        let error=GeminiClient::build("dummy-key",&base,true).unwrap().generate("models/gemini-test",&json!({})).await.unwrap_err();
        assert!(error.contains("API_KEY_INVALID"));assert!(!error.contains("DUMMY_SECRET"));handle.join().unwrap();
    }
    #[tokio::test] async fn discovery_is_paginated_and_filters_unsupported_models() {
        let (base,handle)=server(vec![(200,json!({"models":[{"name":"models/gemini-test","supportedGenerationMethods":["generateContent"]},{"name":"models/embed","supportedGenerationMethods":["embedContent"]}],"nextPageToken":"next"})),(200,json!({"models":[]}))]);
        let models=GeminiClient::build("dummy-key",&base,true).unwrap().models().await.unwrap();assert_eq!(models.len(),1);
        let paths=handle.join().unwrap();assert!(paths[1].contains("pageToken=next"));
    }
    #[tokio::test] async fn listing_does_not_guarantee_generation_and_never_falls_back() {
        let (base,handle)=server(vec![(200,json!({"models":[{"name":"models/gemini-listed","supportedGenerationMethods":["generateContent"]}]})),(404,json!({"error":{"message":"unavailable"}}))]);
        let client=GeminiClient::build("dummy-key",&base,true).unwrap();let models=client.models().await.unwrap();
        assert!(client.generate(&models[0].name,&json!({})).await.unwrap_err().contains("HTTP 404"));
        assert_eq!(handle.join().unwrap().len(),2);
    }
    #[tokio::test] async fn persisted_selection_survives_store_restart_and_generates_answer() {
        let (base,handle)=server(vec![(200,json!({"models":[{"name":"models/gemini-test","supportedGenerationMethods":["generateContent"]}]})),(200,json!({"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"Jawaban setelah restart"}]}}]}))]);
        // Credential supplied only in memory by the test. Store receives no key.
        let client=GeminiClient::build("dummy-key",&base,true).unwrap();
        let available=client.models().await.unwrap();let dir=tempfile::tempdir().unwrap();
        let mut store=crate::Store::open(dir.path()).unwrap();
        store.put("settings",json!({"model":available[0].name,"language":"id","freeTierConfirmed":true}),Some("ai-configuration".into()),None,None).unwrap();drop(store);
        let reopened=crate::Store::open(dir.path()).unwrap();let saved=reopened.get("settings","ai-configuration").unwrap();
        assert_eq!(saved.data["model"],"models/gemini-test");assert!(saved.data.get("key").is_none());
        let response=client.generate(saved.data["model"].as_str().unwrap(),&json!({"contents":[{"role":"user","parts":[{"text":"Apa itu gaya?"}]}]})).await.unwrap();
        assert_eq!(ai::extract_response(&response).unwrap().0,"Jawaban setelah restart");
        assert_eq!(handle.join().unwrap().last().unwrap(),"POST /v1beta/models/gemini-test:generateContent HTTP/1.1");
    }
    #[tokio::test] async fn success_uses_exact_model_and_extracts_only_visible_answer() {
        let (base,handle)=server(vec![(200,json!({"candidates":[{"finishReason":"STOP","content":{"parts":[{"thought":true,"text":"private reasoning"},{"text":"OK"}]}}]}))]);
        let body=GeminiClient::build("dummy-key",&base,true).unwrap().generate("models/gemini-test",&json!({})).await.unwrap();
        assert_eq!(ai::extract_response(&body).unwrap().0,"OK");handle.join().unwrap();
    }
}
