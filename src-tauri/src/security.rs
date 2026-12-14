use aes_gcm::{aead::{Aead, Payload}, Aes256Gcm, KeyInit, Nonce};
use base64::{engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD}, Engine as _};
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use hkdf::Hkdf;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs, path::PathBuf, sync::Mutex, time::{SystemTime, UNIX_EPOCH}};
use tauri::{AppHandle, Manager};
use uuid::Uuid;
use zeroize::Zeroizing;

pub const SECURITY_PROTOCOL_VERSION: u32 = 2;
pub const MAX_SESSION_SECONDS: i64 = 12 * 60 * 60;
const CLOCK_SKEW_SECONDS: i64 = 300;
const SERVICE_NAME: &str = "com.ecs.lessonstudio";
const DEVICE_TOKEN_ACCOUNT: &str = "ecs-device-token-v1";
const INSTALL_ID_FILE: &str = "install-id-v1";
const ENVELOPE_INFO: &[u8] = b"ecs-session-content-key-envelope-v1";

const LICENSE_SERVER_URL: Option<&str> = option_env!("ECS_LICENSE_SERVER_URL");
const LICENSE_PUBLIC_KEY_B64: Option<&str> = option_env!("ECS_LICENSE_PUBLIC_KEY_B64");

#[derive(Default)]
pub struct SecurityState {
    session: Mutex<Option<VerifiedSession>>,
}

#[derive(Clone)]
struct ContentCapability {
    epoch: u8,
    key: Zeroizing<Vec<u8>>,
}

