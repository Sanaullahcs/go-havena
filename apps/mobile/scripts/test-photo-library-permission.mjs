/**
 * Run: node apps/mobile/scripts/test-photo-library-permission.mjs
 */
import {
  buildLibraryPermissionActions,
  buildLibraryPermissionDialogOptions,
  shouldOpenSettingsForLibraryPermission,
} from "../utils/photo-library-permission.js";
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

console.log("\nPhoto library permission dialog");

assert(
  shouldOpenSettingsForLibraryPermission({ canAskAgain: false }) === true,
  "opens settings when permission cannot be requested again",
);
assert(
  shouldOpenSettingsForLibraryPermission({ canAskAgain: true }) === true,
  "opens settings after a failed prompt even when canAskAgain is still true",
);
assert(
  shouldOpenSettingsForLibraryPermission({}) === true,
  "opens settings when canAskAgain is unknown",
);

const settingsActions = buildLibraryPermissionActions({
  canAskAgain: false,
  cancelLabel: "Cancel",
  okLabel: "OK",
  openSettingsLabel: "Open Settings",
});
assert(
  settingsActions.map((action) => action.key).join(",") === "cancel,settings",
  "denied permanently → Cancel + Open Settings",
);
assert(
  settingsActions[1].variant === "primary",
  "Open Settings is the primary action",
);

const afterPromptActions = buildLibraryPermissionActions({
  canAskAgain: true,
  cancelLabel: "Cancel",
  okLabel: "OK",
  openSettingsLabel: "Open Settings",
});
assert(
  afterPromptActions.map((action) => action.key).join(",") === "cancel,settings",
  "denied after prompt → Cancel + Open Settings",
);

const dialog = buildLibraryPermissionDialogOptions({
  title: en.imagePicker.photoAccessRequired,
  message: en.imagePicker.allowLibrary,
  canAskAgain: false,
  cancelLabel: en.common.cancel,
  okLabel: en.common.ok,
  openSettingsLabel: en.common.openSettings,
});
assert(dialog.type === "photos", "dialog uses photos icon type (not error)");
assert(
  dialog.title === "Photo Access Required.",
  "dialog title matches requested copy",
);
assert(
  dialog.message ===
    "Please allow photo library access in your device settings to add photos to your listing.",
  "dialog message matches requested copy",
);
assert(
  dialog.actions.map((action) => action.label).join("|") === "Cancel|Open Settings",
  "dialog actions are Cancel and Open Settings",
);

assert(
  en.imagePicker.photoAccessRequired === "Photo Access Required.",
  "en title matches requested copy",
);
assert(
  en.imagePicker.allowLibrary ===
    "Please allow photo library access in your device settings to add photos to your listing.",
  "en message matches requested copy",
);
assert(
  Boolean(ar.imagePicker.photoAccessRequired && es.imagePicker.photoAccessRequired),
  "ar/es include photoAccessRequired",
);
assert(
  Boolean(ar.imagePicker.allowLibrary && es.imagePicker.allowLibrary),
  "ar/es include updated allowLibrary",
);
assert(en.common.openSettings === "Open Settings", "en openSettings label exists");
assert(en.common.cancel === "Cancel", "en cancel label exists");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pickImageSource = fs.readFileSync(path.join(root, "utils/pickImage.js"), "utf8");
assert(
  pickImageSource.includes("photoAccessRequired"),
  "pickImage uses photoAccessRequired title",
);
assert(
  pickImageSource.includes("buildLibraryPermissionDialogOptions"),
  "pickImage builds the full photos dialog payload",
);
assert(
  pickImageSource.includes("recheckLibraryPermissionAfterSettings"),
  "pickImage rechecks permission after settings",
);
assert(
  pickImageSource.includes("Linking.openSettings"),
  "pickImage opens app settings",
);

const dialogSource = fs.readFileSync(
  path.join(root, "providers/app-dialog-provider.jsx"),
  "utf8",
);
assert(
  dialogSource.includes('photos: { name: "images-outline"'),
  "dialog provider has photos icon type",
);

const listingSource = fs.readFileSync(
  path.join(root, "app/screens/marketplace-listings/index.jsx"),
  "utf8",
);
assert(
  listingSource.includes("showDialog: (options) => dialog.showDialog(options)"),
  "marketplace listings pass showDialog into pickImages",
);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
