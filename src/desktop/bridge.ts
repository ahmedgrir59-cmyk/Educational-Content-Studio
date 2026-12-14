import { DESKTOP_BRIDGE_PROTOCOL_VERSION } from "../core/version.js";

export type DesktopRuntimeInfo = {
  runtime: "tauri";
  nativeCoreVersion: string;
  os: string;
  arch: string;
  bridgeProtocol: number;
  projectSchema: number;
  securityMode: "foundation" | "native-io" | "licensing-foundation" | "secured";
};

export type DesktopCapabilities = {
  nativeFileSystem: boolean;
  nativeZipImport: boolean;
  encryptedProjectContainers: boolean;
  licensing: boolean;
  sessionEntitlements: boolean;
  teacherRuntime: boolean;
  licensingConfigured: boolean;
};

export type NativeFileSelection = {
  grantId: string;
  fileName: string;
  extension: string;
  sizeBytes: number;
};

export type NativeZipEntry = {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
  compressionMethod: number;
  flags: number;
  localHeaderOffset: number;
  isDirectory: boolean;
  nameEncoding: "utf8" | "utf8-unflagged" | "ascii" | "fallback" | "native";
};

export type NativeZipOpenResult = {
  packageId: string;
  fileName: string;
  sizeBytes: number;
  entries: NativeZipEntry[];
};

export type NativeMaterializedEntry = {
  nativePath: string;
  sizeBytes: number;
  mimeType: string;
};


export type NativePickedMedia = {
  nativePath: string;
  sizeBytes: number;
  mimeType: string;
  fileName: string;
  kind: "image" | "video" | "audio";
};

export type NativeEcsOpenResult = {
  grantId: string;
  fileName: string;
  kind: "project";
  projectJson: string;
};

export type NativeEcsShowOpenResult = {
  grantId: string;
  fileName: string;
  kind: "show";
  showJson: string;
};

export type NativeRecoveryLoadResult = {
  baselineProjectJson: string;
  commandBatchesJson: string[];
  updatedAt: number;
};

export type NativeEcsSaveResult = {
  grantId: string;
  fileName: string;
  nativePath: string;
  sizeBytes: number;
};

type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
type ConvertFileSrc = (path: string, protocol?: string) => string;

type TauriWindow = Window & {
  __TAURI__?: {
    core?: {
      invoke?: Invoke;
      convertFileSrc?: ConvertFileSrc;
    };
  };
};

function tauriCore() {
  if (typeof window === "undefined") return null;
  return (window as TauriWindow).__TAURI__?.core ?? null;
}

function globalInvoke(): Invoke | null {
  const candidate = tauriCore()?.invoke;
  return typeof candidate === "function" ? candidate.bind(tauriCore()) : null;
}

export function isDesktopRuntime(): boolean {
  return globalInvoke() !== null;
}

export async function probeDesktopRuntime(invokeOverride?: Invoke): Promise<DesktopRuntimeInfo | null> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) return null;
  const info = await invoke<DesktopRuntimeInfo>("desktop_runtime_info");
  if (!info || info.runtime !== "tauri") throw new Error("Native runtime returned an invalid identity");
  if (info.bridgeProtocol !== DESKTOP_BRIDGE_PROTOCOL_VERSION) {
    throw new Error(`Desktop bridge mismatch: UI v${DESKTOP_BRIDGE_PROTOCOL_VERSION}, native v${info.bridgeProtocol}`);
  }
  return info;
}

export async function getDesktopCapabilities(invokeOverride?: Invoke): Promise<DesktopCapabilities | null> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) return null;
  return invoke<DesktopCapabilities>("desktop_capabilities");
}

export async function pickNativeImportFile(kind: "zip" | "html", invokeOverride?: Invoke): Promise<NativeFileSelection | null> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) return null;
  return invoke<NativeFileSelection | null>("native_pick_import_file", { kind });
}