#[derive(Clone)]
struct VerifiedSession {
    license_id: String,
    session_id: String,
    device_fingerprint: String,
    generation: u64,
    issued_at: i64,
    expires_at: i64,
    license_expires_at: i64,
    features: Vec<String>,
    content_capabilities: Vec<ContentCapability>,
    current_content_key_epoch: u8,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LeaseClaims {
    protocol_version: u32,
    issuer: String,
    license_id: String,
    session_id: String,
    device_fingerprint: String,
    generation: u64,
    issued_at: i64,
    expires_at: i64,
    license_expires_at: i64,
    features: Vec<String>,
    nonce: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ActivateRequest<'a> {
    protocol_version: u32,
    app_version: &'a str,
    bridge_protocol: u32,
    license_code: &'a str,
    install_id: &'a str,
    device_fingerprint: &'a str,
    client_nonce: &'a str,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SessionStartRequest<'a> {
    protocol_version: u32,
    app_version: &'a str,
    bridge_protocol: u32,
    device_token: &'a str,
    install_id: &'a str,
    device_fingerprint: &'a str,
    client_nonce: &'a str,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ContentKeyEnvelope {
    protocol_version: u32,
    algorithm: String,
    key_epoch: u8,
    nonce: String,
    ciphertext: String,
    tag: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LeaseResponse {
    lease: String,
    device_token: Option<String>,
    content_key_envelope: ContentKeyEnvelope,
    #[serde(default)]
    content_key_envelopes: Vec<ContentKeyEnvelope>,
    #[serde(default)]
    replaced_previous_device: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityDeviceInfo {
    pub install_id: String,
    pub device_fingerprint: String,
    pub fingerprint_short: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityStatus {
    pub configured: bool,
    pub session_valid: bool,
    pub debug_bypass: bool,
    pub online_verification_required: bool,
    pub license_id: Option<String>,
    pub session_id: Option<String>,
    pub generation: Option<u64>,
    pub issued_at: Option<i64>,
    pub expires_at: Option<i64>,
    pub license_expires_at: Option<i64>,
    pub seconds_remaining: i64,
    pub features: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityActivationResult {
    pub status: SecurityStatus,
    pub replaced_previous_device: bool,
}

#[derive(Clone, Copy)]
pub enum Capability {
    OpenProject,
    SaveProject,
    Import,
    Present,
    DecryptAsset,
    Authoring,
    ContentBuilder,
    Ai,
}

impl Capability {
    fn feature(self) -> &'static str {
        match self {
            Self::OpenProject => "open",
            Self::SaveProject => "save",
            Self::Import => "import",
            Self::Present => "present",
            Self::DecryptAsset => "decrypt_asset",
            Self::Authoring => "authoring",
            Self::ContentBuilder => "content_builder",
            Self::Ai => "ai",
        }
    }
}

fn err<E: std::fmt::Display>(value: E) -> String { value.to_string() }

fn now_unix() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|v| v.as_secs() as i64).unwrap_or(0)
}

#[cfg(debug_assertions)]
fn debug_bypass_enabled() -> bool {
    std::env::var("ECS_DEBUG_SECURITY_BYPASS").ok().as_deref() == Some("1")
}
#[cfg(not(debug_assertions))]
fn debug_bypass_enabled() -> bool { false }

#[cfg(debug_assertions)]
fn allow_http_localhost() -> bool {
    std::env::var("ECS_LICENSE_ALLOW_HTTP_LOCALHOST").ok().as_deref() == Some("1")
}
#[cfg(not(debug_assertions))]
fn allow_http_localhost() -> bool { false }

#[cfg(debug_assertions)]
fn debug_content_key() -> Option<Zeroizing<Vec<u8>>> {
    let encoded = std::env::var("ECS_DEBUG_CONTENT_KEY_B64").ok()?;
    let decoded = STANDARD.decode(encoded.trim()).ok()?;
    if decoded.len() == 32 { Some(Zeroizing::new(decoded)) } else { None }
}
#[cfg(not(debug_assertions))]
fn debug_content_key() -> Option<Zeroizing<Vec<u8>>> { None }

pub fn configured() -> bool {
    LICENSE_SERVER_URL.map(str::trim).filter(|v| !v.is_empty()).is_some()
        && LICENSE_PUBLIC_KEY_B64.map(str::trim).filter(|v| !v.is_empty()).is_some()
}

fn server_url(path: &str) -> Result<String, String> {
    let base = LICENSE_SERVER_URL.map(str::trim).filter(|v| !v.is_empty())
        .ok_or_else(|| "خدمة الترخيص غير مهيأة في نسخة البرنامج".to_string())?;
    if !base.starts_with("https://") {
        let local_debug = allow_http_localhost() && (base.starts_with("http://127.0.0.1") || base.starts_with("http://localhost"));
        if !local_debug { return Err("خدمة الترخيص الإنتاجية يجب أن تستخدم HTTPS".into()); }
    }
    Ok(format!("{}/{}", base.trim_end_matches('/'), path.trim_start_matches('/')))
}

fn verifying_key() -> Result<VerifyingKey, String> {
    let encoded = LICENSE_PUBLIC_KEY_B64.map(str::trim).filter(|v| !v.is_empty())
        .ok_or_else(|| "Public key الخاص بخدمة الترخيص غير مهيأ".to_string())?;
    let raw = STANDARD.decode(encoded).map_err(|_| "Public key غير صالح".to_string())?;
    let bytes: [u8; 32] = raw.as_slice().try_into().map_err(|_| "Public key يجب أن يكون Ed25519 بطول 32 bytes".to_string())?;
    VerifyingKey::from_bytes(&bytes).map_err(|_| "Public key Ed25519 غير صالح".to_string())
}

fn install_id_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_config_dir().map_err(err)?.join(INSTALL_ID_FILE))
}

fn get_or_create_install_id(app: &AppHandle) -> Result<String, String> {
    let path = install_id_path(app)?;
    if let Ok(value) = fs::read_to_string(&path) {
        let trimmed = value.trim();
        if trimmed.len() >= 16 && trimmed.len() <= 128 { return Ok(trimmed.to_string()); }
    }
    if let Some(parent) = path.parent() { fs::create_dir_all(parent).map_err(err)?; }
    let id = Uuid::new_v4().to_string();
    let temp = path.with_extension("ecs-new");
    fs::write(&temp, id.as_bytes()).map_err(err)?;
    if path.exists() { let _ = fs::remove_file(&path); }
    fs::rename(&temp, &path).map_err(err)?;
    Ok(id)
}

fn machine_identity() -> Result<String, String> {
    machine_uid::get().map_err(|_| "تعذر قراءة هوية الجهاز من نظام التشغيل".to_string())
}

pub fn device_info(app: &AppHandle) -> Result<SecurityDeviceInfo, String> {
    let install_id = get_or_create_install_id(app)?;
    let machine = machine_identity()?;
    let mut hasher = Sha256::new();
    hasher.update(b"ecs-device-binding-v1\0");
    hasher.update(machine.as_bytes());
    hasher.update(b"\0");
    hasher.update(install_id.as_bytes());
    hasher.update(b"\0com.ecs.lessonstudio");
    let fingerprint = format!("{:x}", hasher.finalize());
    let short = fingerprint.chars().take(16).collect::<String>();
    Ok(SecurityDeviceInfo { install_id, device_fingerprint: fingerprint, fingerprint_short: short })
}

fn credential_entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE_NAME, DEVICE_TOKEN_ACCOUNT).map_err(err)
}
fn load_device_token() -> Result<Zeroizing<String>, String> {
    let value = credential_entry()?.get_password().map_err(|_| "لا توجد عملية تفعيل محفوظة لهذا التثبيت".to_string())?;
    Ok(Zeroizing::new(value))
}
fn store_device_token(token: &str) -> Result<(), String> {
    if token.len() < 16 || token.len() > 8192 { return Err("Device token غير صالح".into()); }
    credential_entry()?.set_password(token).map_err(err)
}
fn clear_device_token() -> Result<(), String> {
    match credential_entry()?.delete_credential() { Ok(()) => Ok(()), Err(_) => Ok(()) }
}

