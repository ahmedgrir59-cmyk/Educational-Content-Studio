use serde::Serialize;
use std::{fs::{self, File, OpenOptions}, io::{Read, Write}, path::PathBuf, time::{SystemTime, UNIX_EPOCH}};
use tauri::{AppHandle, Manager};
use zeroize::Zeroizing;

use crate::{container, security};

const RECOVERY_DIR: &str = "recovery-v1";
const BASELINE_FILE: &str = "latest.ecsbase";
const JOURNAL_FILE: &str = "latest.ecslog";
const MAX_JOURNAL_BYTES: u64 = 64 * 1024 * 1024;
const MAX_RECORD_BYTES: usize = 16 * 1024 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryLoadResult {
    pub baseline_project_json: String,
    pub command_batches_json: Vec<String>,
    pub updated_at: i64,
}

fn err<E: std::fmt::Display>(value: E) -> String { value.to_string() }
fn now_unix() -> i64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|v| v.as_secs() as i64).unwrap_or(0) }
fn recovery_root(app: &AppHandle) -> Result<PathBuf, String> { Ok(app.path().app_local_data_dir().map_err(err)?.join(RECOVERY_DIR)) }
fn baseline_path(app: &AppHandle) -> Result<PathBuf, String> { Ok(recovery_root(app)?.join(BASELINE_FILE)) }
fn journal_path(app: &AppHandle) -> Result<PathBuf, String> { Ok(recovery_root(app)?.join(JOURNAL_FILE)) }

pub fn reset_baseline(app: &AppHandle, project_json: &str, key: &Zeroizing<Vec<u8>>) -> Result<(), String> {
    if project_json.len() > 512 * 1024 * 1024 { return Err("Recovery baseline أكبر من الحد الحالي".into()); }
    let root = recovery_root(app)?;
    fs::create_dir_all(&root).map_err(err)?;
    let encoded = container::encode(project_json.as_bytes(), key.as_slice(), container::KIND_RECOVERY_BASE)?;
    container::atomic_write(&baseline_path(app)?, &encoded)?;
    let journal = journal_path(app)?;
    if journal.exists() { fs::remove_file(journal).map_err(err)?; }
    Ok(())
}

pub fn append_batches(app: &AppHandle, batches: &[String], key: &Zeroizing<Vec<u8>>) -> Result<(), String> {
    if batches.is_empty() { return Ok(()); }
    let baseline = baseline_path(app)?;
    if !baseline.exists() { return Err("لا توجد Recovery baseline. يلزم إنشاء نقطة أساس أولًا".into()); }
    let root = recovery_root(app)?;
    fs::create_dir_all(&root).map_err(err)?;
    let journal = journal_path(app)?;
    let mut current_size = fs::metadata(&journal).map(|m| m.len()).unwrap_or(0);
    if current_size > MAX_JOURNAL_BYTES { return Err("سجل الاسترجاع وصل للحد ويحتاج Checkpoint جديد".into()); }

    let mut out = OpenOptions::new().create(true).append(true).open(&journal).map_err(err)?;
    for batch in batches {
        if batch.len() > MAX_RECORD_BYTES { return Err("دفعة استرجاع أكبر من الحد الآمن".into()); }
        let encrypted = container::encode(batch.as_bytes(), key.as_slice(), container::KIND_RECOVERY_LOG)?;
        let len = encrypted.len() as u64;
        let record_size=len.saturating_add(8);
        if current_size.saturating_add(record_size) > MAX_JOURNAL_BYTES { return Err("سجل الاسترجاع يحتاج Checkpoint جديد".into()); }
        out.write_all(&len.to_le_bytes()).map_err(err)?;
        out.write_all(&encrypted).map_err(err)?;
        current_size=current_size.saturating_add(record_size);
    }
    out.flush().map_err(err)?;
    out.sync_data().map_err(err)?;
    Ok(())
}

pub fn load(app: &AppHandle, key: &Zeroizing<Vec<u8>>) -> Result<Option<RecoveryLoadResult>, String> {
    let baseline = baseline_path(app)?;
    if !baseline.exists() { return Ok(None); }
    // A clean baseline is silent. A recovery candidate exists only after at least
    // one committed command was journaled after that baseline.
    let journal = journal_path(app)?;
    if !journal.exists() || fs::metadata(&journal).map_err(err)?.len() == 0 { return Ok(None); }
    let base_data = container::read_file(&baseline)?;
    let (_, plain) = container::decode(&base_data, key.as_slice(), Some(container::KIND_RECOVERY_BASE))?;
    let baseline_project_json = String::from_utf8(plain).map_err(|_| "Recovery baseline ليست UTF-8 صالحة".to_string())?;
    let mut command_batches_json = Vec::new();
    if journal.exists() {
        let mut file = File::open(&journal).map_err(err)?;
        loop {
            let mut len_bytes=[0u8;8];
            match file.read_exact(&mut len_bytes) {
                Ok(()) => {}
                Err(e) if e.kind()==std::io::ErrorKind::UnexpectedEof => break,
                Err(e) => return Err(e.to_string()),
            }
            let len=u64::from_le_bytes(len_bytes) as usize;
            if len==0 || len>MAX_RECORD_BYTES*2 { break; }
            let mut record=vec![0u8;len];
            if file.read_exact(&mut record).is_err() { break; }
            match container::decode(&record,key.as_slice(),Some(container::KIND_RECOVERY_LOG)) {
                Ok((_,plain)) => {
                    if let Ok(text)=String::from_utf8(plain) { command_batches_json.push(text); }
                    else { break; }
                }
                Err(_) => break, // preserve last known-good prefix if the journal tail was interrupted.
            }
        }
    }
    let updated_at = fs::metadata(&journal).or_else(|_|fs::metadata(&baseline)).ok()
        .and_then(|m|m.modified().ok()).and_then(|t|t.duration_since(UNIX_EPOCH).ok()).map(|d|d.as_secs() as i64).unwrap_or_else(now_unix);
    Ok(Some(RecoveryLoadResult { baseline_project_json, command_batches_json, updated_at }))
}

pub fn clear(app: &AppHandle) -> Result<(), String> {
    for path in [baseline_path(app)?,journal_path(app)?] { if path.exists(){let _=fs::remove_file(path);} }
    Ok(())
}

pub fn session_key(state: &security::SecurityState) -> Result<Zeroizing<Vec<u8>>, String> {
    security::session_recovery_key(state)
}
