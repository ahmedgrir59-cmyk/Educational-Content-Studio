import { getDesktopCapabilities, isDesktopRuntime } from "./bridge.js";
import { activateLicense, getSecurityDeviceInfo, getSecurityStatus, startLicensedSession } from "./security.js";
const WATCHDOG_INTERVAL_MS = 10_000;
let watchdogId = 0;
let handlersInstalled = false;
let sessionWaiter = null;
function waiter() {
    if (sessionWaiter)
        return sessionWaiter;
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    sessionWaiter = { promise, resolve };
    return sessionWaiter;
}
function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
}
function gateElement() {
    let el = document.querySelector("#ecs-security-gate");
    if (el)
        return el;
    el = document.createElement("div");
    el.id = "ecs-security-gate";
    el.className = "security-gate hidden";
    document.body.appendChild(el);
    return el;
}
function renderGate(message, options = {}) {
    const gate = gateElement();
    gate.classList.remove("hidden");
    gate.setAttribute("aria-hidden", "false");
    gate.innerHTML = `<div class="security-card" dir="rtl">
    <div class="security-mark">◆</div>
    <h1>استوديو الدرس</h1>
    <p class="security-lead">يلزم التحقق من الترخيص عبر الإنترنت عند تشغيل البرنامج. بعد نجاح التحقق يعمل البرنامج محليًا أثناء الجلسة.</p>
    <div class="security-message">${escapeHtml(message)}</div>
    ${options.device ? `<div class="security-device"><span>معرّف الجهاز</span><b>${escapeHtml(options.device)}</b></div>` : ""}
    ${options.allowCode ? `<label class="security-code"><span>كود الترخيص</span><input id="ecs-license-code" autocomplete="off" spellcheck="false" placeholder="أدخل كود الترخيص" /></label><button id="ecs-activate-license" class="security-primary">تفعيل هذا الجهاز</button>` : ""}
    <button id="ecs-security-retry" class="security-secondary" ${options.busy ? "disabled" : ""}>${options.busy ? "جاري التحقق…" : "إعادة التحقق"}</button>
    <small>لا يتم إرسال مشاريعك أو صورك أو ملفات الدروس إلى خدمة الترخيص.</small>
  </div>`;
}
function stopWatchdog() {
    if (watchdogId)
        window.clearInterval(watchdogId);
    watchdogId = 0;
}
function hardLock(status, message = "انتهت جلسة الترخيص. أعد الاتصال بالإنترنت للتحقق قبل متابعة العمل.") {
    stopWatchdog();
    document.documentElement.dataset.licenseSession = "locked";
    document.documentElement.removeAttribute("data-license-generation");
    renderGate(message, { allowCode: true });
    window.dispatchEvent(new CustomEvent("ecs:security-lock", { detail: status ?? null }));
}
function startWatchdog() {
    stopWatchdog();
    watchdogId = window.setInterval(async () => {
        try {
            const status = await getSecurityStatus();
            if (!status.sessionValid || status.secondsRemaining <= 0)
                hardLock(status);
            else
                window.dispatchEvent(new CustomEvent("ecs:security-tick", { detail: status }));
        }
        catch {
            // Native status is local. A failure here means the trusted core cannot
            // prove the session, so fail closed instead of keeping the editor alive.
            hardLock(undefined, "تعذر التحقق من حالة جلسة الترخيص داخل المحرك الآمن.");
        }
    }, WATCHDOG_INTERVAL_MS);
}
function hideGate(status) {
    const gate = gateElement();
    gate.classList.add("hidden");
    gate.setAttribute("aria-hidden", "true");
    document.documentElement.dataset.licenseSession = status.debugBypass ? "debug" : "valid";
    document.documentElement.dataset.licenseGeneration = String(status.generation ?? 0);
    window.dispatchEvent(new CustomEvent("ecs:security-session", { detail: status }));
    startWatchdog();
    waiter().resolve(status);
}
async function tryStart() {
    renderGate("جاري الاتصال بخدمة الترخيص…", { busy: true });
    try {
        const status = await startLicensedSession();
        if (status.sessionValid) {
            hideGate(status);
            return;
        }
        renderGate("لم يتم إصدار جلسة صالحة لهذا الجهاز.", { allowCode: true });
    }
    catch (error) {
        let device = "";
        try {
            device = (await getSecurityDeviceInfo()).fingerprintShort;
        }
        catch { }
        renderGate(error instanceof Error ? error.message : String(error), { device, allowCode: true });
    }
}
async function activateFromGate() {
    const input = document.querySelector("#ecs-license-code");
    const code = input?.value.trim() ?? "";
    if (!code) {
        input?.focus();
        return;
    }
    renderGate("جاري التحقق من الكود وربط الجهاز…", { busy: true });
    try {
        const result = await activateLicense(code);
        if (!result.status.sessionValid)
            throw new Error("تم قبول الكود لكن لم تصدر Session صالحة");
        hideGate(result.status);
    }
    catch (error) {
        let device = "";
        try {
            device = (await getSecurityDeviceInfo()).fingerprintShort;
        }
        catch { }
        renderGate(error instanceof Error ? error.message : String(error), { device, allowCode: true });
    }
}
function installHandlers() {
    if (handlersInstalled)
        return;
    handlersInstalled = true;
    document.addEventListener("click", (event) => {
        const target = event.target;
        if (target?.id === "ecs-security-retry")
            void tryStart();
        if (target?.id === "ecs-activate-license")
            void activateFromGate();
    });
}
/**
 * Desktop bootstrap gate. In a commercial desktop build this promise resolves
 * only after the trusted Rust core reports a valid session. The editor must
 * not render or attach authoring handlers before this resolves.
 */
export async function initializeDesktopSecurityGate() {
    if (!isDesktopRuntime())
        return null;
    const capabilities = await getDesktopCapabilities();
    if (!capabilities?.licensing || !capabilities.sessionEntitlements)
        return null;
    installHandlers();
    const current = await getSecurityStatus();
    if (current.sessionValid) {
        hideGate(current);
        return current;
    }
    if (!capabilities.licensingConfigured && !current.debugBypass) {
        let device = "";
        try {
            device = (await getSecurityDeviceInfo()).fingerprintShort;
        }
        catch { }
        renderGate("نسخة سطح المكتب الحالية لم تُربط بعد بخدمة الترخيص الإنتاجية. يتم ضبط عنوان الخدمة والمفتاح العام وقت بناء النسخة التجارية.", { device });
    }
    else {
        void tryStart();
    }
    return waiter().promise;
}
export function lockDesktopSecurityUi(message) {
    if (!isDesktopRuntime())
        return;
    hardLock(undefined, message);
}
