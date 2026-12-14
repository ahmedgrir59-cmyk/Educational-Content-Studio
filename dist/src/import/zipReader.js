const u16 = (view, offset) => view.getUint16(offset, true);
const u32 = (view, offset) => view.getUint32(offset, true);
const decoder = new TextDecoder("utf-8");
const MAX_BROWSER_ZIP_BYTES = 192 * 1024 * 1024;
const MAX_BROWSER_ZIP_ENTRIES = 12_000;
const MAX_BROWSER_UNCOMPRESSED_BYTES = 512 * 1024 * 1024;
const MAX_BROWSER_ENTRY_BYTES = 64 * 1024 * 1024;
const MAX_COMPRESSION_RATIO = 200;
const fatalUtf8 = new TextDecoder("utf-8", { fatal: true });
function decodeEntryName(bytes, flags) {
    const flagged = (flags & 0x0800) !== 0;
    if (flagged) {
        try {
            return { name: fatalUtf8.decode(bytes), encoding: "utf8" };
        }
        catch {
            return { name: decoder.decode(bytes), encoding: "fallback" };
        }
    }
    if (bytes.every(b => b < 0x80))
        return { name: decoder.decode(bytes), encoding: "ascii" };
    // A lot of Windows ZIP creators write UTF-8 names without setting bit 11. Prefer valid UTF-8 before legacy fallback.
    try {
        return { name: fatalUtf8.decode(bytes), encoding: "utf8-unflagged" };
    }
    catch { }
    // Browser TextDecoder has no portable CP437 label. latin1 preserves bytes deterministically instead of corrupting the archive index.
    return { name: new TextDecoder("windows-1252").decode(bytes), encoding: "fallback" };
}
function unsafeArchivePath(path) {
    const raw = path.replace(/\\/g, "/");
    if (!raw || raw.includes("\0") || raw.startsWith("/") || /^[A-Za-z]:\//.test(raw))
        return true;
    return raw.split("/").some(part => part === "..");
}
function findEocd(bytes) {
    const min = Math.max(0, bytes.length - 0xffff - 22);
    for (let i = bytes.length - 22; i >= min; i--) {
        if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06)
            return i;
    }
    throw new Error("ملف ZIP غير صالح: لم يتم العثور على End Of Central Directory.");
}
async function inflateRaw(data) {
    if (typeof DecompressionStream === "undefined")
        throw new Error("المتصفح الحالي لا يدعم فك ضغط ZIP Deflate. استخدم Chrome/Edge حديث.");
    const StreamCtor = DecompressionStream;
    const stream = new Blob([data]).stream().pipeThrough(new StreamCtor("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}
export class ZipArchive {
    bytes;
    view;
    entries;
    byName = new Map();
    constructor(buffer, entries) {
        this.bytes = new Uint8Array(buffer);
        this.view = new DataView(buffer);
        this.entries = entries;
        entries.forEach(entry => this.byName.set(normalizeZipPath(entry.name), entry));
    }
    static fromArrayBuffer(buffer) {
        if (buffer.byteLength > MAX_BROWSER_ZIP_BYTES)
            throw new Error("ZIP أكبر من الحد المستقر لنسخة المتصفح (192MB). استخدم Desktop للملفات الكبيرة.");
        const bytes = new Uint8Array(buffer), view = new DataView(buffer), eocd = findEocd(bytes);
        const total = u16(view, eocd + 10), centralOffset = u32(view, eocd + 16);
        if (total > MAX_BROWSER_ZIP_ENTRIES)
            throw new Error(`ZIP يحتوي أكثر من ${MAX_BROWSER_ZIP_ENTRIES} entry وهو فوق الحد الآمن للمتصفح.`);
        if (total === 0xffff || centralOffset === 0xffffffff)
            throw new Error("ZIP64 غير مدعوم في نسخة المتصفح الحالية. أعد ضغط المشروع كـ ZIP عادي أو استخدم نسخة Desktop لاحقًا.");
        if (centralOffset < 0 || centralOffset >= buffer.byteLength)
            throw new Error("ملف ZIP غير صالح: Central Directory خارج حدود الملف.");
        const entries = [];
        let cursor = centralOffset, totalUncompressed = 0;
        const normalizedNames = new Set();
        for (let i = 0; i < total; i++) {
            if (cursor < 0 || cursor + 46 > buffer.byteLength)
                throw new Error("ملف ZIP غير صالح: Central Directory entry خارج حدود الملف.");
            if (u32(view, cursor) !== 0x02014b50)
                throw new Error("ملف ZIP غير صالح: Central Directory تالف.");
            const flags = u16(view, cursor + 8), compressionMethod = u16(view, cursor + 10), compressedSize = u32(view, cursor + 20), uncompressedSize = u32(view, cursor + 24);
            const nameLength = u16(view, cursor + 28), extraLength = u16(view, cursor + 30), commentLength = u16(view, cursor + 32), localHeaderOffset = u32(view, cursor + 42);
            if (cursor + 46 + nameLength + extraLength + commentLength > buffer.byteLength)
                throw new Error("ملف ZIP غير صالح: Central Directory entry غير مكتمل.");
            const decoded = decodeEntryName(bytes.slice(cursor + 46, cursor + 46 + nameLength), flags);
            if (unsafeArchivePath(decoded.name))
                throw new Error(`مسار غير آمن داخل ZIP: ${decoded.name}`);
            const normalized = normalizeZipPath(decoded.name);
            if (normalizedNames.has(normalized))
                throw new Error(`ZIP يحتوي مسارين متعارضين بعد التطبيع: ${normalized}`);
            normalizedNames.add(normalized);
            if ((flags & 1) !== 0) { /* indexed for diagnostics; read() returns a clearer error */ }
            const isDirectory = normalized.endsWith("/");
            if (!isDirectory) {
                if (uncompressedSize > MAX_BROWSER_ENTRY_BYTES)
                    throw new Error(`ملف داخل ZIP أكبر من الحد الآمن للمتصفح: ${normalized}`);
                totalUncompressed += uncompressedSize;
                if (totalUncompressed > MAX_BROWSER_UNCOMPRESSED_BYTES)
                    throw new Error("إجمالي الحجم بعد فك ZIP يتجاوز 512MB وهو فوق حد Web Preview المستقر.");
                const ratio = uncompressedSize / Math.max(1, compressedSize);
                if (uncompressedSize > 8 * 1024 * 1024 && ratio > MAX_COMPRESSION_RATIO)
                    throw new Error(`تم رفض ZIP بسبب نسبة ضغط غير طبيعية: ${normalized}`);
            }
            entries.push({ name: normalized, compressedSize, uncompressedSize, compressionMethod, flags, localHeaderOffset, isDirectory, nameEncoding: decoded.encoding });
            cursor += 46 + nameLength + extraLength + commentLength;
        }
        return new ZipArchive(buffer, entries);
    }
    has(path) { return this.byName.has(normalizeZipPath(path)); }
    list() { return this.entries.slice(); }
    async read(path) {
        const entry = this.byName.get(normalizeZipPath(path));
        if (!entry)
            throw new Error(`ملف غير موجود داخل ZIP: ${path}`);
        if (entry.isDirectory)
            return new Uint8Array();
        if ((entry.flags & 1) !== 0)
            throw new Error(`الملف مشفّر داخل ZIP ولا يمكن قراءته: ${path}`);
        if (entry.uncompressedSize > MAX_BROWSER_ENTRY_BYTES)
            throw new Error(`ملف كبير جدًا داخل ZIP لنسخة المتصفح الحالية: ${path}`);
        const offset = entry.localHeaderOffset;
        if (offset < 0 || offset + 30 > this.bytes.length)
            throw new Error(`Local Header خارج حدود ZIP: ${path}`);
        if (u32(this.view, offset) !== 0x04034b50)
            throw new Error(`Local Header تالف: ${path}`);
        const nameLength = u16(this.view, offset + 26), extraLength = u16(this.view, offset + 28), start = offset + 30 + nameLength + extraLength, end = start + entry.compressedSize;
        if (start < 0 || end > this.bytes.length)
            throw new Error(`بيانات الملف خارج حدود ZIP: ${path}`);
        const compressed = this.bytes.slice(start, end);
        let output;
        if (entry.compressionMethod === 0)
            output = compressed;
        else if (entry.compressionMethod === 8)
            output = await inflateRaw(compressed);
        else
            throw new Error(`طريقة ضغط غير مدعومة (${entry.compressionMethod}) للملف: ${path}`);
        if (output.byteLength !== entry.uncompressedSize)
            throw new Error(`حجم الملف بعد فك الضغط لا يطابق Central Directory: ${path}`);
        if (output.byteLength > MAX_BROWSER_ENTRY_BYTES)
            throw new Error(`الملف بعد فك الضغط تجاوز الحد الآمن: ${path}`);
        return output;
    }
    async text(path) { return decoder.decode(await this.read(path)); }
}
export function normalizeZipPath(path) {
    const parts = [];
    for (const part of path.replace(/\\/g, "/").split("/")) {
        if (!part || part === ".")
            continue;
        if (part === "..") {
            parts.pop();
            continue;
        }
        parts.push(part);
    }
    return parts.join("/") + (path.endsWith("/") ? "/" : "");
}
export function dirname(path) { const p = normalizeZipPath(path).replace(/\/$/, ""); const i = p.lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i); }
export function basename(path) { const p = normalizeZipPath(path).replace(/\/$/, ""); const i = p.lastIndexOf("/"); return i < 0 ? p : p.slice(i + 1); }
export function resolveZipPath(baseFile, relative) {
    const value = relative.split(/[?#]/, 1)[0];
    if (/^data:|^https?:|^blob:/i.test(value))
        return value;
    const base = dirname(baseFile);
    return normalizeZipPath(`${base}/${decodeURIComponent(value)}`);
}
