import Swal from "sweetalert2";

const ICO_CHECK =
  '<svg class="nl-swal-btn-ico" viewBox="0 0 24 24" fill="none" width="15" height="15" aria-hidden="true"><path d="M20 6 9 17l-5-5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICO_X =
  '<svg class="nl-swal-btn-ico" viewBox="0 0 24 24" fill="none" width="15" height="15" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const ICO_ALERT =
  '<svg class="nl-swal-btn-ico" viewBox="0 0 24 24" fill="none" width="15" height="15" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function labeledButton(icon: string, text: string) {
  return `<span class="nl-swal-btn-label">${icon}<span>${text}</span></span>`;
}

/* ─── Brand-themed SweetAlert2 base ─── */
const nl = Swal.mixin({
  customClass: {
    popup:             "nl-swal-popup",
    title:             "nl-swal-title",
    htmlContainer:     "nl-swal-body",
    confirmButton:     "nl-swal-confirm",
    cancelButton:      "nl-swal-cancel",
    denyButton:        "nl-swal-deny",
    actions:           "nl-swal-actions",
    icon:              "nl-swal-icon",
    container:         "nl-swal-container",
  },
  buttonsStyling: false,
  reverseButtons: true,
  backdrop: "rgba(15, 23, 42, 0.42)",
  showClass: { popup: "nl-swal-show", backdrop: "nl-swal-backdrop-show" },
  hideClass: { popup: "nl-swal-hide", backdrop: "nl-swal-backdrop-hide" },
});

/* ─── Confirm (destructive) ─── */
export async function confirmDelete(opts: {
  title?: string;
  text?: string;
  confirmText?: string;
}) {
  return nl.fire({
    icon: "warning",
    title: opts.title ?? "Are you sure?",
    html: opts.text ?? "This will remove it from active lists.",
    confirmButtonText: labeledButton(ICO_ALERT, opts.confirmText ?? "Delete"),
    showCancelButton: true,
    cancelButtonText: labeledButton(ICO_X, "Cancel"),
    customClass: {
      popup: "nl-swal-popup",
      title: "nl-swal-title",
      htmlContainer: "nl-swal-body",
      confirmButton: "nl-swal-confirm nl-swal-confirm--red",
      cancelButton: "nl-swal-cancel",
      actions: "nl-swal-actions",
      icon: "nl-swal-icon",
    },
  });
}

