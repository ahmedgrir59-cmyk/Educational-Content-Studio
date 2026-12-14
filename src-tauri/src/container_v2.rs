use aes_gcm::{aead::{Aead, Payload}, Aes256Gcm, KeyInit, Nonce};
use base64::{engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD}, Engine as _};
use rand::{rngs::OsRng, RngCore};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{fs::{self, File}, io::{Read, Seek, SeekFrom, Write}, path::{Path, PathBuf}};
use tauri::{AppHandle, Manager};
use uuid::Uuid;
use zeroize::Zeroizing;

use crate::container;

pub const MAGIC_V2:[u8;8]=[0x45,0x43,0x53,0x42,0x4e,0x44,0x32,0x00]; // ECSBND2\0
pub const FORMAT_VERSION_V2:u16=2;
const HEADER_LEN:usize=62;
const NONCE_LEN:usize=12;
const FILE_KEY_LEN:usize=32;
const CHUNK_SIZE:usize=4*1024*1024;
const MAX_JSON_BYTES:usize=256*1024*1024;
const MAX_ASSETS:usize=50_000;
const MAX_ASSET_BYTES:u64=8*1024*1024*1024;
const MAX_TOTAL_ASSET_BYTES:u64=12*1024*1024*1024; // Keep decrypted runtime cache within the session cache budget.
const MAX_INLINE_DATA_URL_CHARS:usize=96*1024*1024;

#[derive(Serialize,Deserialize)]
#[serde(rename_all="camelCase")]
struct ChunkMeta { nonce:String, plain_len:u32 }
#[derive(Serialize,Deserialize)]
#[serde(rename_all="camelCase")]
struct AssetMeta { asset_id:String, file_name:String, mime_type:String, size_bytes:u64, chunks:Vec<ChunkMeta> }
#[derive(Serialize,Deserialize)]
#[serde(rename_all="camelCase")]
struct BundleManifest { payload:Value, assets:Vec<AssetMeta> }

enum AssetSource { Path(PathBuf), Bytes(Vec<u8>) }
struct AssetInput { meta:AssetMeta, source:AssetSource }

fn err<E:std::fmt::Display>(e:E)->String{e.to_string()}
fn aad(kind:u8,epoch:u8,file_id:&[u8;16],suffix:&str)->Vec<u8>{
    let mut out=Vec::with_capacity(32+suffix.len());out.extend_from_slice(&MAGIC_V2);out.extend_from_slice(&FORMAT_VERSION_V2.to_le_bytes());out.push(kind);out.push(epoch);out.extend_from_slice(file_id);out.push(b'|');out.extend_from_slice(suffix.as_bytes());out
}
fn chunk_aad(kind:u8,epoch:u8,file_id:&[u8;16],asset_id:&str,index:usize)->Vec<u8>{aad(kind,epoch,file_id,&format!("asset|{asset_id}|{index}"))}
fn seal(key:&[u8],nonce:&[u8;NONCE_LEN],plain:&[u8],aad_bytes:&[u8])->Result<Vec<u8>,String>{let c=Aes256Gcm::new_from_slice(key).map_err(|_|"مفتاح تشفير ECS v2 غير صالح".to_string())?;c.encrypt(Nonce::from_slice(nonce),Payload{msg:plain,aad:aad_bytes}).map_err(|_|"تعذر تشفير ECS v2".to_string())}
fn open(key:&[u8],nonce:&[u8;NONCE_LEN],sealed:&[u8],aad_bytes:&[u8])->Result<Vec<u8>,String>{let c=Aes256Gcm::new_from_slice(key).map_err(|_|"مفتاح ECS v2 غير صالح".to_string())?;c.decrypt(Nonce::from_slice(nonce),Payload{msg:sealed,aad:aad_bytes}).map_err(|_|"فشل التحقق من ECS v2 أو تم العبث بالملف".to_string())}
fn nonce_from_b64(value:&str)->Result<[u8;NONCE_LEN],String>{let raw=URL_SAFE_NO_PAD.decode(value).map_err(|_|"Nonce داخل ECS v2 غير صالح".to_string())?;raw.as_slice().try_into().map_err(|_|"Nonce داخل ECS v2 بطول غير صالح".to_string())}
fn safe_file_name(value:&str)->String{Path::new(value).file_name().and_then(|v|v.to_str()).unwrap_or("asset.bin").chars().map(|c|if "\\/:*?\"<>|".contains(c){'_'}else{c}).collect()}

