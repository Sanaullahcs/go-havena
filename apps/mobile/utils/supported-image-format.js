/**
 * Formats accepted by Laravel's `image` validation rule
 * (jpg, jpeg, png, gif, bmp, svg, webp) — used by listings/upload-image.
 */
export const SUPPORTED_UPLOAD_IMAGE_EXTENSIONS = Object.freeze([
  "jpg",
  "jpeg",
  "png",
  "gif",
  "bmp",
  "svg",
  "webp",
]);

const SUPPORTED_EXTENSIONS = new Set(SUPPORTED_UPLOAD_IMAGE_EXTENSIONS);

const SUPPORTED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/pjpeg",
  "image/png",
  "image/gif",
  "image/bmp",
  "image/x-ms-bmp",
  "image/x-windows-bmp",
  "image/svg+xml",
  "image/webp",
]);

const UNSUPPORTED_EXTENSIONS = new Set([
  "heic",
  "heif",
  "hif",
  "tif",
  "tiff",
  "avif",
  "ico",
  "jxl",
  "jp2",
  "j2k",
  "raw",
  "cr2",
  "nef",
  "orf",
  "arw",
  "dng",
  "pdf",
]);

function extensionFromName(value) {
  const base = String(value ?? "")
    .split("?")[0]
    .split("#")[0]
    .split("/")
    .pop();
  if (!base || !base.includes(".")) return null;
  const ext = base.split(".").pop()?.toLowerCase();
  return ext || null;
}

function mimeFromAsset(asset) {
  const candidates = [asset?.mimeType, asset?.type];
  for (const value of candidates) {
    const mime = String(value ?? "")
      .toLowerCase()
      .trim();
    if (mime.includes("/")) return mime;
  }
  return "";
}

/**
 * Classify image bytes (first ~32+) into a format family.
 * @param {Uint8Array | ArrayLike<number>} bytes
 * @returns {"jpeg"|"png"|"gif"|"bmp"|"webp"|"svg"|"heic"|"tiff"|"avif"|"unknown"}
 */
export function detectImageFormatFromBytes(bytes) {
  if (!bytes || bytes.length < 12) return "unknown";
  const b = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);

  // JPEG
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  // PNG
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  // GIF
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "gif";
  // BMP
  if (b[0] === 0x42 && b[1] === 0x4d) return "bmp";
  // TIFF
  if (
    (b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0x00) ||
    (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0x00 && b[3] === 0x2a)
  ) {
    return "tiff";
  }
  // WEBP: RIFF....WEBP
  if (
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  ) {
    return "webp";
  }
  // ISO BMFF (HEIC/HEIF/AVIF): ....ftyp....
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
    if (
      brand === "heic" ||
      brand === "heif" ||
      brand === "mif1" ||
      brand === "msf1" ||
      brand === "hevx" ||
      brand === "hevc"
    ) {
      return "heic";
    }
    if (brand === "avif" || brand === "avis") return "avif";
  }

  // SVG (text)
  const head = String.fromCharCode(...b.slice(0, Math.min(b.length, 64)))
    .replace(/^\uFEFF/, "")
    .trimStart()
    .toLowerCase();
  if (head.startsWith("<svg") || head.startsWith("<?xml")) return "svg";

  return "unknown";
}

const SUPPORTED_BYTE_FORMATS = new Set([
  "jpeg",
  "png",
  "gif",
  "bmp",
  "webp",
  "svg",
]);

/**
 * Whether a picker/document asset matches backend-supported image formats.
 * Sync check from mime / filename / uri extension.
 * @param {{ uri?: string, mimeType?: string, fileName?: string, name?: string, type?: string }} asset
 */
