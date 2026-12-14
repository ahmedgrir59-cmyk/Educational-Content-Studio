import { ZipArchive } from "./zipReader.js";
function xmlEntityDecode(value) {
    return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}
function decodeXmlText(value) {
    const paragraphs = [...value.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/gi)];
    const lines = paragraphs.map(match => {
        const body = match[1], isList = /<w:numPr\b/i.test(body), texts = [...body.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/gi)].map(m => xmlEntityDecode(m[1])).join("");
        return texts.trim() ? `${isList ? "- " : ""}${texts.trim()}` : "";
    });
    return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
export async function extractDocxText(buffer, fileName = "document.docx") {
    const zip = ZipArchive.fromArrayBuffer(buffer);
    if (!zip.has("word/document.xml"))
        throw new Error("ملف Word غير صالح: word/document.xml غير موجود.");
    const parts = ["word/document.xml", ...zip.list().map(e => e.name).filter(name => /^word\/(?:header|footer)\d+\.xml$/i.test(name))];
    const texts = [];
    for (const part of parts) {
        try {
            const text = decodeXmlText(await zip.text(part));
            if (text)
                texts.push(text);
        }
        catch { /* main body remains usable */ }
    }
    const text = texts.join("\n\n").trim();
    if (!text)
        throw new Error("لم يتم العثور على نص قابل للقراءة داخل ملف Word.");
    return { kind: "docx", fileName, text, warnings: [], confidence: 96 };
}
function extractSimplePdfStrings(raw) {
    const strings = [];
    const literal = /\((?:\\.|[^\\)])*\)\s*Tj/g;
    for (const match of raw.matchAll(literal)) {
        const value = match[0].replace(/\s*Tj$/, "").slice(1, -1).replace(/\\([()\\])/g, "$1").replace(/\\n/g, "\n").replace(/\\r/g, "\n");
        if (/[\p{L}\p{N}]/u.test(value))
            strings.push(value);
    }
    return strings.join("\n").trim();
}
export async function extractSourceDocument(file) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".docx"))
        return extractDocxText(await file.arrayBuffer(), file.name);
    if (lower.endsWith(".txt") || lower.endsWith(".md") || file.type.startsWith("text/")) {
        const text = await file.text();
        return { kind: lower.endsWith(".md") ? "markdown" : "text", fileName: file.name, text, warnings: [], confidence: 100 };
    }
    if (lower.endsWith(".pdf") || file.type === "application/pdf") {
        const bytes = new Uint8Array(await file.arrayBuffer()), raw = new TextDecoder("latin1").decode(bytes), text = extractSimplePdfStrings(raw);
        if (text.length >= 80)
            return { kind: "pdf", fileName: file.name, text, warnings: ["تم استخدام استخراج PDF محلي مبسط. راجع الـBlueprint لأن بعض الخطوط المضمّنة قد لا تُستخرج بدقة."], confidence: 58 };
        throw new Error("تعذر استخراج نص موثوق من هذا PDF محليًا. استخدم Word/TXT أو الصق النص؛ دعم PDF المتقدم يحتاج محرك PDF Native مخصص.");
    }
    throw new Error("الملف غير مدعوم هنا. استخدم DOCX أو PDF أو TXT/MD.");
}
