use aes_gcm::{aead::{Aead, Payload}, Aes256Gcm, KeyInit, Nonce};
use rand::{rngs::OsRng, RngCore};
use std::{fs::{self, File}, io::{Read, Write}, path::{Path, PathBuf}};
use uuid::Uuid;
use zeroize::Zeroizing;

pub const MAGIC: [u8; 8] = [0x45,0x43,0x53,0x42,0x49,0x4e,0x31,0x00]; // ECSBIN1\0
pub const FORMAT_VERSION: u16 = 1;
pub const KIND_PROJECT: u8 = 1;
pub const KIND_SHOW: u8 = 2;
pub const KIND_RECOVERY_BASE: u8 = 3;
pub const KIND_RECOVERY_LOG: u8 = 4;
const HEADER_LEN: usize = 62;
const NONCE_LEN: usize = 12;
const FILE_KEY_LEN: usize = 32;
const MAX_CONTAINER_BYTES: u64 = 8 * 1024 * 1024 * 1024;

fn err<E: std::fmt::Display>(value: E) -> String { value.to_string() }

fn aad(kind: u8, key_epoch: u8, file_id: &[u8;16], suffix: &str) -> Vec<u8> {
    // key_epoch=0 preserves the v1.15.4-and-earlier AAD for recovery/tests.
    let mut out = Vec::with_capacity(8 + 2 + 2 + 16 + suffix.len() + 1);
    out.extend_from_slice(&MAGIC);
    out.extend_from_slice(&FORMAT_VERSION.to_le_bytes());
    out.push(kind);
    if key_epoch != 0 { out.push(key_epoch); }
    out.extend_from_slice(file_id);
    out.push(b'|');
    out.extend_from_slice(suffix.as_bytes());
    out
}

fn seal(key: &[u8], nonce: &[u8;NONCE_LEN], plain: &[u8], aad_bytes: &[u8]) -> Result<Vec<u8>, String> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "مفتاح التشفير غير صالح".to_string())?;
    cipher.encrypt(Nonce::from_slice(nonce), Payload { msg: plain, aad: aad_bytes })
        .map_err(|_| "تعذر تشفير حاوية ECS".to_string())
}

fn open(key: &[u8], nonce: &[u8;NONCE_LEN], sealed: &[u8], aad_bytes: &[u8]) -> Result<Vec<u8>, String> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "مفتاح فك التشفير غير صالح".to_string())?;
    cipher.decrypt(Nonce::from_slice(nonce), Payload { msg: sealed, aad: aad_bytes })
        .map_err(|_| "فشل التحقق من سلامة أو تشفير ملف ECS".to_string())
}

pub fn encode_for_epoch(plaintext: &[u8], content_key: &[u8], kind: u8, key_epoch: u8) -> Result<Vec<u8>, String> {
    if content_key.len() != 32 { return Err("Session content key غير صالحة".into()); }
    if !matches!(kind, KIND_PROJECT | KIND_SHOW | KIND_RECOVERY_BASE | KIND_RECOVERY_LOG) { return Err("نوع حاوية ECS غير مدعوم".into()); }
    if matches!(kind, KIND_PROJECT | KIND_SHOW) && key_epoch == 0 { return Err("ملفات المشروع/العرض التجارية تتطلب Content-key epoch".into()); }
    let mut file_id = [0u8;16];
    file_id.copy_from_slice(Uuid::new_v4().as_bytes());
    let mut file_key = Zeroizing::new(vec![0u8; FILE_KEY_LEN]);
    OsRng.fill_bytes(file_key.as_mut_slice());
    let mut wrap_nonce = [0u8; NONCE_LEN]; OsRng.fill_bytes(&mut wrap_nonce);
    let mut payload_nonce = [0u8; NONCE_LEN]; OsRng.fill_bytes(&mut payload_nonce);
    let wrapped_key = seal(content_key, &wrap_nonce, file_key.as_slice(), &aad(kind, key_epoch, &file_id, "file-key"))?;
    let payload = seal(file_key.as_slice(), &payload_nonce, plaintext, &aad(kind, key_epoch, &file_id, "payload"))?;
    if wrapped_key.len() > u16::MAX as usize { return Err("Wrapped key أكبر من صيغة الحاوية".into()); }
    let mut header = Vec::with_capacity(HEADER_LEN);
    header.extend_from_slice(&MAGIC);
    header.extend_from_slice(&FORMAT_VERSION.to_le_bytes());
    header.push(kind);
    header.push(key_epoch); // authenticated by the AAD for epoch-aware containers
    header.extend_from_slice(&file_id);
    header.extend_from_slice(&wrap_nonce);
    header.extend_from_slice(&(wrapped_key.len() as u16).to_le_bytes());
    header.extend_from_slice(&payload_nonce);
    header.extend_from_slice(&(payload.len() as u64).to_le_bytes());
    debug_assert_eq!(header.len(), HEADER_LEN);
    let mut out = Vec::with_capacity(header.len() + wrapped_key.len() + payload.len());
    out.extend_from_slice(&header);
    out.extend_from_slice(&wrapped_key);
    out.extend_from_slice(&payload);
    Ok(out)
}