fn parse_data_url(value:&str)->Option<(String,Vec<u8>)>{
    let rest=value.strip_prefix("data:")?;let (head,payload)=rest.split_once(',')?;if !head.to_ascii_lowercase().contains(";base64"){return None;}let mime=head.split(';').next().unwrap_or("application/octet-stream").to_string();let bytes=STANDARD.decode(payload).ok()?;Some((mime,bytes))
}

fn chunk_meta_for_size(size:u64)->Vec<ChunkMeta>{
    let mut chunks=Vec::new();let mut remaining=size;
    while remaining>0{let len=remaining.min(CHUNK_SIZE as u64) as u32;let mut nonce=[0u8;NONCE_LEN];OsRng.fill_bytes(&mut nonce);chunks.push(ChunkMeta{nonce:URL_SAFE_NO_PAD.encode(nonce),plain_len:len});remaining-=len as u64;}
    chunks
}

fn collect_assets(app:&AppHandle,payload:&mut Value)->Result<Vec<AssetInput>,String>{
    let allowed_root=app.path().app_local_data_dir().map_err(err)?.join("native-import-cache");
    let canonical_root=fs::canonicalize(&allowed_root).ok();
    let Some(assets)=payload.get_mut("assets").and_then(|v|v.as_array_mut()) else{return Ok(Vec::new());};
    if assets.len()>MAX_ASSETS{return Err("عدد Assets يتجاوز حد ECS Bundle v2".into());}
    let mut inputs=Vec::new();let mut total=0u64;
    for asset in assets{
        let Some(obj)=asset.as_object_mut() else{continue;};
        obj.remove("runtimeUrl");
        let id=obj.get("id").and_then(|v|v.as_str()).unwrap_or("").to_string();if id.is_empty(){continue;}
        let file_name=obj.get("fileName").and_then(|v|v.as_str()).unwrap_or("asset.bin").to_string();
        let mime=obj.get("mimeType").and_then(|v|v.as_str()).unwrap_or("application/octet-stream").to_string();
        let native=obj.get("nativeCachePath").and_then(|v|v.as_str()).map(str::to_string);
        let data=obj.get("dataUrl").and_then(|v|v.as_str()).map(str::to_string);
        let source=if let Some(native)=native{
            let path=fs::canonicalize(&native).map_err(|_|format!("تعذر قراءة Asset Native أثناء الحفظ: {native}"))?;
            let allowed=canonical_root.as_ref().map(|r|path.starts_with(r)).unwrap_or(false);if !allowed{return Err("تم رفض Asset Native خارج cache الجلسة الآمنة".into());}
            let meta=fs::metadata(&path).map_err(err)?;if !meta.is_file(){return Err("Asset Native ليس ملفًا".into());}if meta.len()>MAX_ASSET_BYTES{return Err(format!("Asset أكبر من حد ECS Bundle v2: {file_name}"));}
            Some((AssetSource::Path(path),meta.len(),mime.clone()))
        }else if let Some(data)=data{
            if data.len()>MAX_INLINE_DATA_URL_CHARS{return Err(format!("Asset inline أكبر من حد الذاكرة الآمن؛ أعد إضافته عبر Desktop Native: {file_name}"));}
            parse_data_url(&data).map(|(detected,bytes)|{let len=bytes.len() as u64;(AssetSource::Bytes(bytes),len,if mime=="application/octet-stream"{detected}else{mime.clone()})})
        }else{None};
        if let Some((source,size,real_mime))=source{
            total=total.saturating_add(size);if total>MAX_TOTAL_ASSET_BYTES{return Err("إجمالي Assets يتجاوز حد ECS Bundle v2".into());}
            obj.remove("dataUrl");obj.remove("nativeCachePath");obj.insert("embedded".into(),Value::Bool(true));
            inputs.push(AssetInput{meta:AssetMeta{asset_id:id,file_name,mime_type:real_mime,size_bytes:size,chunks:chunk_meta_for_size(size)},source});
        }else{obj.remove("nativeCachePath");}
    }
    Ok(inputs)
}