export async function confirmDeleteCommunityAdmin(opts: {
  adminName: string;
  assignedCommunities?: Array<{ name?: string | null } | null>;
  variant?: "admin" | "record";
}) {
  const isRecord = opts.variant === "record";
  const assignedNames = (opts.assignedCommunities ?? [])
    .map((community) => community?.name?.trim())
    .filter((name): name is string => Boolean(name));
  const assignedList = assignedNames.length
    ? assignedNames.map((name) => escapeAlertHtml(name)).join(", ")
    : "";

  return nl.fire({
    icon: "warning",
    title: isRecord ? "Delete Record?" : "Delete Community Admin?",
    html: `
      <div class="nl-swal-delete-admin">
        ${
          isRecord
            ? `<p>This will permanently remove this rejected application. It does not delete any community or unrelated user data, and cannot be undone.</p>`
            : `<p>This will permanently delete this admin account and cannot be undone. To remove the admin from a community while keeping the account, use <strong>Release Admin</strong> instead.</p>`
        }
        ${
          assignedList
            ? `<div class="nl-swal-delete-admin-assign">
                <p><strong>Currently assigned to:</strong> ${assignedList}</p>
                <p>The community will remain active but become unassigned. Residents, events, amenities, payments, and documents will not be deleted.</p>
              </div>`
            : `<p class="nl-swal-delete-admin-unassigned">This admin is not currently assigned to a community.</p>`
        }
        <label class="nl-swal-reject-label" for="nl-swal-delete-confirm">
          Type DELETE to confirm <span class="nl-swal-required-asterisk" aria-hidden="true">*</span>
        </label>
      </div>
    `,
    input: "text",
    inputPlaceholder: "DELETE",
    inputAttributes: {
      id: "nl-swal-delete-confirm",
      autocapitalize: "characters",
      autocomplete: "off",
      spellcheck: "false",
      "aria-label": "Type DELETE to confirm",
    },
    confirmButtonText: labeledButton(ICO_ALERT, isRecord ? "Delete Record" : "Delete Admin"),
    showCancelButton: true,
    cancelButtonText: labeledButton(ICO_X, "Cancel"),
    focusConfirm: false,
    customClass: {
      popup: "nl-swal-popup nl-swal-popup--reject",
      title: "nl-swal-title nl-swal-title--reject",
      htmlContainer: "nl-swal-body nl-swal-body--reject",
      confirmButton: "nl-swal-confirm nl-swal-confirm--red",
      cancelButton: "nl-swal-cancel",
      actions: "nl-swal-actions",
      icon: "nl-swal-icon",
      input: "nl-swal-delete-input",
    },
    buttonsStyling: false,
    reverseButtons: true,
    didOpen: () => {
      const input = Swal.getInput();
      const confirmBtn = Swal.getConfirmButton();
      const sync = () => {
        const ready = (input?.value ?? "").trim() === "DELETE";
        if (confirmBtn) {
          confirmBtn.disabled = !ready;
          confirmBtn.classList.toggle("nl-swal-confirm--disabled", !ready);
        }
      };
      input?.addEventListener("input", sync);
      sync();
      input?.focus();
    },
    preConfirm: () => {
      const value = String(Swal.getInput()?.value ?? "").trim();
      if (value !== "DELETE") {
        Swal.showValidationMessage("Type DELETE to confirm.");
        return false;
      }
      return value;
    },
  });
}

/* ─── Confirm (action) ─── */
export async function confirmAction(opts: {
  title?: string;
  text?: string;
  confirmText?: string;
  cancelText?: string;
  icon?: "question" | "warning" | "info";
  color?: "blue" | "amber" | "red" | "green";
}) {
  return nl.fire({
    icon: opts.icon ?? "question",
    title: opts.title ?? "Confirm action",
    html: opts.text ?? "Do you want to proceed?",
    confirmButtonText: labeledButton(
      opts.color === "red" ? ICO_ALERT : ICO_CHECK,
      opts.confirmText ?? "Confirm",
    ),
    showCancelButton: true,
    cancelButtonText: labeledButton(ICO_X, opts.cancelText ?? "Cancel"),
    customClass: {
      popup:         "nl-swal-popup",
      title:         "nl-swal-title",
      htmlContainer: "nl-swal-body",
      confirmButton: `nl-swal-confirm nl-swal-confirm--${opts.color ?? "blue"}`,
      cancelButton:  "nl-swal-cancel",
      actions:       "nl-swal-actions",
      icon:          "nl-swal-icon",
    },
    buttonsStyling: false,
    reverseButtons: true,
  });
}