pub fn encode(plaintext: &[u8], content_key: &[u8], kind: u8) -> Result<Vec<u8>, String> {
    // Recovery/tests keep the legacy epoch-0 encoding. Production project/show
    // callers use encode_for_epoch so the key generation is authenticated.
    encode_for_epoch(plaintext, content_key, kind, 0)
}

pub fn header_key_epoch(data: &[u8]) -> Result<u8, String> {
    if data.len() < HEADER_LEN || data[0..8] != MAGIC { return Err("الملف ليس حاوية ECS صالحة".into()); }
    Ok(data[11])
}

pub fn decode_for_epoch(data: &[u8], content_key: &[u8], expected_kind: Option<u8>, expected_epoch: Option<u8>) -> Result<(u8, Vec<u8>), String> {
    if content_key.len() != 32 { return Err("Session content key غير صالحة".into()); }
    if data.len() < HEADER_LEN { return Err("الملف أقصر من Header حاوية ECS".into()); }
    if data[0..8] != MAGIC { return Err("الملف ليس حاوية ECS صالحة".into()); }
    let version = u16::from_le_bytes([data[8], data[9]]);
    if version != FORMAT_VERSION { return Err(format!("إصدار حاوية ECS غير مدعوم: {version}")); }
    let kind = data[10];
    let key_epoch = data[11];
    if !matches!(kind, KIND_PROJECT | KIND_SHOW | KIND_RECOVERY_BASE | KIND_RECOVERY_LOG) { return Err("نوع حاوية ECS غير معروف".into()); }
    if let Some(expected) = expected_kind { if expected != kind { return Err("نوع الملف لا يطابق العملية المطلوبة".into()); } }
    if let Some(expected) = expected_epoch {
        if key_epoch != expected { return Err(format!("ملف ECS مشفر بقدرة محتوى epoch {key_epoch} بينما الجلسة الحالية epoch {expected}. يلزم مسار ترقية/جلسة متوافقة.")); }
    }
    let file_id: [u8;16] = data[12..28].try_into().map_err(|_| "File ID غير صالح".to_string())?;
    let wrap_nonce: [u8;NONCE_LEN] = data[28..40].try_into().map_err(|_| "Wrap nonce غير صالح".to_string())?;
    let wrap_len = u16::from_le_bytes([data[40], data[41]]) as usize;
    let payload_nonce: [u8;NONCE_LEN] = data[42..54].try_into().map_err(|_| "Payload nonce غير صالح".to_string())?;
    let payload_len = u64::from_le_bytes(data[54..62].try_into().map_err(|_| "Payload length غير صالح".to_string())?) as usize;
    let wrapped_start = HEADER_LEN;
    let wrapped_end = wrapped_start.checked_add(wrap_len).ok_or_else(|| "حجم الحاوية غير صالح".to_string())?;
    let payload_end = wrapped_end.checked_add(payload_len).ok_or_else(|| "حجم الحاوية غير صالح".to_string())?;
    if payload_end != data.len() { return Err("حجم حاوية ECS لا يطابق Header أو الملف تالف".into()); }
    let mut file_key = Zeroizing::new(open(content_key, &wrap_nonce, &data[wrapped_start..wrapped_end], &aad(kind, key_epoch, &file_id, "file-key"))?);
    if file_key.len() != FILE_KEY_LEN { return Err("File key داخل الحاوية غير صالحة".into()); }
    let plain = open(file_key.as_slice(), &payload_nonce, &data[wrapped_end..payload_end], &aad(kind, key_epoch, &file_id, "payload"))?;
    file_key.as_mut_slice().fill(0);
    Ok((kind, plain))
}