fn read_source_chunk(source:&mut AssetSource,offset:u64,len:usize)->Result<Vec<u8>,String>{
    match source{
        AssetSource::Path(path)=>{let mut f=File::open(path).map_err(err)?;f.seek(SeekFrom::Start(offset)).map_err(err)?;let mut buf=vec![0u8;len];f.read_exact(&mut buf).map_err(err)?;Ok(buf)}
        AssetSource::Bytes(bytes)=>{let start=offset as usize;let end=start.checked_add(len).ok_or_else(||"Asset offset overflow".to_string())?;if end>bytes.len(){return Err("Asset inline bytes truncated".into());}Ok(bytes[start..end].to_vec())}
    }
}

struct OpenedBundle {
    file: File,
    kind: u8,
    epoch: u8,
    file_id: [u8; 16],
    file_key: Zeroizing<Vec<u8>>,
    manifest: BundleManifest,
}

fn validate_manifest(manifest: &BundleManifest) -> Result<(), String> {
    use std::collections::HashSet;
    if manifest.assets.len() > MAX_ASSETS { return Err("عدد Assets داخل ECS v2 خارج الحد".into()); }
    let mut ids = HashSet::with_capacity(manifest.assets.len());
    let mut total = 0u64;
    for asset in &manifest.assets {
        if asset.asset_id.is_empty() || !ids.insert(asset.asset_id.as_str()) { return Err("Asset ID مفقود أو مكرر داخل ECS v2".into()); }
        if asset.size_bytes > MAX_ASSET_BYTES { return Err(format!("Asset أكبر من الحد داخل ECS v2: {}", asset.file_name)); }
        total = total.checked_add(asset.size_bytes).ok_or_else(|| "إجمالي Assets overflow".to_string())?;
        if total > MAX_TOTAL_ASSET_BYTES { return Err("إجمالي Assets داخل ECS v2 يتجاوز الحد".into()); }
        let mut sum = 0u64;
        if asset.size_bytes == 0 && !asset.chunks.is_empty() { return Err("Asset فارغ يحتوي Chunks غير متوقعة".into()); }
        for chunk in &asset.chunks {
            let len = chunk.plain_len as usize;
            if len == 0 || len > CHUNK_SIZE { return Err("Chunk metadata خارج الحد".into()); }
            nonce_from_b64(&chunk.nonce)?;
            sum = sum.checked_add(chunk.plain_len as u64).ok_or_else(|| "Chunk size overflow".to_string())?;
        }
        if sum != asset.size_bytes { return Err("مجموع Chunks لا يطابق حجم Asset".into()); }
    }
    Ok(())
}

fn open_metadata(path: &Path, content_key: &[u8], expected_epoch: u8, expected_kind: u8) -> Result<OpenedBundle, String> {
    if content_key.len() != 32 || expected_epoch == 0 { return Err("Session content capability/epoch غير صالحة".into()); }
    let mut file = File::open(path).map_err(err)?;
    let file_len = file.metadata().map_err(err)?.len();
    if file_len < HEADER_LEN as u64 { return Err("ECS Bundle v2 مقطوع".into()); }
    let mut header = [0u8; HEADER_LEN];
    file.read_exact(&mut header).map_err(err)?;
    if header[0..8] != MAGIC_V2 { return Err("الملف ليس ECS Bundle v2".into()); }
    let version = u16::from_le_bytes([header[8], header[9]]);
    if version != FORMAT_VERSION_V2 { return Err(format!("ECS Bundle version غير مدعوم: {version}")); }
    let kind = header[10];
    let epoch = header[11];
    if kind != expected_kind { return Err("نوع ECS Bundle لا يطابق العملية".into()); }
    if epoch != expected_epoch { return Err(format!("ملف ECS epoch {epoch} والجلسة epoch {expected_epoch} غير متوافقين")); }
    let file_id: [u8;16] = header[12..28].try_into().map_err(|_| "File ID v2 غير صالح".to_string())?;
    let wrap_nonce: [u8;12] = header[28..40].try_into().map_err(|_| "Wrap nonce v2 غير صالح".to_string())?;
    let wrap_len = u16::from_le_bytes([header[40], header[41]]) as usize;
    // A 32-byte AES-GCM plaintext is exactly 48 bytes after the authentication tag.
    if wrap_len != FILE_KEY_LEN + 16 { return Err("Wrapped file key بطول غير صالح".into()); }
    let manifest_nonce: [u8;12] = header[42..54].try_into().map_err(|_| "Manifest nonce v2 غير صالح".to_string())?;
    let manifest_len = u64::from_le_bytes(header[54..62].try_into().map_err(|_| "Manifest len v2 غير صالح".to_string())?) as usize;
    if manifest_len < 16 || manifest_len > MAX_JSON_BYTES + 16 { return Err("Manifest ECS v2 أكبر من الحد أو غير صالح".into()); }
    let fixed = HEADER_LEN as u64 + wrap_len as u64 + manifest_len as u64;
    if fixed > file_len { return Err("ECS Bundle v2 مقطوع قبل الـManifest".into()); }
    let mut wrapped = vec![0u8; wrap_len];
    file.read_exact(&mut wrapped).map_err(err)?;
    let mut encrypted_manifest = vec![0u8; manifest_len];
    file.read_exact(&mut encrypted_manifest).map_err(err)?;
    let file_key_plain = open(content_key, &wrap_nonce, &wrapped, &aad(kind, epoch, &file_id, "file-key"))?;
    if file_key_plain.len() != FILE_KEY_LEN { return Err("File key v2 غير صالح".into()); }
    let file_key = Zeroizing::new(file_key_plain);
    let manifest_plain = open(file_key.as_slice(), &manifest_nonce, &encrypted_manifest, &aad(kind, epoch, &file_id, "manifest"))?;
    if manifest_plain.len() > MAX_JSON_BYTES { return Err("Manifest plaintext أكبر من الحد".into()); }
    let manifest: BundleManifest = serde_json::from_slice(&manifest_plain).map_err(|_| "Manifest ECS v2 تالف".to_string())?;
    validate_manifest(&manifest)?;
    Ok(OpenedBundle { file, kind, epoch, file_id, file_key, manifest })
}

