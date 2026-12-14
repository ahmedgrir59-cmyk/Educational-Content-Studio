export type SecurityDeviceInfo = {
  installId: string;
  deviceFingerprint: string;
  fingerprintShort: string;
};

export type SecurityStatus = {
  configured: boolean;
  sessionValid: boolean;
  debugBypass: boolean;
  onlineVerificationRequired: boolean;
  licenseId?: string;
  sessionId?: string;
  generation?: number;
  issuedAt?: number;
  expiresAt?: number;
  licenseExpiresAt?: number;
  secondsRemaining: number;
  features: string[];
};

export type SecurityActivationResult = {
  status: SecurityStatus;
  replacedPreviousDevice: boolean;
};

export type SecurityCapability =
  | "open"
  | "save"
  | "import"
  | "present"
  | "decrypt_asset"
  | "authoring"
  | "content_builder"
  | "ai";

type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;

type TauriWindow = Window & { __TAURI__?: { core?: { invoke?: Invoke } } };

function invokeFn(): Invoke | null {
  if (typeof window === "undefined") return null;
  const core = (window as TauriWindow).__TAURI__?.core;
  return typeof core?.invoke === "function" ? core.invoke.bind(core) : null;
}

function requiredInvoke(override?: Invoke): Invoke {
  const invoke = override ?? invokeFn();
  if (!invoke) throw new Error("طبقة الأمان الأصلية متاحة فقط داخل تطبيق سطح المكتب");
  return invoke;
}

export async function getSecurityStatus(invokeOverride?: Invoke): Promise<SecurityStatus> {
  return requiredInvoke(invokeOverride)<SecurityStatus>("security_status");
}

export async function getSecurityDeviceInfo(invokeOverride?: Invoke): Promise<SecurityDeviceInfo> {
  return requiredInvoke(invokeOverride)<SecurityDeviceInfo>("security_device_info");
}

export async function activateLicense(licenseCode: string, invokeOverride?: Invoke): Promise<SecurityActivationResult> {
  if (!licenseCode.trim()) throw new Error("أدخل كود الترخيص");
  return requiredInvoke(invokeOverride)<SecurityActivationResult>("security_activate", { licenseCode: licenseCode.trim() });
}

export async function startLicensedSession(invokeOverride?: Invoke): Promise<SecurityStatus> {
  return requiredInvoke(invokeOverride)<SecurityStatus>("security_start_session");
}

export async function endLicensedSession(invokeOverride?: Invoke): Promise<void> {
  await requiredInvoke(invokeOverride)<void>("security_end_session");
}

export async function forgetActivation(invokeOverride?: Invoke): Promise<void> {
  await requiredInvoke(invokeOverride)<void>("security_forget_activation");
}

export async function requireSecurityCapability(capability: SecurityCapability, invokeOverride?: Invoke): Promise<boolean> {
  return requiredInvoke(invokeOverride)<boolean>("security_require_capability", { capability });
}