pub fn decode(data: &[u8], content_key: &[u8], expected_kind: Option<u8>) -> Result<(u8, Vec<u8>), String> {
    decode_for_epoch(data, content_key, expected_kind, None)
}

pub fn read_file(path: &Path) -> Result<Vec<u8>, String> {
    let metadata = fs::metadata(path).map_err(err)?;
    if !metadata.is_file() { return Err("المسار ليس ملفًا".into()); }
    if metadata.len() > MAX_CONTAINER_BYTES { return Err("ملف ECS أكبر من الحد الحالي 8GB".into()); }
    let mut file = File::open(path).map_err(err)?;
    let mut data = Vec::with_capacity(metadata.len().min(128 * 1024 * 1024) as usize);
    file.read_to_end(&mut data).map_err(err)?;
    Ok(data)
}

pub fn atomic_write(path: &Path, data: &[u8]) -> Result<(), String> {
    let parent = path.parent().ok_or_else(|| "مسار الحفظ غير صالح".to_string())?;
    fs::create_dir_all(parent).map_err(err)?;
    let temp = path.with_extension(format!("{}.ecs-writing", path.extension().and_then(|v| v.to_str()).unwrap_or("tmp")));
    {
        let mut out = File::create(&temp).map_err(err)?;
        out.write_all(data).map_err(err)?;
        out.flush().map_err(err)?;
        out.sync_all().map_err(err)?;
    }
    let backup = path.with_extension(format!("{}.ecs-last-good", path.extension().and_then(|v| v.to_str()).unwrap_or("bak")));
    if path.exists() {
        if backup.exists() { let _ = fs::remove_file(&backup); }
        fs::rename(path, &backup).map_err(err)?;
    }
    match fs::rename(&temp, path) {
        Ok(()) => { if backup.exists() { let _ = fs::remove_file(&backup); } Ok(()) }
        Err(e) => {
            let _ = fs::remove_file(&temp);
            if backup.exists() && !path.exists() { let _ = fs::rename(&backup, path); }
            Err(e.to_string())
        }
    }
}

pub fn suggested_file_name(value: &str, extension: &str) -> String {
    let mut clean = value.chars().map(|c| if "\\/:*?\"<>|".contains(c) { '_' } else { c }).collect::<String>();
    clean = clean.trim().trim_matches('.').to_string();
    if clean.is_empty() { clean = "مشروع تعليمي".into(); }
    if !clean.to_ascii_lowercase().ends_with(&format!(".{extension}")) { clean.push('.'); clean.push_str(extension); }
    clean
}

pub fn extension_for_kind(kind: u8) -> &'static str { if kind == KIND_SHOW { "ecsshow" } else { "ecsproj" } }
pub fn kind_label(kind: u8) -> &'static str { match kind { KIND_SHOW => "عرض ECS", KIND_RECOVERY_BASE => "نقطة استرجاع ECS", KIND_RECOVERY_LOG => "سجل استرجاع ECS", _ => "مشروع ECS" } }
pub fn temp_path_for_test(root: &Path) -> PathBuf { root.join(format!("ecs-container-{}.ecsproj", Uuid::new_v4())) }