fn verify_lease(token: &str, expected_device: &str, expected_nonce: &str) -> Result<VerifiedSession, String> {
    let mut parts = token.split('.');
    let prefix = parts.next().unwrap_or_default();
    let payload_b64 = parts.next().ok_or_else(|| "Lease ناقصة".to_string())?;
    let signature_b64 = parts.next().ok_or_else(|| "Lease signature ناقصة".to_string())?;
    if parts.next().is_some() || prefix != "ECSL2" { return Err("Lease protocol غير مدعوم".into()); }
    let payload = URL_SAFE_NO_PAD.decode(payload_b64).map_err(|_| "Lease payload غير صالح".to_string())?;
    let sig_bytes = URL_SAFE_NO_PAD.decode(signature_b64).map_err(|_| "Lease signature encoding غير صالح".to_string())?;
    let signature = Signature::from_slice(&sig_bytes).map_err(|_| "Lease signature غير صالحة".to_string())?;
    let key = verifying_key()?;
    let signed = format!("ECSL2.{payload_b64}");
    key.verify(signed.as_bytes(), &signature).map_err(|_| "تعذر التحقق من توقيع الترخيص".to_string())?;
    let claims: LeaseClaims = serde_json::from_slice(&payload).map_err(|_| "Lease claims غير صالحة".to_string())?;
    if claims.protocol_version != SECURITY_PROTOCOL_VERSION { return Err("Security protocol غير متوافق".into()); }
    if claims.issuer != "ecs-license-service" { return Err("Lease issuer غير موثوق".into()); }
    if claims.device_fingerprint != expected_device { return Err("الترخيص غير صادر لهذا الجهاز".into()); }
    if claims.nonce != expected_nonce { return Err("Lease replay protection failed".into()); }
    if claims.license_id.trim().is_empty() || claims.session_id.trim().is_empty() { return Err("Lease identity ناقصة".into()); }
    if claims.features.is_empty() { return Err("Lease لا تحتوي أي صلاحيات".into()); }
    let now = now_unix();
    if claims.issued_at > now + CLOCK_SKEW_SECONDS { return Err("وقت إصدار الجلسة غير صالح".into()); }
    if claims.expires_at <= now { return Err("جلسة الترخيص منتهية".into()); }
    if claims.license_expires_at <= now { return Err("الترخيص منتهي".into()); }
    if claims.expires_at > claims.license_expires_at { return Err("جلسة الترخيص تتجاوز تاريخ انتهاء الترخيص".into()); }
    if claims.expires_at - claims.issued_at > MAX_SESSION_SECONDS + CLOCK_SKEW_SECONDS { return Err("مدة Session Lease تتجاوز الحد المسموح".into()); }
    Ok(VerifiedSession {
        license_id: claims.license_id,
        session_id: claims.session_id,
        device_fingerprint: claims.device_fingerprint,
        generation: claims.generation,
        issued_at: claims.issued_at,
        expires_at: claims.expires_at,
        license_expires_at: claims.license_expires_at,
        features: claims.features,
        content_capabilities: Vec::new(),
        current_content_key_epoch: 0,
    })
}