export async function confirmRejectWithReason(opts: {
  title?: string;
  text?: string;
  confirmText?: string;
  maxLength?: number;
}) {
  const maxLength = opts.maxLength ?? 500;
  const intro = escapeAlertHtml(
    opts.text ?? "The applicant will be notified with your reason in the mobile app.",
  );

  return nl.fire({
    title: opts.title ?? "Reject request?",
    html: `
      <div class="nl-swal-reject">
        <div class="nl-swal-reject-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" width="22" height="22">
            <path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <p class="nl-swal-reject-intro">${intro}</p>
        <div class="nl-swal-reject-field">
          <label class="nl-swal-reject-label" for="nl-swal-reject-reason">
            Rejection reason <span class="nl-swal-required-asterisk" aria-hidden="true">*</span>
          </label>
          <div class="nl-swal-textarea-wrap">
            <textarea
              id="nl-swal-reject-reason"
              class="nl-swal-textarea"
              maxlength="${maxLength}"
              rows="4"
              placeholder="Explain why this request was declined…"
              aria-label="Rejection reason"
              aria-required="true"
            ></textarea>
            <button
              type="button"
              id="nl-swal-reject-clear"
              class="nl-swal-textarea-clear"
              aria-label="Clear rejection reason"
              title="Clear"
              hidden
            >
              <svg viewBox="0 0 24 24" fill="none" width="14" height="14" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
              </svg>
            </button>
          </div>
          <div class="nl-swal-input-footer">
            <span class="nl-swal-input-hint">Shown to the applicant in the mobile app</span>
            <span class="nl-swal-char-count" aria-live="polite">
              <span id="nl-swal-char-current">0</span> / ${maxLength}
            </span>
          </div>
        </div>
      </div>
    `,
    confirmButtonText: labeledButton(ICO_ALERT, opts.confirmText ?? "Reject"),
    showCancelButton: true,
    cancelButtonText: labeledButton(ICO_X, "Cancel"),
    focusConfirm: false,
    customClass: {
      popup: "nl-swal-popup nl-swal-popup--reject",
      title: "nl-swal-title nl-swal-title--reject",
      htmlContainer: "nl-swal-body nl-swal-body--reject",
      confirmButton: "nl-swal-confirm nl-swal-confirm--red",
      cancelButton: "nl-swal-cancel",
      actions: "nl-swal-actions",
    },
    buttonsStyling: false,
    reverseButtons: true,
    didOpen: () => {
      const textarea = document.getElementById("nl-swal-reject-reason") as HTMLTextAreaElement | null;
      const clearBtn = document.getElementById("nl-swal-reject-clear") as HTMLButtonElement | null;
      const counter = document.getElementById("nl-swal-char-current");
      const confirmBtn = Swal.getConfirmButton();

      const fitReason = () => {
        if (!textarea) return;
        const max = Number.parseFloat(getComputedStyle(textarea).maxHeight);
        textarea.style.height = "auto";
        const border = textarea.offsetHeight - textarea.clientHeight;
        const full = textarea.scrollHeight + border;
        const next = Number.isFinite(max) ? Math.min(full, max) : full;
        textarea.style.height = `${next}px`;
      };

      const sync = () => {
        const raw = textarea?.value ?? "";
        const trimmed = raw.trim();
        if (counter) counter.textContent = String(raw.length);
        if (clearBtn) clearBtn.hidden = raw.length === 0;
        if (confirmBtn) {
          confirmBtn.disabled = trimmed.length < 3;
          confirmBtn.classList.toggle("nl-swal-confirm--disabled", trimmed.length < 3);
        }
        fitReason();
      };

      clearBtn?.addEventListener("click", () => {
        if (!textarea) return;
        textarea.value = "";
        sync();
        textarea.focus();
      });

      textarea?.addEventListener("input", sync);
      sync();
      textarea?.focus();
    },
    preConfirm: () => {
      const textarea = document.getElementById("nl-swal-reject-reason") as HTMLTextAreaElement | null;
      const trimmed = String(textarea?.value ?? "").trim();

      if (!trimmed) {
        Swal.showValidationMessage("A rejection reason is required.");
        textarea?.focus();
        return false;
      }
      if (trimmed.length < 3) {
        Swal.showValidationMessage("Please enter at least 3 characters.");
        textarea?.focus();
        return false;
      }

      return trimmed;
    },
  });
}

function escapeAlertHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const TOAST_ICONS = {
  success: `<span class="nl-toast-badge nl-toast-badge--success" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" width="18" height="18"><path d="M20 6 9 17l-5-5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`,
  error: `<span class="nl-toast-badge nl-toast-badge--error" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" width="18" height="18"><path d="M18 6 6 18M6 6l12 12" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></span>`,
  warning: `<span class="nl-toast-badge nl-toast-badge--warning" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" width="18" height="18"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`,
  info: `<span class="nl-toast-badge nl-toast-badge--info" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" width="18" height="18"><path d="M12 16v-4m0-4h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`,
} as const;

