function noop() {
  return null;
}

const handler = {
  get(_t, prop) {
    if (prop === "__esModule") return true;
    if (prop === "default") return new Proxy(noop, handler);
    if (prop === "getLocales") return () => [{ languageTag: "en-US", languageCode: "en", textDirection: "ltr" }];
    if (prop === "locale") return "en-US";
    if (prop === "getCalendars") return () => [];
    if (prop === "OS") return "ios";
    if (prop === "select") return (obj) => obj?.ios ?? obj?.default ?? null;
    return noop;
  },
  apply() {
    return null;
  },
};

const stub = new Proxy(noop, handler);

export default stub;
export const Platform = {
  OS: "ios",
  select: (obj) => obj?.ios ?? obj?.default ?? null,
};
export const View = stub;
export const Text = stub;
export const TextInput = stub;
export const StyleSheet = { create: (s) => s, flatten: (s) => s };
export const NativeModules = {};
export const Dimensions = { get: () => ({ width: 390, height: 844 }) };
export const I18nManager = { isRTL: false };
export const getLocales = () => [{ languageTag: "en-US", languageCode: "en", textDirection: "ltr" }];
export const locale = "en-US";
