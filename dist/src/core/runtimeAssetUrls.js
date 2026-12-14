/** Browser-preview-only Blob URL registry. These URLs are transient and are never project payload. */
const owned = new Map();
function canUseObjectUrls() { return typeof URL !== "undefined" && typeof URL.createObjectURL === "function" && typeof URL.revokeObjectURL === "function"; }
export function createTransientAssetUrl(assetId, source) {
    if (!canUseObjectUrls())
        return undefined;
    const previous = owned.get(assetId);
    if (previous)
        URL.revokeObjectURL(previous);
    const url = URL.createObjectURL(source);
    owned.set(assetId, url);
    return url;
}
export function createTransientAssetUrlFromBytes(assetId, bytes, mimeType) {
    if (!canUseObjectUrls())
        return undefined;
    const copy = Uint8Array.from(bytes);
    return createTransientAssetUrl(assetId, new Blob([copy.buffer], { type: mimeType || "application/octet-stream" }));
}
export function createTransientAssetUrlFromDataUrl(assetId, dataUrl) {
    if (!canUseObjectUrls() || !dataUrl.startsWith("data:"))
        return undefined;
    try {
        const comma = dataUrl.indexOf(",");
        if (comma < 0)
            return undefined;
        const head = dataUrl.slice(5, comma), payload = dataUrl.slice(comma + 1), base64 = /;base64/i.test(head), mime = (head.split(";")[0] || "application/octet-stream");
        const raw = base64 ? atob(payload) : decodeURIComponent(payload);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++)
            bytes[i] = raw.charCodeAt(i) & 255;
        return createTransientAssetUrl(assetId, new Blob([bytes.buffer], { type: mime }));
    }
    catch {
        return undefined;
    }
}
export function ownedTransientAssetUrl(assetId) { return owned.get(assetId); }
export function pruneTransientAssetUrls(validIds) { for (const [id, url] of owned)
    if (!validIds.has(id)) {
        URL.revokeObjectURL(url);
        owned.delete(id);
    } }
export function clearTransientAssetUrls() { for (const url of owned.values())
    URL.revokeObjectURL(url); owned.clear(); }
