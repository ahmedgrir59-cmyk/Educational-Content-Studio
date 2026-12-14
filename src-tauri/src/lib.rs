mod security;
mod container;
mod container_v2;
mod recovery;
use serde::Serialize;
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{Read, Seek, SeekFrom, Write},
    path::{Component, Path, PathBuf},
    sync::{atomic::{AtomicU64, Ordering}, Mutex},
};
use tauri::{AppHandle, Manager, State};
use zip::ZipArchive;

const DESKTOP_BRIDGE_PROTOCOL: u32 = 5;
const PROJECT_SCHEMA_VERSION: u32 = 5;
const MAX_TEXT_BYTES: u64 = 64 * 1024 * 1024;
const MAX_ENTRY_BYTES: u64 = 1024 * 1024 * 1024;
const MAX_ZIP_ENTRIES: usize = 20_000;
const MAX_ZIP_UNCOMPRESSED_BYTES: u64 = 8 * 1024 * 1024 * 1024;
const MAX_ZIP_COMPRESSION_RATIO: u64 = 250;
const MAX_NATIVE_MEDIA_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const MAX_NATIVE_CACHE_BYTES: u64 = 12 * 1024 * 1024 * 1024;

#[derive(Default)]
struct NativeIoState {
    grants: Mutex<HashMap<String, PathBuf>>,
    packages: Mutex<HashMap<String, PathBuf>>,
    counter: AtomicU64,
}

