import type { PackageArchive, ZipEntryInfo } from "./zipReader.js";
import { normalizeZipPath } from "./zipReader.js";
import {
  materializeNativeZipEntry,
  nativeFileUrl,
  openNativeZip,
  readNativeZipText,
  releaseNativeZip,
  type NativeZipOpenResult,
} from "../desktop/bridge.js";

export class NativeZipArchive implements PackageArchive {
  readonly packageId: string;
  readonly fileName: string;
  readonly sizeBytes: number;
  private readonly entries: ZipEntryInfo[];
  private readonly byName = new Map<string, ZipEntryInfo>();
  private readonly runtimeCache = new Map<string,{url:string;nativePath:string;sizeBytes:number;mimeType:string}>();

  private constructor(opened: NativeZipOpenResult) {
    this.packageId = opened.packageId;
    this.fileName = opened.fileName;
    this.sizeBytes = opened.sizeBytes;
    this.entries = opened.entries.map(entry=>({...entry}));
    this.entries.forEach(entry=>this.byName.set(normalizeZipPath(entry.name),entry));
  }

  static async fromGrant(grantId:string){
    return new NativeZipArchive(await openNativeZip(grantId));
  }

  has(path:string){return this.byName.has(normalizeZipPath(path));}
  list(){return this.entries.slice();}

  async text(path:string){return readNativeZipText(this.packageId,normalizeZipPath(path));}

  async read(_path:string):Promise<Uint8Array>{
    // Binary payloads should stay out of the WebView in desktop mode. Import code must use runtimeUrl().
    throw new Error("Native ZIP binary entries are not copied into JavaScript memory. Use runtimeUrl().");
  }

  async runtimeUrl(path:string){
    const normalized=normalizeZipPath(path);
    const cached=this.runtimeCache.get(normalized);if(cached)return cached;
    const materialized=await materializeNativeZipEntry(this.packageId,normalized);
    const url=nativeFileUrl(materialized.nativePath);
    if(!url)throw new Error("تعذر إنشاء رابط Native للملف المستخرج.");
    const result={...materialized,url};this.runtimeCache.set(normalized,result);return result;
  }

  async release(){await releaseNativeZip(this.packageId);}
}