const Toast = Swal.mixin({
  toast: true,
  position: "top-end",
  showConfirmButton: false,
  timer: 4200,
  timerProgressBar: true,
  buttonsStyling: false,
  showClass: { popup: "nl-toast-show" },
  hideClass: { popup: "nl-toast-hide" },
});

function fireToast(
  kind: "success" | "error" | "info" | "warning",
  msg: string,
  detail?: string,
) {
  return Toast.fire({
    icon: kind,
    iconHtml: TOAST_ICONS[kind],
    title: msg,
    text: detail,
    customClass: {
      popup: `nl-swal-toast nl-swal-toast--${kind}`,
      title: "nl-toast-title",
      htmlContainer: "nl-toast-detail",
      icon: "nl-toast-icon",
      timerProgressBar: "nl-toast-bar",
    },
  });
}

export function toastSuccess(msg: string, detail?: string) {
  return fireToast("success", msg, detail);
}

export function toastError(msg: string, detail?: string) {
  return fireToast("error", msg, detail);
}

export function toastInfo(msg: string, detail?: string) {
  return fireToast("info", msg, detail);
}

export function toastWarning(msg: string, detail?: string) {
  return fireToast("warning", msg, detail);
}

const DASHBOARD_INELIGIBLE_MESSAGE =
  "You are not a Community Admin or an eligible Landlord. Please log in through the mobile app as a Resident.";

/** Sign-in gate for residents and landlords without a rented or vacant unit. */
export async function showDashboardIneligibleAlert(message?: string) {
  const copy = escapeAlertHtml(message?.trim() || DASHBOARD_INELIGIBLE_MESSAGE);

  return nl.fire({
    width: 420,
    html: `
      <div class="nl-pass">
        <div class="nl-pass-sky" aria-hidden="true">
          <span class="nl-pass-moon"></span>
          <span class="nl-pass-star nl-pass-star--a"></span>
          <span class="nl-pass-star nl-pass-star--b"></span>
          <span class="nl-pass-star nl-pass-star--c"></span>
          <div class="nl-pass-skyline">
            <span style="height:46px"></span>
            <span style="height:72px"><i></i><i></i><i class="lit"></i><i></i><i class="lit"></i><i></i></span>
            <span style="height:58px"><i class="lit"></i><i></i><i></i><i class="lit"></i></span>
            <span style="height:88px"><i></i><i class="lit"></i><i></i><i class="lit"></i><i></i><i></i><i class="lit"></i><i></i></span>
            <span style="height:40px"></span>
          </div>
          <div class="nl-pass-phone">
            <span class="nl-pass-notch"></span>
            <span class="nl-pass-screen">
              <span></span><span></span><span></span><span></span>
            </span>
            <span class="nl-pass-key">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none">
                <circle cx="8" cy="8" r="3.2" stroke="currentColor" stroke-width="1.8"/>
                <path d="M10.4 10.4 20 20M16 16l2 2M14.2 14.2l2 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
              </svg>
            </span>
          </div>
        </div>
        <div class="nl-pass-body">
          <p class="nl-pass-kicker">Resident account</p>
          <h2 class="nl-pass-title">Your door is in the app</h2>
          <p class="nl-pass-copy">${copy}</p>
          <div class="nl-pass-routes">
            <div class="nl-pass-route nl-pass-route--app">
              <span class="nl-pass-route-mark" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none">
                  <rect x="7" y="2.5" width="10" height="19" rx="2.2" stroke="currentColor" stroke-width="1.7"/>
                  <path d="M11 18.5h2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
                </svg>
              </span>
              <div>
                <strong>Open the app</strong>
                <span>Residents sign in on mobile</span>
              </div>
            </div>
            <div class="nl-pass-route">
              <span class="nl-pass-route-mark" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none">
                  <path d="M4 20V9.5L12 4l8 5.5V20" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
                  <path d="M9 20v-6h6v6" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
                </svg>
              </span>
              <div>
                <strong>This dashboard</strong>
                <span>Admins, and landlords with a rented or vacant unit</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `,
    confirmButtonText: labeledButton(ICO_CHECK, "Back to sign in"),
    showCancelButton: false,
    showDenyButton: false,
    customClass: {
      popup: "nl-swal-popup nl-swal-popup--gate",
      title: "nl-swal-title nl-swal-title--gate",
      htmlContainer: "nl-swal-body nl-swal-body--gate",
      confirmButton: "nl-swal-confirm nl-swal-confirm--teal",
      actions: "nl-swal-actions nl-swal-actions--gate",
    },
  });
}