impl NativeIoState {
    fn token(&self, prefix: &str) -> String {
        format!("{}-{}-{}", prefix, std::process::id(), self.counter.fetch_add(1, Ordering::Relaxed) + 1)
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopRuntimeInfo {
    runtime: &'static str,
    native_core_version: &'static str,
    os: &'static str,
    arch: &'static str,
    bridge_protocol: u32,
    project_schema: u32,
    security_mode: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopCapabilities {
    native_file_system: bool,
    native_zip_import: bool,
    encrypted_project_containers: bool,
    licensing: bool,
    session_entitlements: bool,
    teacher_runtime: bool,
    licensing_configured: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeFileSelection {
    grant_id: String,
    file_name: String,
    extension: String,
    size_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeZipEntry {
    name: String,
    compressed_size: u64,
    uncompressed_size: u64,
    compression_method: u16,
    flags: u16,
    local_header_offset: u64,
    is_directory: bool,
    name_encoding: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeZipOpenResult {
    package_id: String,
    file_name: String,
    size_bytes: u64,
    entries: Vec<NativeZipEntry>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeMaterializedEntry {
    native_path: String,
    size_bytes: u64,
    mime_type: String,
}


#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativePickedMedia {
    native_path: String,
    size_bytes: u64,
    mime_type: String,
    file_name: String,
    kind: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeEcsOpenResult {
    grant_id: String,
    file_name: String,
    kind: String,
    project_json: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeEcsSaveResult {
    grant_id: String,
    file_name: String,
    native_path: String,
    size_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeEcsShowOpenResult {
    grant_id: String,
    file_name: String,
    kind: String,
    show_json: String,
}

fn err<E: std::fmt::Display>(value: E) -> String { value.to_string() }

fn safe_relative(name: &str) -> Result<PathBuf, String> {
    let normalized = name.replace('\\', "/");
    let path = Path::new(&normalized);
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => out.push(part),
            Component::CurDir => {}
            _ => return Err(format!("مسار غير آمن داخل الباكدج: {name}")),
        }
    }
    if out.as_os_str().is_empty() { return Err("مسار ZIP فارغ".into()); }
    Ok(out)
}

fn preflight_zip_entry_count(path:&Path)->Result<(),String>{
    let mut file=File::open(path).map_err(err)?;let len=file.metadata().map_err(err)?.len();
    let tail_len=len.min(65_557) as usize;if tail_len<22{return Err("ZIP صغير/تالف".into());}
    file.seek(SeekFrom::End(-(tail_len as i64))).map_err(err)?;let mut tail=vec![0u8;tail_len];file.read_exact(&mut tail).map_err(err)?;
    let sig=[0x50,0x4b,0x05,0x06];let pos=(0..=tail.len()-4).rev().find(|&i|tail[i..i+4]==sig).ok_or_else(||"ZIP لا يحتوي End Of Central Directory صالح".to_string())?;
    if pos+12>tail.len(){return Err("ZIP EOCD مقطوع".into());}let total=u16::from_le_bytes([tail[pos+10],tail[pos+11]]) as usize;
    if total==0xffff{return Err("ZIP64 غير مسموح حاليًا في الاستيراد التجاري؛ أعد ضغط الحزمة كـZIP عادي".into());}
    if total>MAX_ZIP_ENTRIES{return Err(format!("ZIP يعلن أكثر من {MAX_ZIP_ENTRIES} entry وهو فوق الحد الآمن"));}Ok(())
}

fn canonical_zip_name(raw: &[u8], fallback: &str) -> (String, &'static str) {
    if raw.iter().all(|b| *b < 0x80) { return (fallback.replace('\\', "/"), "ascii"); }
    if let Ok(value) = std::str::from_utf8(raw) { return (value.replace('\\', "/"), "utf8"); }
    (fallback.replace('\\', "/"), "native")
}

fn mime_for(name: &str) -> &'static str {
    match Path::new(name).extension().and_then(|v| v.to_str()).unwrap_or("").to_ascii_lowercase().as_str() {
        "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "webp" => "image/webp", "gif" => "image/gif", "svg" => "image/svg+xml",
        "mp4" => "video/mp4", "webm" => "video/webm", "mov" => "video/quicktime", "m4v" => "video/x-m4v",
        "mp3" => "audio/mpeg", "m4a" => "audio/mp4", "wav" => "audio/wav", "ogg" => "audio/ogg", "aac" => "audio/aac",
        "woff" => "font/woff", "woff2" => "font/woff2", "ttf" => "font/ttf", "otf" => "font/otf",
        "html" | "htm" => "text/html", "css" => "text/css", "js" => "text/javascript", "json" => "application/json",
        _ => "application/octet-stream",
    }
}

fn native_import_cache_root(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(err)?.join("native-import-cache"))
}

fn cleanup_native_import_cache_internal(app: &AppHandle) -> Result<(), String> {
    let root = native_import_cache_root(app)?;
    if root.exists() { fs::remove_dir_all(&root).map_err(err)?; }
    Ok(())
}

fn cache_size_bounded(root: &Path, stop_after: u64) -> Result<u64, String> {
    if !root.exists() { return Ok(0); }
    let mut total = 0u64;
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for entry in fs::read_dir(&dir).map_err(err)? {
            let path = entry.map_err(err)?.path();
            let meta = fs::symlink_metadata(&path).map_err(err)?;
            if meta.file_type().is_symlink() { continue; }
            if meta.is_dir() { stack.push(path); continue; }
            if meta.is_file() {
                total = total.saturating_add(meta.len());
                if total > stop_after { return Ok(total); }
            }
        }
    }
    Ok(total)
}

fn ensure_native_cache_budget(app: &AppHandle, incoming_bytes: u64) -> Result<(), String> {
    if incoming_bytes > MAX_NATIVE_CACHE_BYTES { return Err("الملف أكبر من سقف cache الجلسة".into()); }
    let root = native_import_cache_root(app)?;
    let current = cache_size_bounded(&root, MAX_NATIVE_CACHE_BYTES)?;
    if current.saturating_add(incoming_bytes) > MAX_NATIVE_CACHE_BYTES {
        return Err("مساحة cache الجلسة تجاوزت الحد الآمن 12GB. احفظ المشروع وأعد فتحه أو أزل وسائط غير لازمة.".into());
    }
    Ok(())
}

fn package_path(state: &NativeIoState, package_id: &str) -> Result<PathBuf, String> {
    state.packages.lock().map_err(err)?.get(package_id).cloned().ok_or_else(|| "Native package handle غير صالح أو انتهى".to_string())
}

fn grant_path(state: &NativeIoState, grant_id: &str) -> Result<PathBuf, String> {
    state.grants.lock().map_err(err)?.get(grant_id).cloned().ok_or_else(|| "File grant غير صالح أو انتهى".to_string())
}

fn find_zip_index(archive: &mut ZipArchive<File>, requested: &str) -> Result<usize, String> {
    let requested = requested.replace('\\', "/");
    for i in 0..archive.len() {
        let file = archive.by_index(i).map_err(err)?;
        let (name, _) = canonical_zip_name(file.name_raw(), file.name());
        if name == requested { return Ok(i); }
    }
    Err(format!("ملف غير موجود داخل ZIP: {requested}"))
}

#[tauri::command]
fn desktop_runtime_info() -> DesktopRuntimeInfo {
    DesktopRuntimeInfo {
        runtime: "tauri", native_core_version: env!("CARGO_PKG_VERSION"), os: std::env::consts::OS,
        arch: std::env::consts::ARCH, bridge_protocol: DESKTOP_BRIDGE_PROTOCOL, project_schema: PROJECT_SCHEMA_VERSION,
        security_mode: "secured",
    }
}

#[tauri::command]
fn desktop_capabilities() -> DesktopCapabilities {
    DesktopCapabilities {
        native_file_system: true,
        native_zip_import: true,
        encrypted_project_containers: true,
        licensing: true,
        session_entitlements: true,
        teacher_runtime: true,
        licensing_configured: security::configured(),
    }
}

#[tauri::command]
fn native_pick_import_file(kind: String, state: State<'_, NativeIoState>, security_state: State<'_, security::SecurityState>) -> Result<Option<NativeFileSelection>, String> {
    security::require(&security_state, security::Capability::Import)?;
    let mut dialog = rfd::FileDialog::new();
    dialog = match kind.as_str() {
        "zip" => dialog.add_filter("حزمة ZIP", &["zip"]),
        "html" => dialog.add_filter("ملف HTML", &["html", "htm"]),
        _ => return Err("نوع ملف غير مسموح به".into()),
    };
    let Some(path) = dialog.pick_file() else { return Ok(None); };
    let metadata = fs::metadata(&path).map_err(err)?;
    if !metadata.is_file() { return Err("المسار المحدد ليس ملفًا".into()); }
    let grant_id = state.token("grant");
    state.grants.lock().map_err(err)?.insert(grant_id.clone(), path.clone());
    Ok(Some(NativeFileSelection {
        grant_id,
        file_name: path.file_name().and_then(|v| v.to_str()).unwrap_or("import").to_string(),
        extension: path.extension().and_then(|v| v.to_str()).unwrap_or("").to_ascii_lowercase(),
        size_bytes: metadata.len(),
    }))
}

#[tauri::command]
fn native_read_granted_text(grant_id: String, state: State<'_, NativeIoState>, security_state: State<'_, security::SecurityState>) -> Result<String, String> {
    security::require(&security_state, security::Capability::Import)?;
    let path = grant_path(&state, &grant_id)?;
    let metadata = fs::metadata(&path).map_err(err)?;
    if metadata.len() > MAX_TEXT_BYTES { return Err(format!("الملف النصي أكبر من الحد الآمن الحالي: {} MB", metadata.len() / 1024 / 1024)); }
    fs::read_to_string(path).map_err(err)
}

#[tauri::command]
fn native_open_zip(grant_id: String, state: State<'_, NativeIoState>, security_state: State<'_, security::SecurityState>) -> Result<NativeZipOpenResult, String> {
    security::require(&security_state, security::Capability::Import)?;
    let path = grant_path(&state, &grant_id)?;
    if path.extension().and_then(|v| v.to_str()).unwrap_or("").to_ascii_lowercase() != "zip" { return Err("الملف المحدد ليس ZIP".into()); }
    let size_bytes = fs::metadata(&path).map_err(err)?.len();
    preflight_zip_entry_count(&path)?;
    let file = File::open(&path).map_err(err)?;
    let mut archive = ZipArchive::new(file).map_err(err)?;
    if archive.len() > MAX_ZIP_ENTRIES { return Err(format!("ZIP يحتوي عدد ملفات أكبر من الحد الآمن: {}", MAX_ZIP_ENTRIES)); }
    let mut entries = Vec::with_capacity(archive.len());
    let mut total_uncompressed: u64 = 0;
    for i in 0..archive.len() {
        let entry = archive.by_index(i).map_err(err)?;
        let (name, name_encoding) = canonical_zip_name(entry.name_raw(), entry.name());
        // Reject unsafe names and decompression bombs before extraction.
        if !entry.is_dir() {
            safe_relative(&name)?;
            if entry.size() > MAX_ENTRY_BYTES { return Err(format!("Asset داخل ZIP أكبر من الحد الآمن: {name}")); }
            total_uncompressed = total_uncompressed.saturating_add(entry.size());
            if total_uncompressed > MAX_ZIP_UNCOMPRESSED_BYTES { return Err("إجمالي الحجم بعد فك ZIP يتجاوز الحد الآمن الحالي".into()); }
            let compressed = entry.compressed_size().max(1);
            if entry.size() / compressed > MAX_ZIP_COMPRESSION_RATIO && entry.size() > 8 * 1024 * 1024 { return Err(format!("تم رفض ZIP بسبب نسبة ضغط غير طبيعية: {name}")); }
        }
        entries.push(NativeZipEntry {
            name,
            compressed_size: entry.compressed_size(),
            uncompressed_size: entry.size(),
            compression_method: entry.compression().to_u16(),
            flags: 0,
            local_header_offset: 0,
            is_directory: entry.is_dir(),
            name_encoding,
        });
    }
    let package_id = state.token("package");
    state.packages.lock().map_err(err)?.insert(package_id.clone(), path.clone());
    Ok(NativeZipOpenResult {
        package_id,
        file_name: path.file_name().and_then(|v| v.to_str()).unwrap_or("package.zip").to_string(),
        size_bytes,
        entries,
    })
}

#[tauri::command]
fn native_zip_read_text(package_id: String, entry_name: String, state: State<'_, NativeIoState>, security_state: State<'_, security::SecurityState>) -> Result<String, String> {
    security::require(&security_state, security::Capability::Import)?;
    let package = package_path(&state, &package_id)?;
    safe_relative(&entry_name)?;
    let file = File::open(package).map_err(err)?;
    let mut archive = ZipArchive::new(file).map_err(err)?;
    let index = find_zip_index(&mut archive, &entry_name)?;
    let mut entry = archive.by_index(index).map_err(err)?;
    if entry.size() > MAX_TEXT_BYTES { return Err(format!("HTML/CSS كبير جدًا للقراءة كنص: {} MB", entry.size() / 1024 / 1024)); }
    let mut text = String::with_capacity(entry.size().min(MAX_TEXT_BYTES) as usize);
    entry.read_to_string(&mut text).map_err(err)?;
    Ok(text)
}

#[tauri::command]
fn native_zip_materialize_entry(app: AppHandle, package_id: String, entry_name: String, state: State<'_, NativeIoState>, security_state: State<'_, security::SecurityState>) -> Result<NativeMaterializedEntry, String> {
    security::require(&security_state, security::Capability::Import)?;
    let package = package_path(&state, &package_id)?;
    let relative = safe_relative(&entry_name)?;
    let file = File::open(package).map_err(err)?;
    let mut archive = ZipArchive::new(file).map_err(err)?;
    let index = find_zip_index(&mut archive, &entry_name)?;
    let mut entry = archive.by_index(index).map_err(err)?;
    if entry.is_dir() { return Err("لا يمكن Materialize لمجلد".into()); }
    if entry.size() > MAX_ENTRY_BYTES { return Err("Asset أكبر من الحد الآمن الحالي 1GB".into()); }

    let root = app.path().app_local_data_dir().map_err(err)?.join("native-import-cache").join(&package_id);
    let output = root.join(relative);
    let needs_copy = !output.exists() || fs::metadata(&output).map(|m| m.len()).unwrap_or(u64::MAX) != entry.size();
    if needs_copy { ensure_native_cache_budget(&app, entry.size())?; }
    if let Some(parent) = output.parent() { fs::create_dir_all(parent).map_err(err)?; }
    if needs_copy {
        let temp = output.with_extension(format!("{}.ecs-part", output.extension().and_then(|v| v.to_str()).unwrap_or("tmp")));
        let mut out = File::create(&temp).map_err(err)?;
        std::io::copy(&mut entry, &mut out).map_err(err)?;
        out.flush().map_err(err)?;
        if output.exists() { fs::remove_file(&output).map_err(err)?; }
        fs::rename(&temp, &output).map_err(err)?;
    }
    Ok(NativeMaterializedEntry {
        native_path: output.to_string_lossy().to_string(),
        size_bytes: fs::metadata(&output).map_err(err)?.len(),
        mime_type: mime_for(&entry_name).to_string(),
    })
}

#[tauri::command]
fn native_release_zip(app: AppHandle, package_id: String, state: State<'_, NativeIoState>) -> Result<(), String> {
    state.packages.lock().map_err(err)?.remove(&package_id);
    let root = native_import_cache_root(&app)?.join(&package_id);
    if root.exists() { fs::remove_dir_all(&root).map_err(err)?; }
    Ok(())
}


#[tauri::command]
fn native_pick_media_asset(app: AppHandle, kind: String, state: State<'_, NativeIoState>, security_state: State<'_, security::SecurityState>) -> Result<Option<NativePickedMedia>, String> {
    security::require(&security_state, security::Capability::Authoring)?;
    let mut dialog = rfd::FileDialog::new();
    dialog = match kind.as_str() {
        "image" => dialog.add_filter("صور", &["png","jpg","jpeg","webp","gif","svg"]),
        "video" => dialog.add_filter("فيديو", &["mp4","webm","mov","m4v"]),
        "audio" => dialog.add_filter("صوت", &["mp3","m4a","wav","ogg","aac"]),
        _ => return Err("نوع Media غير مسموح به".into()),
    };
    let Some(path)=dialog.pick_file() else { return Ok(None); };
    let meta=fs::metadata(&path).map_err(err)?;
    if !meta.is_file() { return Err("المسار المحدد ليس ملفًا".into()); }
    if meta.len()>MAX_NATIVE_MEDIA_BYTES { return Err("ملف الميديا أكبر من الحد الحالي 2GB".into()); }
    ensure_native_cache_budget(&app, meta.len())?;
    let token=state.token("media");
    let file_name=path.file_name().and_then(|v|v.to_str()).unwrap_or("media.bin").to_string();
    let safe_name=Path::new(&file_name).file_name().and_then(|v|v.to_str()).unwrap_or("media.bin");
    let root=app.path().app_local_data_dir().map_err(err)?.join("native-import-cache").join("user-media").join(&token);
    fs::create_dir_all(&root).map_err(err)?;
    let output=root.join(safe_name);
    let temp=output.with_extension(format!("{}.ecs-part",output.extension().and_then(|v|v.to_str()).unwrap_or("tmp")));
    if let Err(error)=fs::copy(&path,&temp){let _=fs::remove_file(&temp);return Err(err(error));}
    if let Err(error)=fs::rename(&temp,&output){let _=fs::remove_file(&temp);return Err(err(error));}
    Ok(Some(NativePickedMedia{native_path:output.to_string_lossy().to_string(),size_bytes:meta.len(),mime_type:mime_for(&file_name).to_string(),file_name,kind}))
}

#[tauri::command]
fn native_clear_import_cache(app: AppHandle, security_state: State<'_, security::SecurityState>) -> Result<(), String> {
    security::require(&security_state, security::Capability::Authoring)?;
    cleanup_native_import_cache_internal(&app)
}

#[tauri::command]
fn native_open_ecs_project(app: AppHandle, state: State<'_, NativeIoState>, security_state: State<'_, security::SecurityState>) -> Result<Option<NativeEcsOpenResult>, String> {
    security::require(&security_state, security::Capability::OpenProject)?;
    let Some(path) = rfd::FileDialog::new().add_filter("مشروع استوديو الدرس", &["ecsproj"]).pick_file() else { return Ok(None); };
    let project_json = if container_v2::is_v2_file(&path) {
        let file_epoch=container_v2::header_key_epoch(&path)?;
        let content_key=security::session_content_key_for_epoch(&security_state,file_epoch)?;
        container_v2::open_bundle(&app,&path,content_key.as_slice(),file_epoch,container::KIND_PROJECT)?
    } else {
        let data=container::read_file(&path)?;
        let epoch=container::header_key_epoch(&data)?;
        if epoch==0 { return Err("ملف ECS قديم من مرحلة التطوير يستخدم Content Root legacy. افتحه بالنسخة القديمة ثم أعد حفظه في v1.15.5 قبل الإصدار التجاري.".into()); }
        let content_key=security::session_content_key_for_epoch(&security_state,epoch)?;
        let (_,plain)=container::decode_for_epoch(&data,content_key.as_slice(),Some(container::KIND_PROJECT),Some(epoch))?;
        String::from_utf8(plain).map_err(|_|"محتوى المشروع بعد فك التشفير ليس UTF-8 صالحًا".to_string())?
    };
    let grant_id = state.token("ecs-project");
    state.grants.lock().map_err(err)?.insert(grant_id.clone(), path.clone());
    Ok(Some(NativeEcsOpenResult {
        grant_id,
        file_name: path.file_name().and_then(|v| v.to_str()).unwrap_or("project.ecsproj").to_string(),
        kind: "project".into(),
        project_json,
    }))
}

#[tauri::command]
fn native_save_ecs_project(
    app: AppHandle,
    grant_id: Option<String>,
    suggested_name: String,
    project_json: String,
    state: State<'_, NativeIoState>,
    security_state: State<'_, security::SecurityState>,
) -> Result<Option<NativeEcsSaveResult>, String> {
    security::require(&security_state, security::Capability::SaveProject)?;
    if project_json.len() > 256 * 1024 * 1024 { return Err("JSON المشروع أكبر من الحد الآمن؛ الميديا يجب أن تحفظ كـchunks في ECS v2".into()); }
    let existing = match grant_id.as_deref() { Some(id) => Some(grant_path(&state, id)?), None => None };
    let path = if let Some(path) = existing { path } else {
        let file_name = container::suggested_file_name(&suggested_name, "ecsproj");
        let Some(path) = rfd::FileDialog::new().add_filter("مشروع استوديو الدرس", &["ecsproj"]).set_file_name(&file_name).save_file() else { return Ok(None); };
        path
    };
    let content_key = security::session_content_key(&security_state)?;
    let key_epoch = security::session_content_key_epoch(&security_state)?;
    // Bundle v2 verifies every encrypted chunk on the temporary file before atomic replacement.
    container_v2::save_bundle(&app,&path,&project_json,content_key.as_slice(),key_epoch,container::KIND_PROJECT)?;
    let final_grant = grant_id.unwrap_or_else(|| state.token("ecs-project"));
    state.grants.lock().map_err(err)?.insert(final_grant.clone(), path.clone());
    Ok(Some(NativeEcsSaveResult {
        grant_id: final_grant,
        file_name: path.file_name().and_then(|v| v.to_str()).unwrap_or("project.ecsproj").to_string(),
        native_path: path.to_string_lossy().to_string(),
        size_bytes: fs::metadata(&path).map_err(err)?.len(),
    }))
}

#[tauri::command]
fn native_publish_ecs_show(
    app: AppHandle,
    suggested_name: String,
    show_json: String,
    state: State<'_, NativeIoState>,
    security_state: State<'_, security::SecurityState>,
) -> Result<Option<NativeEcsSaveResult>, String> {
    security::require(&security_state, security::Capability::SaveProject)?;
    security::require(&security_state, security::Capability::Present)?;
    if show_json.len() > 256 * 1024 * 1024 { return Err("JSON العرض أكبر من الحد الآمن؛ الميديا تحفظ كـchunks في ECS v2".into()); }
    let value: serde_json::Value = serde_json::from_str(&show_json).map_err(|_| "بيانات العرض JSON غير صالحة".to_string())?;
    if value.get("format").and_then(|v|v.as_str()) != Some("ecs-show") { return Err("البيانات ليست ECS Show Runtime".into()); }
    let file_name = container::suggested_file_name(&suggested_name, "ecsshow");
    let Some(path) = rfd::FileDialog::new().add_filter("عرض استوديو الدرس", &["ecsshow"]).set_file_name(&file_name).save_file() else { return Ok(None); };
    let content_key = security::session_content_key(&security_state)?;
    let key_epoch = security::session_content_key_epoch(&security_state)?;
    container_v2::save_bundle(&app,&path,&show_json,content_key.as_slice(),key_epoch,container::KIND_SHOW)?;
    let grant_id = state.token("ecs-show");
    state.grants.lock().map_err(err)?.insert(grant_id.clone(), path.clone());
    Ok(Some(NativeEcsSaveResult { grant_id, file_name: path.file_name().and_then(|v|v.to_str()).unwrap_or("lesson.ecsshow").to_string(), native_path: path.to_string_lossy().to_string(), size_bytes: fs::metadata(&path).map_err(err)?.len() }))
}

#[tauri::command]
fn native_open_ecs_show(app: AppHandle, state: State<'_, NativeIoState>, security_state: State<'_, security::SecurityState>) -> Result<Option<NativeEcsShowOpenResult>, String> {
    security::require(&security_state, security::Capability::Present)?;
    let Some(path) = rfd::FileDialog::new().add_filter("عرض استوديو الدرس", &["ecsshow"]).pick_file() else { return Ok(None); };
    let show_json=if container_v2::is_v2_file(&path){
        let epoch=container_v2::header_key_epoch(&path)?;let content_key=security::session_content_key_for_epoch(&security_state,epoch)?;container_v2::open_bundle(&app,&path,content_key.as_slice(),epoch,container::KIND_SHOW)?
    }else{
        let data=container::read_file(&path)?;let epoch=container::header_key_epoch(&data)?;if epoch==0{return Err("عرض ECS legacy يحتاج ترقية قبل الإصدار التجاري".into());}
        let content_key=security::session_content_key_for_epoch(&security_state,epoch)?;let (_,plain)=container::decode_for_epoch(&data,content_key.as_slice(),Some(container::KIND_SHOW),Some(epoch))?;String::from_utf8(plain).map_err(|_|"محتوى العرض بعد فك التشفير ليس UTF-8 صالحًا".to_string())?};
    let value:serde_json::Value=serde_json::from_str(&show_json).map_err(|_|"بيانات العرض غير صالحة".to_string())?;
    if value.get("format").and_then(|v|v.as_str())!=Some("ecs-show") { return Err("ملف العرض لا يحتوي ECS Show Runtime".into()); }
    let grant_id=state.token("ecs-show");
    state.grants.lock().map_err(err)?.insert(grant_id.clone(),path.clone());
    Ok(Some(NativeEcsShowOpenResult{grant_id,file_name:path.file_name().and_then(|v|v.to_str()).unwrap_or("lesson.ecsshow").to_string(),kind:"show".into(),show_json}))
}

#[tauri::command]
fn native_recovery_reset_baseline(app: AppHandle, project_json: String, security_state: State<'_, security::SecurityState>) -> Result<(), String> {
    security::require(&security_state, security::Capability::Authoring)?;
    let key=recovery::session_key(&security_state)?;
    recovery::reset_baseline(&app,&project_json,&key)
}

#[tauri::command]
fn native_recovery_append_batches(app: AppHandle, command_batches_json: Vec<String>, security_state: State<'_, security::SecurityState>) -> Result<(), String> {
    security::require(&security_state, security::Capability::Authoring)?;
    let key=recovery::session_key(&security_state)?;
    recovery::append_batches(&app,&command_batches_json,&key)
}

#[tauri::command]
fn native_recovery_load(app: AppHandle, security_state: State<'_, security::SecurityState>) -> Result<Option<recovery::RecoveryLoadResult>, String> {
    security::require(&security_state, security::Capability::Authoring)?;
    let key=recovery::session_key(&security_state)?;
    recovery::load(&app,&key)
}

#[tauri::command]
fn native_recovery_clear(app: AppHandle, security_state: State<'_, security::SecurityState>) -> Result<(), String> {
    security::require(&security_state, security::Capability::Authoring)?;
    recovery::clear(&app)
}

#[tauri::command]
fn native_inspect_ecs_file(grant_id: String, state: State<'_, NativeIoState>, security_state: State<'_, security::SecurityState>) -> Result<String, String> {
    security::require(&security_state, security::Capability::OpenProject)?;
    let path = grant_path(&state, &grant_id)?;
    let mut file=File::open(&path).map_err(err)?;let mut header=[0u8;12];file.read_exact(&mut header).map_err(err)?;
    if header[0..8]==container_v2::MAGIC_V2 { return Ok(format!("{} · ECS Bundle v2 · key epoch {}",container::kind_label(header[10]),header[11])); }
    if header[0..8]!=container::MAGIC{return Err("الملف ليس حاوية ECS".into());}
    let version=u16::from_le_bytes([header[8],header[9]]);Ok(format!("{} · format v{} · key epoch {}",container::kind_label(header[10]),version,header[11]))
}


#[tauri::command]
fn security_status(app: AppHandle, state: State<'_, security::SecurityState>) -> Result<security::SecurityStatus, String> {
    let status = security::status(&state)?;
    if !status.session_valid {
        let _ = cleanup_native_import_cache_internal(&app);
    }
    Ok(status)
}

#[tauri::command]
fn security_device_info(app: AppHandle) -> Result<security::SecurityDeviceInfo, String> {
    security::device_info(&app)
}

#[tauri::command]
async fn security_activate(app: AppHandle, license_code: String, state: State<'_, security::SecurityState>) -> Result<security::SecurityActivationResult, String> {
    security::activate(&app, &state, license_code, env!("CARGO_PKG_VERSION"), DESKTOP_BRIDGE_PROTOCOL).await
}

#[tauri::command]
async fn security_start_session(app: AppHandle, state: State<'_, security::SecurityState>) -> Result<security::SecurityStatus, String> {
    security::start_session(&app, &state, env!("CARGO_PKG_VERSION"), DESKTOP_BRIDGE_PROTOCOL).await
}

#[tauri::command]
fn security_end_session(app: AppHandle, state: State<'_, security::SecurityState>) -> Result<(), String> {
    security::end_session(&state)?;
    cleanup_native_import_cache_internal(&app)
}

#[tauri::command]
fn security_forget_activation(app: AppHandle, state: State<'_, security::SecurityState>) -> Result<(), String> {
    security::forget_activation(&state)?;
    cleanup_native_import_cache_internal(&app)
}

#[tauri::command]
fn security_require_capability(capability: String, state: State<'_, security::SecurityState>) -> Result<bool, String> {
    let cap = match capability.as_str() {
        "open" => security::Capability::OpenProject,
        "save" => security::Capability::SaveProject,
        "import" => security::Capability::Import,
        "present" => security::Capability::Present,
        "decrypt_asset" => security::Capability::DecryptAsset,
        "authoring" => security::Capability::Authoring,
        "content_builder" => security::Capability::ContentBuilder,
        "ai" => security::Capability::Ai,
        _ => return Err("Capability غير معروفة".into()),
    };
    security::require(&state, cap)?;
    Ok(true)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            if let Err(error) = cleanup_native_import_cache_internal(app.handle()) {
                eprintln!("Failed to clear stale ECS native cache at startup: {error}");
            }
            Ok(())
        })
        .manage(NativeIoState::default())
        .manage(security::SecurityState::default())
        .invoke_handler(tauri::generate_handler![
            desktop_runtime_info,
            desktop_capabilities,
            security_status,
            security_device_info,
            security_activate,
            security_start_session,
            security_end_session,
            security_forget_activation,
            security_require_capability,
            native_pick_import_file,
            native_read_granted_text,
            native_open_zip,
            native_zip_read_text,
            native_zip_materialize_entry,
            native_release_zip,
            native_pick_media_asset,
            native_clear_import_cache,
            native_open_ecs_project,
            native_save_ecs_project,
            native_publish_ecs_show,
            native_open_ecs_show,
            native_recovery_reset_baseline,
            native_recovery_append_batches,
            native_recovery_load,
            native_recovery_clear,
            native_inspect_ecs_file,
        ])
        .run(tauri::generate_context!())
        .expect("failed to start ECS desktop runtime");
}
