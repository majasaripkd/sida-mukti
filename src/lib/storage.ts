/**
 * Unified Storage Adapter — Abstraksi Penyimpanan Berkas Upload
 * 
 * Mendukung Mode Ganda:
 * 1. Mode LOKAL (Default Development):
 *    - Menyimpan file ke public/uploads/{folder}/
 *    - Mengembalikan relative path: /uploads/{folder}/{filename}
 * 2. Mode CLOUD (Production / Serverless):
 *    - Mengunggah file ke layanan penyimpanan cloud (Supabase Storage / Cloudinary / AWS S3)
 *    - Mengembalikan public URL yang aman dan persisten di platform serverless seperti Vercel
 * 
 * server-only: Modul ini menangani kredensial server dan operasi I/O backend.
 */

import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

export type StorageFolder = "kader" | "bidan" | "struktur" | "dokumentasi" | string;

export interface UploadOptions {
  buffer: Buffer;
  filename: string;
  folder: StorageFolder;
  contentType?: string;
}

export interface StorageAdapter {
  uploadFile(options: UploadOptions): Promise<string>;
  deleteFile(pathOrUrl: string): Promise<boolean>;
}

// ─── Helpers Sanitasi & Format ────────────────────────────────────────────────

/**
 * Menghasilkan MIME Type berdasarkan ekstensi berkas.
 */
export function getMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  switch (ext) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    default:
      return "application/octet-stream";
  }
}

/**
 * Membuat nama berkas unik dan aman untuk penyimpanan fisik maupun cloud.
 */
export function generateSafeFileName(
  originalFilename: string,
  prefix: string,
): string {
  const ext = path.extname(originalFilename).toLowerCase();
  const safeExt = ext === ".jpeg" ? ".jpg" : ext;
  const timestamp = Date.now();
  const randomSuffix = Math.random().toString(36).substring(2, 8);
  const safeBase = path
    .basename(originalFilename, ext)
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .substring(0, 30);
  return `${prefix}-${timestamp}-${safeBase}-${randomSuffix}${safeExt}`;
}

/**
 * Mengecek apakah berkas termasuk aset sistem bawaan/placeholder yang dilarang dihapus.
 */
export function isProtectedAsset(pathOrUrl: string): boolean {
  const lower = pathOrUrl.toLowerCase();
  return (
    lower.includes("placeholder") ||
    lower.includes("logo_") ||
    lower.includes("peta_") ||
    lower.includes("default")
  );
}

// ─── 1. Local Storage Adapter ─────────────────────────────────────────────────

export class LocalStorageAdapter implements StorageAdapter {
  async uploadFile({ buffer, filename, folder }: UploadOptions): Promise<string> {
    try {
      const uploadDir = path.join(process.cwd(), "public", "uploads", folder);
      await fs.mkdir(uploadDir, { recursive: true });

      const targetFilePath = path.join(uploadDir, filename);
      await fs.writeFile(targetFilePath, buffer);

      return `/uploads/${folder}/${filename}`;
    } catch (error: unknown) {
      const err = error as { code?: string; message?: string };
      if (err.code === "EROFS" || err.code === "EACCES" || err.code === "EPERM") {
        throw new Error(
          `Gagal menyimpan berkas ke penyimpanan lokal: Lingkungan hosting bersifat read-only (${err.code}). Aktifkan STORAGE_MODE="cloud" (Supabase / Cloudinary / AWS S3) pada berkas environment untuk hosting produksi serverless.`
        );
      }
      throw new Error(`Gagal menyimpan berkas ke direktori lokal: ${err.message || String(error)}`);
    }
  }

