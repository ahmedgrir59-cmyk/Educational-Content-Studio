function invokeFn() {
    if (typeof window === "undefined")
        return null;
    const core = window.__TAURI__?.core;
    return typeof core?.invoke === "function" ? core.invoke.bind(core) : null;
}
function requiredInvoke(override) {
    const invoke = override ?? invokeFn();
    if (!invoke)
        throw new Error("طبقة الأمان الأصلية متاحة فقط داخل تطبيق سطح المكتب");
    return invoke;
}
export async function getSecurityStatus(invokeOverride) {
    return requiredInvoke(invokeOverride)("security_status");
}
export async function getSecurityDeviceInfo(invokeOverride) {
    return requiredInvoke(invokeOverride)("security_device_info");
}
export async function activateLicense(licenseCode, invokeOverride) {
    if (!licenseCode.trim())
        throw new Error("أدخل كود الترخيص");
    return requiredInvoke(invokeOverride)("security_activate", { licenseCode: licenseCode.trim() });
}
export async function startLicensedSession(invokeOverride) {
    return requiredInvoke(invokeOverride)("security_start_session");
}
export async function endLicensedSession(invokeOverride) {
    await requiredInvoke(invokeOverride)("security_end_session");
}
export async function forgetActivation(invokeOverride) {
    await requiredInvoke(invokeOverride)("security_forget_activation");
}
export async function requireSecurityCapability(capability, invokeOverride) {
    return requiredInvoke(invokeOverride)("security_require_capability", { capability });
}