fn decrypt_content_key_envelope(envelope: &ContentKeyEnvelope, device_token: &str, client_nonce: &str, session: &VerifiedSession) -> Result<Zeroizing<Vec<u8>>, String> {
    if envelope.protocol_version != 1 || envelope.algorithm != "A256GCM-HKDF-SHA256" { return Err("Content-key envelope غير مدعوم".into()); }
    if envelope.key_epoch == 0 { return Err("Content-key epoch غير صالح".into()); }
    let mut wrapping_key = Zeroizing::new(vec![0u8; 32]);
    let hk = Hkdf::<Sha256>::new(Some(client_nonce.as_bytes()), device_token.as_bytes());
    hk.expand(ENVELOPE_INFO, wrapping_key.as_mut_slice()).map_err(|_| "تعذر اشتقاق Session wrapping key".to_string())?;
    let nonce_raw = URL_SAFE_NO_PAD.decode(&envelope.nonce).map_err(|_| "Envelope nonce غير صالح".to_string())?;
    if nonce_raw.len() != 12 { return Err("Envelope nonce يجب أن يكون 12 bytes".into()); }
    let ciphertext = URL_SAFE_NO_PAD.decode(&envelope.ciphertext).map_err(|_| "Envelope ciphertext غير صالح".to_string())?;
    let tag = URL_SAFE_NO_PAD.decode(&envelope.tag).map_err(|_| "Envelope tag غير صالح".to_string())?;
    if tag.len() != 16 { return Err("Envelope tag يجب أن يكون 16 bytes".into()); }
    let mut sealed = ciphertext;
    sealed.extend_from_slice(&tag);
    let aad = format!("ECSCE1|{}|{}|{}|{}", session.license_id, session.device_fingerprint, session.generation, client_nonce);
    let cipher = Aes256Gcm::new_from_slice(wrapping_key.as_slice()).map_err(|_| "تعذر إعداد Session envelope cipher".to_string())?;
    let plain = cipher.decrypt(Nonce::from_slice(&nonce_raw), Payload { msg: &sealed, aad: aad.as_bytes() })
        .map_err(|_| "تعذر فك قدرة المحتوى الخاصة بالجلسة".to_string())?;
    if plain.len() != 32 { return Err("Session content capability غير صالحة".into()); }
    Ok(Zeroizing::new(plain))
}

fn install_content_key_envelopes(session: &mut VerifiedSession, response: &LeaseResponse, device_token: &str, client_nonce: &str) -> Result<(), String> {
    let mut envelopes: Vec<&ContentKeyEnvelope> = if response.content_key_envelopes.is_empty() { vec![&response.content_key_envelope] } else { response.content_key_envelopes.iter().collect() };
    if !envelopes.iter().any(|e|e.key_epoch==response.content_key_envelope.key_epoch) { envelopes.push(&response.content_key_envelope); }
    envelopes.sort_by_key(|e|e.key_epoch);
    envelopes.dedup_by_key(|e|e.key_epoch);
    if envelopes.len()>32 { return Err("Content capability keyring أكبر من الحد المسموح".into()); }
    let mut capabilities=Vec::with_capacity(envelopes.len());
    for envelope in envelopes {
        let key=decrypt_content_key_envelope(envelope,device_token,client_nonce,session)?;
        capabilities.push(ContentCapability{epoch:envelope.key_epoch,key});
    }
    let current=response.content_key_envelope.key_epoch;
    if !capabilities.iter().any(|c|c.epoch==current) { return Err("Current content-key epoch مفقود من الجلسة".into()); }
    session.content_capabilities=capabilities;
    session.current_content_key_epoch=current;
    Ok(())
}

fn status_from_session(session: Option<&VerifiedSession>) -> SecurityStatus {
    if debug_bypass_enabled() {
        return SecurityStatus {
            configured: configured(), session_valid: true, debug_bypass: true, online_verification_required: false,
            license_id: Some("DEBUG-ONLY".into()), session_id: Some("DEBUG-ONLY".into()), generation: Some(0),
            issued_at: Some(now_unix()), expires_at: None, license_expires_at: None, seconds_remaining: i64::MAX,
            features: vec!["*".into()],
        };
    }
    let now = now_unix();
    let valid = session.map(|s| s.expires_at > now && s.license_expires_at > now && s.current_content_key_epoch > 0 && s.content_capabilities.iter().any(|c| c.epoch==s.current_content_key_epoch && c.key.len()==32)).unwrap_or(false);
    SecurityStatus {
        configured: configured(), session_valid: valid, debug_bypass: false, online_verification_required: !valid,
        license_id: session.map(|s| s.license_id.clone()), session_id: session.map(|s| s.session_id.clone()),
        generation: session.map(|s| s.generation), issued_at: session.map(|s| s.issued_at),
        expires_at: session.map(|s| s.expires_at), license_expires_at: session.map(|s| s.license_expires_at),
        seconds_remaining: session.map(|s| (s.expires_at.min(s.license_expires_at) - now).max(0)).unwrap_or(0),
        features: session.map(|s| s.features.clone()).unwrap_or_default(),
    }
}