fn read_and_authenticate_chunks(opened: &mut OpenedBundle, mut sink: impl FnMut(usize, &AssetMeta, &[u8]) -> Result<(), String>) -> Result<(), String> {
    for (asset_index, asset) in opened.manifest.assets.iter().enumerate() {
        let mut written = 0u64;
        for (index, chunk) in asset.chunks.iter().enumerate() {
            let mut len_bytes = [0u8;4];
            opened.file.read_exact(&mut len_bytes).map_err(err)?;
            let sealed_len = u32::from_le_bytes(len_bytes) as usize;
            let expected = chunk.plain_len as usize + 16;
            if sealed_len != expected || sealed_len > CHUNK_SIZE + 16 { return Err("Chunk length داخل ECS v2 غير مطابق".into()); }
            let mut sealed = vec![0u8; sealed_len];
            opened.file.read_exact(&mut sealed).map_err(err)?;
            let nonce = nonce_from_b64(&chunk.nonce)?;
            let plain = open(opened.file_key.as_slice(), &nonce, &sealed, &chunk_aad(opened.kind, opened.epoch, &opened.file_id, &asset.asset_id, index))?;
            if plain.len() != chunk.plain_len as usize { return Err("Chunk plain length غير مطابق".into()); }
            sink(asset_index, asset, &plain)?;
            written = written.checked_add(plain.len() as u64).ok_or_else(|| "Asset size overflow".to_string())?;
        }
        if written != asset.size_bytes { return Err("حجم Asset بعد فك ECS v2 غير مطابق".into()); }
    }
    let mut trailing = [0u8;1];
    if opened.file.read(&mut trailing).map_err(err)? > 0 { return Err("بيانات زائدة غير متوقعة بعد ECS v2 assets".into()); }
    Ok(())
}

pub fn verify_bundle(path: &Path, content_key: &[u8], expected_epoch: u8, expected_kind: u8) -> Result<(), String> {
    let mut opened = open_metadata(path, content_key, expected_epoch, expected_kind)?;
    read_and_authenticate_chunks(&mut opened, |_asset_index, _asset, _plain| Ok(()))
}

