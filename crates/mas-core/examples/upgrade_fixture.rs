//! Disposable CI fixture; never runs against a user's installation.
use mas_core::Store;
use serde_json::json;
use std::{path::Path,sync::atomic::AtomicBool};
fn main(){
 let args:Vec<String>=std::env::args().collect();assert_eq!(args.len(),3);
 let mut store=Store::open(Path::new(&args[2])).expect("CI database open failed");
 match args[1].as_str(){
 "seed"=>{
  store.put("notes",json!({"title":"Legacy Mas AI note","text":"Preserved across upgrade","content":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Preserved across upgrade"}]}]},"tags":["ci-legacy"],"version":1}),Some("ci-upgrade-note".into()),None,None).unwrap();
  store.import_bytes("legacy-material.txt",b"Legacy attachment content",Some("ci-upgrade-note".into()),&AtomicBool::new(false)).unwrap();
 },
 "verify"=>{
  assert_eq!(store.get("notes","ci-upgrade-note").unwrap().data["text"],"Preserved across upgrade");
  let attachments=store.list("attachments",Default::default()).unwrap();
  assert!(attachments.iter().any(|a|store.read_attachment(&a.id).unwrap().bytes==b"Legacy attachment content"));
  store.integrity_check().unwrap();
 },_=>panic!("Unknown CI fixture action")}
}