pub fn status(state: &SecurityState) -> Result<SecurityStatus, String> {
    let guard = state.session.lock().map_err(err)?;
    Ok(status_from_session(guard.as_ref()))
}

pub fn require(state: &SecurityState, capability: Capability) -> Result<(), String> {
    if debug_bypass_enabled() { return Ok(()); }
    if !configured() { return Err("نسخة البرنامج غير مهيأة بخدمة الترخيص".into()); }
    let now = now_unix();
    let guard = state.session.lock().map_err(err)?;
    let session = guard.as_ref().ok_or_else(|| "يلزم التحقق من الترخيص عبر الإنترنت قبل استخدام البرنامج".to_string())?;
    if session.expires_at <= now || session.license_expires_at <= now || session.current_content_key_epoch == 0 || !session.content_capabilities.iter().any(|c| c.epoch==session.current_content_key_epoch && c.key.len()==32) { return Err("انتهت أو فسدت جلسة الترخيص؛ أعد الاتصال بالإنترنت للتحقق".into()); }
    let feature = capability.feature();
    if !session.features.iter().any(|v| v == "*" || v == feature) { return Err(format!("الترخيص الحالي لا يسمح بميزة: {feature}")); }
    Ok(())
}

pub fn session_content_key_for_epoch(state: &SecurityState, epoch: u8) -> Result<Zeroizing<Vec<u8>>, String> {
    if debug_bypass_enabled() {
        if epoch != 1 { return Err(format!("Debug content key لا يدعم epoch {epoch}")); }
        return debug_content_key().ok_or_else(|| "في Debug فقط: اضبط ECS_DEBUG_CONTENT_KEY_B64 لاختبار الحاويات المشفرة".to_string());
    }
    require(state, Capability::DecryptAsset)?;
    let guard = state.session.lock().map_err(err)?;
    let session = guard.as_ref().ok_or_else(|| "لا توجد جلسة ترخيص".to_string())?;
    let capability=session.content_capabilities.iter().find(|c|c.epoch==epoch&&c.key.len()==32).ok_or_else(||format!("الجلسة لا تحتوي Content Capability للـepoch {epoch}; اتصل بالإنترنت وحدّث الجلسة"))?;
    Ok(Zeroizing::new(capability.key.to_vec()))
}

pub fn session_content_key(state: &SecurityState) -> Result<Zeroizing<Vec<u8>>, String> {
    let epoch=session_content_key_epoch(state)?;
    session_content_key_for_epoch(state,epoch)
}

pub fn session_content_key_epoch(state: &SecurityState) -> Result<u8, String> {
    if debug_bypass_enabled() { return Ok(1); }
    require(state, Capability::DecryptAsset)?;
    let guard = state.session.lock().map_err(err)?;
    let session = guard.as_ref().ok_or_else(|| "لا توجد جلسة ترخيص".to_string())?;
    if session.current_content_key_epoch == 0 { return Err("Content-key epoch غير متاحة".into()); }
    Ok(session.current_content_key_epoch)
}