export async function openNativeZip(grantId: string, invokeOverride?: Invoke): Promise<NativeZipOpenResult> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) throw new Error("Native ZIP is available only inside the desktop runtime");
  return invoke<NativeZipOpenResult>("native_open_zip", { grantId });
}

export async function readNativeZipText(packageId: string, entryName: string, invokeOverride?: Invoke): Promise<string> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) throw new Error("Native ZIP is available only inside the desktop runtime");
  return invoke<string>("native_zip_read_text", { packageId, entryName });
}

export async function materializeNativeZipEntry(packageId: string, entryName: string, invokeOverride?: Invoke): Promise<NativeMaterializedEntry> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) throw new Error("Native ZIP is available only inside the desktop runtime");
  return invoke<NativeMaterializedEntry>("native_zip_materialize_entry", { packageId, entryName });
}

export async function releaseNativeZip(packageId: string, invokeOverride?: Invoke): Promise<void> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) return;
  await invoke<void>("native_release_zip", { packageId });
}

export async function pickNativeMediaAsset(kind:"image"|"video"|"audio", invokeOverride?:Invoke):Promise<NativePickedMedia|null>{
  const invoke=invokeOverride??globalInvoke();
  if(!invoke)return null;
  return invoke<NativePickedMedia|null>("native_pick_media_asset",{kind});
}

export async function clearNativeImportCache(invokeOverride?:Invoke):Promise<void>{
  const invoke=invokeOverride??globalInvoke();if(!invoke)return;
  await invoke<void>("native_clear_import_cache");
}

export async function readNativeGrantedText(grantId: string, invokeOverride?: Invoke): Promise<string> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) throw new Error("Native file access is available only inside the desktop runtime");
  return invoke<string>("native_read_granted_text", { grantId });
}

export function nativeFileUrl(nativePath: string): string {
  const convert = tauriCore()?.convertFileSrc;
  if (typeof convert !== "function") return "";
  return convert(nativePath);
}

export async function openNativeEcsProject(invokeOverride?: Invoke): Promise<NativeEcsOpenResult | null> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) return null;
  return invoke<NativeEcsOpenResult | null>("native_open_ecs_project");
}

export async function saveNativeEcsProject(projectJson: string, suggestedName: string, grantId?: string | null, invokeOverride?: Invoke): Promise<NativeEcsSaveResult | null> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) throw new Error("الحفظ المشفر متاح فقط داخل تطبيق سطح المكتب");
  return invoke<NativeEcsSaveResult | null>("native_save_ecs_project", { grantId: grantId ?? null, suggestedName, projectJson });
}

export async function publishNativeEcsShow(showJson: string, suggestedName: string, invokeOverride?: Invoke): Promise<NativeEcsSaveResult | null> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) throw new Error("نشر العرض المشفر متاح فقط داخل تطبيق سطح المكتب");
  return invoke<NativeEcsSaveResult | null>("native_publish_ecs_show", { suggestedName, showJson });
}

export async function openNativeEcsShow(invokeOverride?: Invoke): Promise<NativeEcsShowOpenResult | null> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) return null;
  return invoke<NativeEcsShowOpenResult | null>("native_open_ecs_show");
}

export async function resetNativeRecoveryBaseline(projectJson: string, invokeOverride?: Invoke): Promise<void> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) return;
  await invoke<void>("native_recovery_reset_baseline", { projectJson });
}

export async function appendNativeRecoveryCommands(commandBatchesJson: string[], invokeOverride?: Invoke): Promise<void> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke || !commandBatchesJson.length) return;
  await invoke<void>("native_recovery_append_batches", { commandBatchesJson });
}

export async function loadNativeRecovery(invokeOverride?: Invoke): Promise<NativeRecoveryLoadResult | null> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) return null;
  return invoke<NativeRecoveryLoadResult | null>("native_recovery_load");
}

export async function clearNativeRecovery(invokeOverride?: Invoke): Promise<void> {
  const invoke = invokeOverride ?? globalInvoke();
  if (!invoke) return;
  await invoke<void>("native_recovery_clear");
}
