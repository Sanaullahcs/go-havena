/**
 * Run: node apps/mobile/scripts/test-supported-image-format.mjs
 */
import {
  detectImageFormatFromBytes,
  isSupportedUploadImage,
  partitionUploadImages,
} from "../utils/supported-image-format.js";
import en from "../locales/en.json" with { type: "json" };
import ar from "../locales/ar.json" with { type: "json" };
import es from "../locales/es.json" with { type: "json" };
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${message}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${message}`);
  }
}

console.log("\nSupported image format validation");

assert(
  isSupportedUploadImage({ uri: "file:///tmp/a.jpg", mimeType: "image/jpeg" }),
  "accepts jpeg mime",
);
assert(
  isSupportedUploadImage({ uri: "file:///tmp/a.PNG", fileName: "a.PNG" }),
  "accepts png extension",
);
assert(
  isSupportedUploadImage({ uri: "file:///tmp/a.webp", mimeType: "image/webp" }),
  "accepts webp",
);
assert(
  !isSupportedUploadImage({ uri: "file:///tmp/a.heic", mimeType: "image/heic" }),
  "rejects heic mime",
);
assert(
  !isSupportedUploadImage({ uri: "file:///tmp/photo.HEIF", fileName: "photo.HEIF" }),
  "rejects heif extension",
);
assert(
  !isSupportedUploadImage({
    uri: "file:///tmp/a.heic",
    mimeType: "image/jpeg",
    fileName: "a.heic",
  }),
  "rejects heic even when mime claims jpeg",
);
assert(
  !isSupportedUploadImage({ uri: "file:///tmp/a.tiff", mimeType: "image/tiff" }),
  "rejects tiff",
);
assert(
  !isSupportedUploadImage({ uri: "file:///tmp/a.avif", mimeType: "image/avif" }),
  "rejects avif",
);
assert(
  !isSupportedUploadImage({ uri: "blob:http://localhost/1", type: "image/heic" }),
  "rejects heic from asset.type",
);
assert(
  isSupportedUploadImage({ uri: "content://media/123" }),
  "allows unknown gallery uri without mime/ext (backend safeguard)",
);

const mixed = partitionUploadImages([
  { uri: "file:///ok.jpg", mimeType: "image/jpeg" },
  { uri: "file:///bad.heic", mimeType: "image/heic" },
  { uri: "file:///ok2.png", mimeType: "image/png" },
]);
assert(mixed.supported.length === 2, "partition keeps two supported");
assert(mixed.rejected.length === 1, "partition rejects one unsupported");

console.log("\nMagic-byte format detection");
assert(
  detectImageFormatFromBytes(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0)) ===
    "jpeg",
  "detects jpeg bytes",
);
assert(
  detectImageFormatFromBytes(
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0),
  ) === "png",
  "detects png bytes",
);
const heic = new Uint8Array(12);
heic.set([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);
assert(detectImageFormatFromBytes(heic) === "heic", "detects heic ftyp brand");
const avif = new Uint8Array(12);
avif.set([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]);
assert(detectImageFormatFromBytes(avif) === "avif", "detects avif ftyp brand");
assert(
  detectImageFormatFromBytes(Uint8Array.of(0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b)) ===
    "unknown",
  "unknown for non-image bytes",
);

console.log("\nLocalization keys");
for (const [name, locale] of [
  ["en", en],
  ["ar", ar],
  ["es", es],
]) {
  assert(
    Boolean(locale.imagePicker?.unsupportedImageFormat),
    `${name} has unsupportedImageFormat title`,
  );
  assert(
    Boolean(locale.imagePicker?.unsupportedImageFormatMessage),
    `${name} has unsupportedImageFormatMessage`,
  );
}

assert(
  en.imagePicker.unsupportedImageFormat === "Unsupported Image Format",
  "en title matches required copy",
);
assert(
  en.imagePicker.unsupportedImageFormatMessage ===
    "The selected image format is not supported. Please choose a supported image and try again.",
  "en message matches required copy",
);

console.log("\nMarketplace wiring");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const listingsScreen = fs.readFileSync(
  path.join(root, "app/screens/marketplace-listings/index.jsx"),
  "utf8",
);
const pickImage = fs.readFileSync(path.join(root, "utils/pickImage.js"), "utf8");
const listingsApi = fs.readFileSync(path.join(root, "services/listings-api.js"), "utf8");

assert(
  /dialog\.showError\(title,\s*message\)/.test(listingsScreen),
  "marketplace passes dialog.showError to pickImages",
);
assert(
  /partitionUploadImagesAsync/.test(pickImage),
  "pickImages uses async format partition",
);
assert(
  /unsupportedImageFormat/.test(pickImage) && /unsupportedImageFormatMessage/.test(pickImage),
  "pickImages shows unsupported format copy",
);
assert(
  /isSupportedUploadImageAsync/.test(listingsApi) && /UNSUPPORTED_IMAGE_FORMAT/.test(listingsApi),
  "listing upload remaps unsupported formats to friendly error",
);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