pub fn save_bundle(app:&AppHandle,path:&Path,json_text:&str,content_key:&[u8],key_epoch:u8,kind:u8)->Result<u64,String>{
    if content_key.len()!=32||key_epoch==0{return Err("Session content capability/epoch غير صالحة لـ ECS Bundle v2".into());}
    if !matches!(kind,container::KIND_PROJECT|container::KIND_SHOW){return Err("ECS Bundle v2 مخصص للمشروع/العرض".into());}
    if json_text.len()>MAX_JSON_BYTES{return Err("JSON المشروع/العرض أكبر من حد Bundle v2".into());}
    let mut payload:Value=serde_json::from_str(json_text).map_err(|_|"بيانات المشروع/العرض JSON غير صالحة".to_string())?;
    let mut inputs=collect_assets(app,&mut payload)?;
    let manifest=BundleManifest{payload,assets:inputs.iter().map(|v|AssetMeta{asset_id:v.meta.asset_id.clone(),file_name:v.meta.file_name.clone(),mime_type:v.meta.mime_type.clone(),size_bytes:v.meta.size_bytes,chunks:v.meta.chunks.iter().map(|c|ChunkMeta{nonce:c.nonce.clone(),plain_len:c.plain_len}).collect()}).collect()};
    validate_manifest(&manifest)?;
    let manifest_plain=serde_json::to_vec(&manifest).map_err(err)?;if manifest_plain.len()>MAX_JSON_BYTES{return Err("Manifest ECS Bundle v2 أكبر من الحد".into());}
    let mut file_id=[0u8;16];file_id.copy_from_slice(Uuid::new_v4().as_bytes());let mut file_key=Zeroizing::new(vec![0u8;FILE_KEY_LEN]);OsRng.fill_bytes(file_key.as_mut_slice());
    let mut wrap_nonce=[0u8;NONCE_LEN];OsRng.fill_bytes(&mut wrap_nonce);let mut manifest_nonce=[0u8;NONCE_LEN];OsRng.fill_bytes(&mut manifest_nonce);
    let wrapped=seal(content_key,&wrap_nonce,file_key.as_slice(),&aad(kind,key_epoch,&file_id,"file-key"))?;
    let encrypted_manifest=seal(file_key.as_slice(),&manifest_nonce,&manifest_plain,&aad(kind,key_epoch,&file_id,"manifest"))?;
    let parent=path.parent().ok_or_else(||"مسار الحفظ غير صالح".to_string())?;fs::create_dir_all(parent).map_err(err)?;
    let temp=path.with_extension(format!("{}.ecs2-writing",path.extension().and_then(|v|v.to_str()).unwrap_or("tmp")));
    let write_result: Result<(),String> = (|| {
      let mut out=File::create(&temp).map_err(err)?;out.write_all(&MAGIC_V2).map_err(err)?;out.write_all(&FORMAT_VERSION_V2.to_le_bytes()).map_err(err)?;out.write_all(&[kind,key_epoch]).map_err(err)?;out.write_all(&file_id).map_err(err)?;out.write_all(&wrap_nonce).map_err(err)?;out.write_all(&(wrapped.len() as u16).to_le_bytes()).map_err(err)?;out.write_all(&manifest_nonce).map_err(err)?;out.write_all(&(encrypted_manifest.len() as u64).to_le_bytes()).map_err(err)?;out.write_all(&wrapped).map_err(err)?;out.write_all(&encrypted_manifest).map_err(err)?;
      for input in &mut inputs{let mut offset=0u64;for (index,chunk) in input.meta.chunks.iter().enumerate(){let plain=read_source_chunk(&mut input.source,offset,chunk.plain_len as usize)?;let nonce=nonce_from_b64(&chunk.nonce)?;let encrypted=seal(file_key.as_slice(),&nonce,&plain,&chunk_aad(kind,key_epoch,&file_id,&input.meta.asset_id,index))?;if encrypted.len()>u32::MAX as usize{return Err("Chunk مشفرة أكبر من صيغة ECS v2".into());}out.write_all(&(encrypted.len() as u32).to_le_bytes()).map_err(err)?;out.write_all(&encrypted).map_err(err)?;offset+=chunk.plain_len as u64;}}
      out.flush().map_err(err)?;out.sync_all().map_err(err)?;Ok(())
    })();
    if let Err(error)=write_result { let _=fs::remove_file(&temp); return Err(error); }
    // Authenticate the complete temporary bundle before replacing the last known good file.
    if let Err(error)=verify_bundle(&temp,content_key,key_epoch,kind){let _=fs::remove_file(&temp);return Err(format!("فشل التحقق من ملف ECS الجديد قبل الاستبدال: {error}"));}
    let backup=path.with_extension(format!("{}.ecs-last-good",path.extension().and_then(|v|v.to_str()).unwrap_or("bak")));
    if path.exists(){if backup.exists(){let _=fs::remove_file(&backup);}fs::rename(path,&backup).map_err(err)?;}
    match fs::rename(&temp,path){Ok(())=>{if backup.exists(){let _=fs::remove_file(&backup);}},Err(e)=>{let _=fs::remove_file(&temp);if backup.exists()&&!path.exists(){let _=fs::rename(&backup,path);}return Err(e.to_string());}}
    Ok(fs::metadata(path).map_err(err)?.len())
}

