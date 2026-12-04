/**
 * Pure helpers for the photo-library permission denied dialog.
 * Kept free of React Native imports so Node scripts can unit-test decisions.
 */

/**
 * Once we are showing the in-app denied dialog, the system prompt has already
 * failed or cannot be shown again — always offer Settings.
 *
 * @param {{ canAskAgain?: boolean | null }} [_permission]
 * @returns {boolean}
 */
export function shouldOpenSettingsForLibraryPermission(_permission) {
  return true;
}

/**
 * @param {{
 *   canAskAgain?: boolean | null,
 *   cancelLabel: string,
 *   okLabel: string,
 *   openSettingsLabel: string,
 * }} options
 */
export function buildLibraryPermissionActions({
  canAskAgain,
  cancelLabel,
  okLabel,
  openSettingsLabel,
}) {
  const cancel = { key: "cancel", label: cancelLabel, variant: "secondary" };
  if (shouldOpenSettingsForLibraryPermission({ canAskAgain })) {
    return [cancel, { key: "settings", label: openSettingsLabel, variant: "primary" }];
  }
  // Kept for API compatibility; shouldOpenSettingsForLibraryPermission is always true.
  return [cancel, { key: "ok", label: okLabel, variant: "primary" }];
}

/**
 * Full AppDialog payload for a denied photo-library permission.
 * Centralizes title, copy, photos icon (not red error), Cancel, and Open Settings.
 *
 * @param {{
 *   title: string,
 *   message: string,
 *   canAskAgain?: boolean | null,
 *   cancelLabel: string,
 *   okLabel: string,
 *   openSettingsLabel: string,
 * }} options
 */
export function buildLibraryPermissionDialogOptions({
  title,
  message,
  canAskAgain,
  cancelLabel,
  okLabel,
  openSettingsLabel,
}) {
  return {
    type: "photos",
    title,
    message,
    actions: buildLibraryPermissionActions({
      canAskAgain,
      cancelLabel,
      okLabel,
      openSettingsLabel,
    }),
  };
}
