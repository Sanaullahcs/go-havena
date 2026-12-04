import { pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";

const root = path.dirname(new URL(import.meta.url).pathname);
const stubUrl = pathToFileURL(path.join(root, ".tmp-rn-stub.mjs")).href;

const STUB_PREFIXES = ["expo-", "@react-native", "@expo/"];
const STUB_EXACT = new Set([
  "react-native",
  "expo",
  "expo-localization",
  "expo-asset",
  "expo-modules-core",
]);

function shouldStub(specifier) {
  if (STUB_EXACT.has(specifier)) return true;
  return STUB_PREFIXES.some((p) => specifier.startsWith(p));
}

export async function resolve(specifier, context, nextResolve) {
  if (shouldStub(specifier)) {
    return { shortCircuit: true, url: stubUrl };
  }

  if (specifier.startsWith(".") || specifier.startsWith("/")) {
    const parent = context.parentURL ?? pathToFileURL(process.cwd() + "/").href;
    const asUrl = new URL(specifier, parent);
    const filePath = decodeURIComponent(asUrl.pathname);
    if (!path.extname(filePath)) {
      for (const ext of [".js", ".jsx", ".json", ".cjs", ".mjs"]) {
        const full = filePath + ext;
        if (fs.existsSync(full)) {
          return {
            shortCircuit: true,
            url: pathToFileURL(full).href,
            ...(ext === ".json" ? { importAttributes: { type: "json" } } : null),
          };
        }
      }
    } else if (filePath.endsWith(".json")) {
      return {
        shortCircuit: true,
        url: pathToFileURL(filePath).href,
        importAttributes: { type: "json" },
      };
    }
  }

  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith(".json")) {
    const filePath = decodeURIComponent(new URL(url).pathname);
    const source = fs.readFileSync(filePath, "utf8");
    return {
      format: "json",
      shortCircuit: true,
      source,
    };
  }
  return nextLoad(url, context);
}