  async deleteFile(filePath: string): Promise<boolean> {
    if (!filePath || typeof filePath !== "string") {
      return false;
    }

    const normalized = filePath.trim().replace(/\\/g, "/");

    // Hanya proses jika path merujuk ke folder uploads
    if (!normalized.startsWith("/uploads/") && !normalized.startsWith("uploads/")) {
      return false;
    }

    if (isProtectedAsset(normalized)) {
      return false;
    }

    try {
      const uploadsRoot = path.resolve(process.cwd(), "public", "uploads");
      const cleanRelative = normalized.startsWith("/") ? normalized.slice(1) : normalized;
      const targetFile = path.resolve(process.cwd(), "public", cleanRelative);

      // Keamanan: pastikan target file berada strictly di dalam uploadsRoot
      if (!targetFile.startsWith(uploadsRoot + path.sep)) {
        return false;
      }

      const stat = await fs.stat(targetFile);
      if (!stat.isFile()) {
        return false;
      }

      await fs.unlink(targetFile);
      return true;
    } catch (error: unknown) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        (error as { code: string }).code === "ENOENT"
      ) {
        return false;
      }
      const err = error as { code?: string; message?: string };
      if (err.code === "EROFS" || err.code === "EACCES" || err.code === "EPERM") {
        console.warn(
          `Peringatan: Gagal menghapus berkas lokal karena sistem berkas bersifat read-only (${err.code}).`
        );
        return false;
      }
      console.warn(`[LocalStorage] Gagal menghapus file (${filePath}):`, error);
      return false;
    }
  }
}

// ─── 2. Supabase Storage Adapter ──────────────────────────────────────────────

export class SupabaseStorageAdapter implements StorageAdapter {
  private url: string;
  private key: string;
  private bucket: string;

  constructor() {
    this.url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
    this.key =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      "";
    this.bucket = process.env.SUPABASE_STORAGE_BUCKET || "uploads";

    if (!this.url || !this.key) {
      console.warn(
        "[SupabaseStorage] SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum disetel. Operasi penyimpanan cloud akan gagal jika tidak dikonfigurasi.",
      );
    }
  }

  async uploadFile({ buffer, filename, folder, contentType }: UploadOptions): Promise<string> {
    if (!this.url || !this.key) {
      throw new Error(
        "Konfigurasi Supabase Storage belum lengkap (SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY tidak ditemukan).",
      );
    }

    const mime = contentType || getMimeType(filename);
    const objectPath = `${folder}/${filename}`;
    const endpoint = `${this.url}/storage/v1/object/${this.bucket}/${objectPath}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.key}`,
        "Content-Type": mime,
        "x-upsert": "true",
      },
      body: new Uint8Array(buffer),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(
        `Gagal mengunggah file ke Supabase Storage (Status ${response.status}): ${errorText || response.statusText}`,
      );
    }

    // Mengembalikan Public URL Supabase Storage
    return `${this.url}/storage/v1/object/public/${this.bucket}/${objectPath}`;
  }

  async deleteFile(pathOrUrl: string): Promise<boolean> {
    if (!pathOrUrl || typeof pathOrUrl !== "string") return false;
    if (isProtectedAsset(pathOrUrl)) return false;
    if (!this.url || !this.key) return false;

    try {
      let objectPath = "";

      // Jika input berupa full Supabase public URL
      const publicPrefix = `${this.url}/storage/v1/object/public/${this.bucket}/`;
      if (pathOrUrl.startsWith(publicPrefix)) {
        objectPath = pathOrUrl.slice(publicPrefix.length);
      } else if (pathOrUrl.startsWith("/uploads/")) {
        objectPath = pathOrUrl.slice("/uploads/".length);
      } else if (pathOrUrl.startsWith("uploads/")) {
        objectPath = pathOrUrl.slice("uploads/".length);
      } else {
        // Ambil path setelah bucket jika cocok format URL umum
        const urlMatch = pathOrUrl.match(new RegExp(`/storage/v1/object/public/${this.bucket}/(.+)$`));
        if (urlMatch && urlMatch[1]) {
          objectPath = urlMatch[1];
        } else {
          objectPath = pathOrUrl.replace(/^\/+/, "");
        }
      }

      if (!objectPath) return false;

      const endpoint = `${this.url}/storage/v1/object/${this.bucket}`;
      const response = await fetch(endpoint, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${this.key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prefixes: [objectPath] }),
      });

      return response.ok;
    } catch (error) {
      console.warn(`[SupabaseStorage] Gagal menghapus file (${pathOrUrl}):`, error);
      return false;
    }
  }
}

