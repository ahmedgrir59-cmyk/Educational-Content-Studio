import { DESKTOP_BRIDGE_PROTOCOL_VERSION } from "../core/version.js";
function tauriCore() {
    if (typeof window === "undefined")
        return null;
    return window.__TAURI__?.core ?? null;
}
function globalInvoke() {
    const candidate = tauriCore()?.invoke;
    return typeof candidate === "function" ? candidate.bind(tauriCore()) : null;
}
export function isDesktopRuntime() {
    return globalInvoke() !== null;
}
export async function probeDesktopRuntime(invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        return null;
    const info = await invoke("desktop_runtime_info");
    if (!info || info.runtime !== "tauri")
        throw new Error("Native runtime returned an invalid identity");
    if (info.bridgeProtocol !== DESKTOP_BRIDGE_PROTOCOL_VERSION) {
        throw new Error(`Desktop bridge mismatch: UI v${DESKTOP_BRIDGE_PROTOCOL_VERSION}, native v${info.bridgeProtocol}`);
    }
    return info;
}
export async function getDesktopCapabilities(invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        return null;
    return invoke("desktop_capabilities");
}
export async function pickNativeImportFile(kind, invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        return null;
    return invoke("native_pick_import_file", { kind });
}
export async function openNativeZip(grantId, invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        throw new Error("Native ZIP is available only inside the desktop runtime");
    return invoke("native_open_zip", { grantId });
}
export async function readNativeZipText(packageId, entryName, invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        throw new Error("Native ZIP is available only inside the desktop runtime");
    return invoke("native_zip_read_text", { packageId, entryName });
}
export async function materializeNativeZipEntry(packageId, entryName, invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        throw new Error("Native ZIP is available only inside the desktop runtime");
    return invoke("native_zip_materialize_entry", { packageId, entryName });
}
export async function releaseNativeZip(packageId, invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        return;
    await invoke("native_release_zip", { packageId });
}
export async function pickNativeMediaAsset(kind, invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        return null;
    return invoke("native_pick_media_asset", { kind });
}
export async function clearNativeImportCache(invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        return;
    await invoke("native_clear_import_cache");
}
export async function readNativeGrantedText(grantId, invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        throw new Error("Native file access is available only inside the desktop runtime");
    return invoke("native_read_granted_text", { grantId });
}
export function nativeFileUrl(nativePath) {
    const convert = tauriCore()?.convertFileSrc;
    if (typeof convert !== "function")
        return "";
    return convert(nativePath);
}
export async function openNativeEcsProject(invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        return null;
    return invoke("native_open_ecs_project");
}
export async function saveNativeEcsProject(projectJson, suggestedName, grantId, invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        throw new Error("الحفظ المشفر متاح فقط داخل تطبيق سطح المكتب");
    return invoke("native_save_ecs_project", { grantId: grantId ?? null, suggestedName, projectJson });
}
export async function publishNativeEcsShow(showJson, suggestedName, invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        throw new Error("نشر العرض المشفر متاح فقط داخل تطبيق سطح المكتب");
    return invoke("native_publish_ecs_show", { suggestedName, showJson });
}
export async function openNativeEcsShow(invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        return null;
    return invoke("native_open_ecs_show");
}
export async function resetNativeRecoveryBaseline(projectJson, invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        return;
    await invoke("native_recovery_reset_baseline", { projectJson });
}
export async function appendNativeRecoveryCommands(commandBatchesJson, invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke || !commandBatchesJson.length)
        return;
    await invoke("native_recovery_append_batches", { commandBatchesJson });
}
export async function loadNativeRecovery(invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        return null;
    return invoke("native_recovery_load");
}
export async function clearNativeRecovery(invokeOverride) {
    const invoke = invokeOverride ?? globalInvoke();
    if (!invoke)
        return;
    await invoke("native_recovery_clear");
}