export async function alertError(title: string, message: string) {
  return nl.fire({
    icon: "error",
    title,
    text: message,
    confirmButtonText: labeledButton(ICO_CHECK, "OK"),
    showCancelButton: false,
    showDenyButton: false,
    customClass: {
      popup: "nl-swal-popup",
      title: "nl-swal-title",
      htmlContainer: "nl-swal-body",
      confirmButton: "nl-swal-confirm nl-swal-confirm--blue",
      actions: "nl-swal-actions",
      icon: "nl-swal-icon",
    },
  });
}

export async function alertWarning(title: string, message: string) {
  return nl.fire({
    icon: "warning",
    title,
    text: message,
    confirmButtonText: labeledButton(ICO_CHECK, "OK"),
    showCancelButton: false,
    showDenyButton: false,
    customClass: {
      popup: "nl-swal-popup",
      title: "nl-swal-title",
      htmlContainer: "nl-swal-body",
      confirmButton: "nl-swal-confirm nl-swal-confirm--amber",
      actions: "nl-swal-actions",
      icon: "nl-swal-icon",
    },
  });
}

/** Live countdown dialog after OTP resend limit (aligned with mobile). */
export async function showOtpResendLockAlert(initialSeconds: number) {
  const { formatOtpCountdown, OTP_RESEND_LOCK_SECONDS } = await import("@/lib/auth/otp-config");
  let remaining = Math.max(0, Math.ceil(Number(initialSeconds) || OTP_RESEND_LOCK_SECONDS));
  let timerId: ReturnType<typeof setInterval> | null = null;

  const htmlFor = (seconds: number) =>
    `<p>You have reached the resend limit. Please try again in <strong id="otp-resend-lock-timer">${formatOtpCountdown(seconds)}</strong>.</p>
     <p class="nl-swal-input-hint" style="margin-top:8px">Resend will be available when this timer ends.</p>`;

  return nl.fire({
    icon: "warning",
    title: "Too many code requests",
    html: htmlFor(remaining),
    confirmButtonText: labeledButton(ICO_CHECK, "OK"),
    allowOutsideClick: true,
    customClass: {
      popup: "nl-swal-popup",
      title: "nl-swal-title",
      htmlContainer: "nl-swal-body",
      confirmButton: "nl-swal-confirm nl-swal-confirm--blue",
      actions: "nl-swal-actions",
      icon: "nl-swal-icon",
    },
    didOpen: () => {
      timerId = setInterval(() => {
        remaining = Math.max(0, remaining - 1);
        const el = document.getElementById("otp-resend-lock-timer");
        if (el) el.textContent = formatOtpCountdown(remaining);
        if (remaining <= 0 && timerId) {
          clearInterval(timerId);
          timerId = null;
          void Swal.close();
        }
      }, 1000);
    },
    willClose: () => {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    },
  });
}

export async function showAccountBlockedAlert(message: string, block: import("@/lib/auth/account-block").AccountBlockDetails) {
  const { accountBlockHtml, accountBlockTitle } = await import("@/lib/auth/account-block");

  return nl.fire({
    icon: block.status === "rejected" ? "warning" : "error",
    title: accountBlockTitle(block),
    html: accountBlockHtml(message, block),
    confirmButtonText: "OK",
    customClass: {
      popup: "nl-swal-popup",
      title: "nl-swal-title",
      htmlContainer: "nl-swal-body",
      confirmButton: "nl-swal-confirm nl-swal-confirm--blue",
      actions: "nl-swal-actions",
      icon: "nl-swal-icon",
    },
    buttonsStyling: false,
  });
}