// ─── 3. Cloudinary Storage Adapter ────────────────────────────────────────────

export class CloudinaryStorageAdapter implements StorageAdapter {
  private cloudName: string;
  private apiKey: string;
  private apiSecret: string;
  private baseFolder: string;

  constructor() {
    this.cloudName = process.env.CLOUDINARY_CLOUD_NAME || "";
    this.apiKey = process.env.CLOUDINARY_API_KEY || "";
    this.apiSecret = process.env.CLOUDINARY_API_SECRET || "";
    this.baseFolder = process.env.CLOUDINARY_FOLDER || "posyandu";

    if (!this.cloudName) {
      console.warn("[CloudinaryStorage] CLOUDINARY_CLOUD_NAME belum disetel.");
    }
  }

  async uploadFile({ buffer, filename, folder, contentType }: UploadOptions): Promise<string> {
    if (!this.cloudName) {
      throw new Error("Konfigurasi Cloudinary belum lengkap (CLOUDINARY_CLOUD_NAME tidak ditemukan).");
    }

    const mime = contentType || getMimeType(filename);
    const base64Data = `data:${mime};base64,${buffer.toString("base64")}`;
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const publicId = path.parse(filename).name;
    const targetFolder = `${this.baseFolder}/${folder}`;

    const formData = new URLSearchParams();
    formData.append("file", base64Data);
    formData.append("folder", targetFolder);
    formData.append("public_id", publicId);
    formData.append("timestamp", timestamp);

    if (this.apiKey && this.apiSecret) {
      const signatureString = `folder=${targetFolder}&public_id=${publicId}&timestamp=${timestamp}${this.apiSecret}`;
      const signature = crypto.createHash("sha1").update(signatureString).digest("hex");
      formData.append("api_key", this.apiKey);
      formData.append("signature", signature);
    } else if (process.env.CLOUDINARY_UPLOAD_PRESET) {
      formData.append("upload_preset", process.env.CLOUDINARY_UPLOAD_PRESET);
    }

    const endpoint = `https://api.cloudinary.com/v1_1/${this.cloudName}/image/upload`;
    const response = await fetch(endpoint, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(
        `Gagal mengunggah file ke Cloudinary (Status ${response.status}): ${errorText || response.statusText}`,
      );
    }

    const result = (await response.json()) as { secure_url?: string; url?: string };
    const url = result.secure_url || result.url;
    if (!url) {
      throw new Error("Cloudinary tidak mengembalikan URL berkas yang valid.");
    }
    return url;
  }

  async deleteFile(pathOrUrl: string): Promise<boolean> {
    if (!pathOrUrl || typeof pathOrUrl !== "string") return false;
    if (isProtectedAsset(pathOrUrl)) return false;
    if (!this.cloudName || !this.apiKey || !this.apiSecret) return false;

    try {
      // Ekstrak public_id dari Cloudinary URL
      const match = pathOrUrl.match(/\/upload\/(?:v\d+\/)?(.+?)\.[a-zA-Z0-9]+$/);
      const publicId = match ? match[1] : null;
      if (!publicId) return false;

      const timestamp = Math.floor(Date.now() / 1000).toString();
      const signatureString = `public_id=${publicId}&timestamp=${timestamp}${this.apiSecret}`;
      const signature = crypto.createHash("sha1").update(signatureString).digest("hex");

      const formData = new URLSearchParams();
      formData.append("public_id", publicId);
      formData.append("timestamp", timestamp);
      formData.append("api_key", this.apiKey);
      formData.append("signature", signature);

      const endpoint = `https://api.cloudinary.com/v1_1/${this.cloudName}/image/destroy`;
      const response = await fetch(endpoint, {
        method: "POST",
        body: formData,
      });

      return response.ok;
    } catch (error) {
      console.warn(`[CloudinaryStorage] Gagal menghapus file (${pathOrUrl}):`, error);
      return false;
    }
  }
}

// ─── 4. AWS S3 / S3-Compatible Storage Adapter (SigV4) ─────────────────────────

export class S3StorageAdapter implements StorageAdapter {
  private bucket: string;
  private region: string;
  private accessKey: string;
  private secretKey: string;
  private endpointUrl?: string;