fn prune_cache_except(root:&Path, keep:&Path) -> Result<(),String> {
    if !root.exists(){return Ok(());}
    for entry in fs::read_dir(root).map_err(err)?{
        let path=entry.map_err(err)?.path();
        if keep.starts_with(&path){
            if path.is_dir(){prune_cache_except(&path,keep)?;}
        }else if path.is_dir(){fs::remove_dir_all(&path).map_err(err)?;}else{fs::remove_file(&path).map_err(err)?;}
    }
    Ok(())
}

pub fn open_bundle(app:&AppHandle,path:&Path,content_key:&[u8],expected_epoch:u8,expected_kind:u8)->Result<String,String>{
    let mut opened=open_metadata(path,content_key,expected_epoch,expected_kind)?;
    let cache_root=app.path().app_local_data_dir().map_err(err)?.join("native-import-cache").join("ecs-open").join(Uuid::new_v4().to_string());
    fs::create_dir_all(&cache_root).map_err(err)?;
    let result:Result<String,String>=(||{
        // Open one output file per asset. Asset index is used on disk so hostile IDs cannot traverse paths.
        let mut outputs: Vec<Option<(File,PathBuf,u64)>>=Vec::with_capacity(opened.manifest.assets.len());
        for (asset_index,asset) in opened.manifest.assets.iter().enumerate(){
            let dir=cache_root.join(format!("{:06}",asset_index));fs::create_dir_all(&dir).map_err(err)?;
            let out_path=dir.join(safe_file_name(&asset.file_name));let file=File::create(&out_path).map_err(err)?;
            outputs.push(Some((file,out_path,0)));
        }
        read_and_authenticate_chunks(&mut opened, |asset_index,_asset,plain|{
            let Some((file,_path,written))=outputs.get_mut(asset_index).and_then(Option::as_mut) else{return Err("Asset output مفقود".into());};
            file.write_all(plain).map_err(err)?;*written=written.checked_add(plain.len() as u64).ok_or_else(||"Asset size overflow".to_string())?;Ok(())
        })?;
        for (index,asset) in opened.manifest.assets.iter().enumerate(){
            let Some((mut file,out_path,written))=outputs[index].take() else{return Err("Asset output مفقود".into());};
            file.flush().map_err(err)?;if written!=asset.size_bytes{return Err("حجم Asset المفكوك غير مطابق".into());}
            if let Some(obj)=opened.manifest.payload.get_mut("assets").and_then(|v|v.as_array_mut()).and_then(|arr|arr.iter_mut().find(|v|v.get("id").and_then(|x|x.as_str())==Some(asset.asset_id.as_str()))).and_then(|v|v.as_object_mut()){
                obj.insert("nativeCachePath".into(),Value::String(out_path.to_string_lossy().to_string()));obj.remove("dataUrl");obj.remove("runtimeUrl");obj.insert("embedded".into(),Value::Bool(true));
            }
        }
        serde_json::to_string(&opened.manifest.payload).map_err(err)
    })();
    if result.is_err(){let _=fs::remove_dir_all(&cache_root);return result;}
    // A successful project/show open replaces the active workspace. Remove stale plaintext
    // caches from older workspaces but retain the freshly authenticated runtime cache.
    if let Ok(native_root)=app.path().app_local_data_dir().map(|p|p.join("native-import-cache")){let _=prune_cache_except(&native_root,&cache_root);}
    result
}

pub fn header_key_epoch(path:&Path)->Result<u8,String>{
    let mut f=File::open(path).map_err(err)?;let mut header=[0u8;12];f.read_exact(&mut header).map_err(err)?;
    if header[0..8]!=MAGIC_V2{return Err("الملف ليس ECS Bundle v2".into());}
    let version=u16::from_le_bytes([header[8],header[9]]);if version!=FORMAT_VERSION_V2{return Err(format!("ECS Bundle version غير مدعوم: {version}"));}
    let epoch=header[11];if epoch==0{return Err("Content-key epoch غير صالح داخل ECS Bundle v2".into());}Ok(epoch)
}

pub fn is_v2_file(path:&Path)->bool{let mut f=match File::open(path){Ok(v)=>v,Err(_)=>return false};let mut magic=[0u8;8];f.read_exact(&mut magic).is_ok()&&magic==MAGIC_V2}