pub fn session_recovery_key(state: &SecurityState) -> Result<Zeroizing<Vec<u8>>, String> {
    if debug_bypass_enabled() {
        let base = debug_content_key().ok_or_else(|| "في Debug فقط: اضبط ECS_DEBUG_CONTENT_KEY_B64 لاختبار Recovery المشفر".to_string())?;
        let hk = Hkdf::<Sha256>::new(Some(b"ecs-debug-recovery-v1"), base.as_slice());
        let mut out = Zeroizing::new(vec![0u8;32]);
        hk.expand(b"ecs-local-recovery-key-v1", out.as_mut_slice()).map_err(|_| "تعذر اشتقاق Recovery key".to_string())?;
        return Ok(out);
    }
    require(state, Capability::Authoring)?;
    let guard = state.session.lock().map_err(err)?;
    let session = guard.as_ref().ok_or_else(|| "لا توجد جلسة ترخيص".to_string())?;
    let capability=session.content_capabilities.iter().find(|c|c.epoch==session.current_content_key_epoch&&c.key.len()==32).ok_or_else(||"Session content capability غير متاحة".to_string())?;
    let hk = Hkdf::<Sha256>::new(Some(session.device_fingerprint.as_bytes()), capability.key.as_slice());
    let mut out = Zeroizing::new(vec![0u8;32]);
    hk.expand(b"ecs-local-recovery-key-v1", out.as_mut_slice()).map_err(|_| "تعذر اشتقاق Recovery key".to_string())?;
    Ok(out)
}

async fn post_json<T: Serialize>(path: &str, body: &T) -> Result<LeaseResponse, String> {
    let url = server_url(path)?;
    let allow_http = allow_http_localhost() && (url.starts_with("http://127.0.0.1") || url.starts_with("http://localhost"));
    let client = reqwest::Client::builder().https_only(!allow_http).build().map_err(err)?;
    let response = client.post(url).json(body).send().await.map_err(|_| "تعذر الاتصال بخدمة الترخيص. تأكد من اتصال الإنترنت".to_string())?;
    if !response.status().is_success() {
        let status = response.status().as_u16();
        return Err(format!("رفضت خدمة الترخيص الطلب (HTTP {status})"));
    }
    response.json::<LeaseResponse>().await.map_err(|_| "استجابة خدمة الترخيص غير صالحة".to_string())
}

pub async fn activate(app: &AppHandle, state: &SecurityState, license_code: String, app_version: &str, bridge_protocol: u32) -> Result<SecurityActivationResult, String> {
    if debug_bypass_enabled() { return Ok(SecurityActivationResult { status: status(state)?, replaced_previous_device: false }); }
    if license_code.trim().len() < 8 || license_code.len() > 512 { return Err("كود الترخيص غير صالح".into()); }
    let device = device_info(app)?;
    let nonce = Uuid::new_v4().to_string();
    let request = ActivateRequest { protocol_version: SECURITY_PROTOCOL_VERSION, app_version, bridge_protocol, license_code: license_code.trim(), install_id: &device.install_id, device_fingerprint: &device.device_fingerprint, client_nonce: &nonce };
    let response = post_json("v2/activate", &request).await?;
    let mut verified = verify_lease(&response.lease, &device.device_fingerprint, &nonce)?;
    let replaced_previous_device = response.replaced_previous_device;
    let device_token = response.device_token.ok_or_else(|| "خدمة الترخيص لم ترسل Device Token".to_string())?;
    install_content_key_envelopes(&mut verified,&response,&device_token,&nonce)?;
    store_device_token(&device_token)?;
    *state.session.lock().map_err(err)? = Some(verified);
    Ok(SecurityActivationResult { status: status(state)?, replaced_previous_device })
}

pub async fn start_session(app: &AppHandle, state: &SecurityState, app_version: &str, bridge_protocol: u32) -> Result<SecurityStatus, String> {
    if debug_bypass_enabled() { return status(state); }
    let device = device_info(app)?;
    let old_token = load_device_token()?;
    let nonce = Uuid::new_v4().to_string();
    let request = SessionStartRequest { protocol_version: SECURITY_PROTOCOL_VERSION, app_version, bridge_protocol, device_token: old_token.as_str(), install_id: &device.install_id, device_fingerprint: &device.device_fingerprint, client_nonce: &nonce };
    let response = post_json("v2/session/start", &request).await?;
    let mut verified = verify_lease(&response.lease, &device.device_fingerprint, &nonce)?;
    let new_token = response.device_token.ok_or_else(|| "خدمة الترخيص لم تدوّر Device Token".to_string())?;
    install_content_key_envelopes(&mut verified,&response,&new_token,&nonce)?;
    store_device_token(&new_token)?;
    *state.session.lock().map_err(err)? = Some(verified);
    status(state)
}

pub fn end_session(state: &SecurityState) -> Result<(), String> {
    *state.session.lock().map_err(err)? = None;
    Ok(())
}

pub fn forget_activation(state: &SecurityState) -> Result<(), String> {
    end_session(state)?;
    clear_device_token()
}