export function isSupportedUploadImage(asset) {
  if (!asset?.uri) return false;

  const mime = mimeFromAsset(asset);

  if (mime && SUPPORTED_MIME_TYPES.has(mime)) {
    // Still reject when the file name clearly says otherwise (spoofed mime).
    const ext =
      extensionFromName(asset.fileName) ||
      extensionFromName(asset.name) ||
      extensionFromName(asset.uri);
    if (ext && UNSUPPORTED_EXTENSIONS.has(ext)) return false;
    return true;
  }

  // Explicit unsupported image/* (e.g. HEIC/HEIF/TIFF/AVIF) — reject immediately.
  if (mime.startsWith("image/") && !SUPPORTED_MIME_TYPES.has(mime)) {
    return false;
  }

  if (mime && mime !== "application/octet-stream" && !mime.startsWith("image/")) {
    return false;
  }

  const ext =
    extensionFromName(asset.fileName) ||
    extensionFromName(asset.name) ||
    extensionFromName(asset.uri);

  if (ext) {
    if (UNSUPPORTED_EXTENSIONS.has(ext)) return false;
    return SUPPORTED_EXTENSIONS.has(ext);
  }

  // Gallery assets sometimes lack mime/extension (content://, ph://).
  // Allow through for sync checks; async sniff / backend remain as safeguards.
  if (!mime || mime === "application/octet-stream") {
    return true;
  }

  return false;
}

async function readPrefixBytes(uri, maxBytes = 64) {
  if (!uri) return null;

  try {
    if (String(uri).startsWith("blob:") || String(uri).startsWith("http")) {
      const response = await fetch(uri);
      if (!response.ok) return null;
      const buffer = await response.arrayBuffer();
      return new Uint8Array(buffer.slice(0, maxBytes));
    }
  } catch {
    // fall through to FileSystem
  }

  try {
    const LegacyFileSystem = await import("expo-file-system/legacy");
    const base64 = await LegacyFileSystem.readAsStringAsync(uri, {
      encoding: LegacyFileSystem.EncodingType.Base64,
      length: maxBytes,
      position: 0,
    });
    if (!base64) return null;
    // atob is available in RN / modern JS runtimes used by Expo.
    const binary = globalThis.atob(base64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/**
 * Async support check: mime/ext first, then magic-byte sniff when readable.
 * @param {{ uri?: string, mimeType?: string, fileName?: string, name?: string, type?: string }} asset
 */
export async function isSupportedUploadImageAsync(asset) {
  if (!asset?.uri) return false;

  const syncOk = isSupportedUploadImage(asset);
  const mime = mimeFromAsset(asset);
  const ext =
    extensionFromName(asset.fileName) ||
    extensionFromName(asset.name) ||
    extensionFromName(asset.uri);
  const needsSniff =
    syncOk &&
    (!mime ||
      mime === "application/octet-stream" ||
      !ext ||
      String(asset.uri).startsWith("blob:") ||
      String(asset.uri).includes("/ImagePicker/") ||
      String(asset.uri).includes("/Caches/") ||
      String(asset.uri).includes("/cache/"));

  if (!syncOk) return false;
  if (!needsSniff) return true;

  const bytes = await readPrefixBytes(asset.uri);
  if (!bytes) {
    // Unreadable content:// / ph:// — keep allow + backend safeguard.
    return true;
  }

  const format = detectImageFormatFromBytes(bytes);
  if (format === "unknown") {
    // Readable but not a supported image signature → reject (matches Laravel `image` rule).
    return false;
  }
  return SUPPORTED_BYTE_FORMATS.has(format);
}

/**
 * Split picker results into supported vs rejected assets (sync mime/ext only).
 * @param {Array} assets
 */
export function partitionUploadImages(assets = []) {
  const supported = [];
  const rejected = [];

  for (const asset of assets) {
    if (isSupportedUploadImage(asset)) supported.push(asset);
    else rejected.push(asset);
  }

  return { supported, rejected };
}

/**
 * Split picker results with magic-byte confirmation when needed.
 * @param {Array} assets
 */
export async function partitionUploadImagesAsync(assets = []) {
  const supported = [];
  const rejected = [];

  for (const asset of assets) {
    if (await isSupportedUploadImageAsync(asset)) supported.push(asset);
    else rejected.push(asset);
  }

  return { supported, rejected };
}