  constructor() {
    this.bucket = process.env.AWS_S3_BUCKET || process.env.S3_BUCKET || "";
    this.region = process.env.AWS_REGION || process.env.S3_REGION || "ap-southeast-1";
    this.accessKey = process.env.AWS_ACCESS_KEY_ID || process.env.S3_ACCESS_KEY_ID || "";
    this.secretKey = process.env.AWS_SECRET_ACCESS_KEY || process.env.S3_SECRET_ACCESS_KEY || "";
    this.endpointUrl = process.env.AWS_S3_ENDPOINT || process.env.S3_ENDPOINT;

    if (!this.bucket) {
      console.warn("[S3Storage] AWS_S3_BUCKET / S3_BUCKET belum disetel.");
    }
  }

  private getHost(): string {
    if (this.endpointUrl) {
      return new URL(this.endpointUrl).host;
    }
    return `${this.bucket}.s3.${this.region}.amazonaws.com`;
  }

  private sign(key: Buffer | string, msg: string): Buffer {
    return crypto.createHmac("sha256", key).update(msg).digest();
  }

  private getSignatureKey(key: string, dateStamp: string, regionName: string, serviceName: string): Buffer {
    const kDate = this.sign(`AWS4${key}`, dateStamp);
    const kRegion = this.sign(kDate, regionName);
    const kService = this.sign(kRegion, serviceName);
    return this.sign(kService, "aws4_request");
  }

