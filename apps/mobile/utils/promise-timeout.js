import i18n from "../i18n";
import { ApiError } from "../services/api-error";

/** Reject when `promise` does not settle within `ms` (e.g. stalled multipart uploads). */
export function withTimeout(
  promise,
  ms,
  { message, code = "TIMEOUT", status = 408 } = {},
) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new ApiError(message ?? i18n.t("apiErrors.timeout"), { status, code }),
      );
    }, ms);

    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}