  async uploadFile({ buffer, filename, folder, contentType }: UploadOptions): Promise<string> {
    if (!this.bucket || !this.accessKey || !this.secretKey) {
      throw new Error("Konfigurasi AWS S3 belum lengkap.");
    }

    const mime = contentType || getMimeType(filename);
    const objectKey = `${folder}/${filename}`;
    const host = this.getHost();
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.substring(0, 8);
    const payloadHash = crypto.createHash("sha256").update(buffer).digest("hex");

    const canonicalUri = `/${objectKey}`;
    const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
    const canonicalRequest = `PUT\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

    const credentialScope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${crypto.createHash("sha256").update(canonicalRequest).digest("hex")}`;
    const signingKey = this.getSignatureKey(this.secretKey, dateStamp, this.region, "s3");
    const signature = crypto.createHmac("sha256", signingKey).update(stringToSign).digest("hex");

    const authorizationHeader = `AWS4-HMAC-SHA256 Credential=${this.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const protocol = this.endpointUrl?.startsWith("http://") ? "http" : "https";
    const requestUrl = `${protocol}://${host}${canonicalUri}`;

    const response = await fetch(requestUrl, {
      method: "PUT",
      headers: {
        Host: host,
        "Content-Type": mime,
        "x-amz-date": amzDate,
        "x-amz-content-sha256": payloadHash,
        Authorization: authorizationHeader,
      },
      body: new Uint8Array(buffer),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(`Gagal mengunggah file ke S3 (Status ${response.status}): ${errorText || response.statusText}`);
    }

    return requestUrl;
  }

  async deleteFile(pathOrUrl: string): Promise<boolean> {
    if (!pathOrUrl || typeof pathOrUrl !== "string") return false;
    if (isProtectedAsset(pathOrUrl)) return false;
    if (!this.bucket || !this.accessKey || !this.secretKey) return false;

    try {
      const url = new URL(pathOrUrl);
      const objectKey = url.pathname.replace(/^\/+/, "");
      if (!objectKey) return false;

      const host = this.getHost();
      const now = new Date();
      const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
      const dateStamp = amzDate.substring(0, 8);
      const payloadHash = crypto.createHash("sha256").update("").digest("hex");

      const canonicalUri = `/${objectKey}`;
      const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
      const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
      const canonicalRequest = `DELETE\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

      const credentialScope = `${dateStamp}/${this.region}/s3/aws4_request`;
      const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${crypto.createHash("sha256").update(canonicalRequest).digest("hex")}`;
      const signingKey = this.getSignatureKey(this.secretKey, dateStamp, this.region, "s3");
      const signature = crypto.createHmac("sha256", signingKey).update(stringToSign).digest("hex");

      const authorizationHeader = `AWS4-HMAC-SHA256 Credential=${this.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

      const protocol = this.endpointUrl?.startsWith("http://") ? "http" : "https";
      const requestUrl = `${protocol}://${host}${canonicalUri}`;

      const response = await fetch(requestUrl, {
        method: "DELETE",
        headers: {
          Host: host,
          "x-amz-date": amzDate,
          "x-amz-content-sha256": payloadHash,
          Authorization: authorizationHeader,
        },
      });

      return response.ok;
    } catch (error) {
      console.warn(`[S3Storage] Gagal menghapus file (${pathOrUrl}):`, error);
      return false;
    }
  }
}

// ─── Storage Factory & Unified API ────────────────────────────────────────────

export type StorageMode = "local" | "cloud";
export type StorageProvider = "supabase" | "cloudinary" | "s3";

/**
 * Mendapatkan mode penyimpanan aktif berdasarkan environment variable.
 * Default: 'local' (ramah development lokal)
 */
export function getStorageMode(): StorageMode {
  const mode = process.env.STORAGE_MODE?.toLowerCase();
  if (mode === "cloud") return "cloud";
  return "local";
}

/**
 * Mendapatkan adapter penyimpanan yang aktif sesuai environment variable.
 */
export function getStorageAdapter(): StorageAdapter {
  const mode = getStorageMode();

  if (mode === "cloud") {
    const provider = (process.env.STORAGE_PROVIDER || "").toLowerCase();

    if (provider === "cloudinary" || process.env.CLOUDINARY_CLOUD_NAME) {
      return new CloudinaryStorageAdapter();
    }

    if (provider === "s3" || process.env.AWS_S3_BUCKET || process.env.S3_BUCKET) {
      return new S3StorageAdapter();
    }

    // Default provider untuk mode cloud: Supabase Storage
    return new SupabaseStorageAdapter();
  }

  return new LocalStorageAdapter();
}

export interface SaveUploadedFileOptions {
  buffer: Buffer;
  originalFilename: string;
  folder: StorageFolder;
  prefix?: string;
  customFilename?: string;
  contentType?: string;
}

/**
 * Fungsi terpadu untuk menyimpan berkas unggahan:
 * - Menentukan penamaan berkas yang aman dan unik
 * - Menyalurkan penyimpanan ke adapter aktif (Lokal vs Cloud)
 * - Mengembalikan path URL publik yang siap disimpan ke database
 */
export async function saveUploadedFile(options: SaveUploadedFileOptions): Promise<string> {
  const { buffer, originalFilename, folder, prefix = folder, customFilename, contentType } = options;

  const filename = customFilename || generateSafeFileName(originalFilename, prefix);
  const adapter = getStorageAdapter();

  return adapter.uploadFile({
    buffer,
    filename,
    folder,
    contentType,
  });
}

/**
 * Fungsi terpadu untuk menghapus berkas unggahan dari storage aktif:
 * - Mendukung path lokal (/uploads/...) maupun remote Cloud URL (Supabase/S3/Cloudinary)
 * - Mencegah directory traversal dan melindungi aset default sistem
 */
export async function deleteUploadedFileFromStorage(pathOrUrl?: string | null): Promise<boolean> {
  if (!pathOrUrl || typeof pathOrUrl !== "string") {
    return false;
  }

  const normalized = pathOrUrl.trim().replace(/\\/g, "/");

  // Jika URL mengarah ke cloud (http:// atau https://)
  if (normalized.startsWith("http://") || normalized.startsWith("https://")) {
    if (isProtectedAsset(normalized)) {
      return false;
    }
    const adapter = getStorageAdapter();
    return adapter.deleteFile(normalized);
  }

  // Jika path merujuk ke folder lokal uploads
  if (normalized.startsWith("/uploads/") || normalized.startsWith("uploads/")) {
    const localAdapter = new LocalStorageAdapter();
    return localAdapter.deleteFile(normalized);
  }

  // Bukan path/URL upload valid
  return false;
}
