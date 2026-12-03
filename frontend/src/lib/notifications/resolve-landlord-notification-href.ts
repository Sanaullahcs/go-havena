import type { PortalNoticeHints } from "@/lib/notifications/resolve-portal-notification-href";

function queryValue(raw: string, key: string): string | null {
  const query = raw.includes("?") ? raw.slice(raw.indexOf("?") + 1) : "";
  return new URLSearchParams(query).get(key);
}

/** Open the property or unit screen that matches the notification. */
export function resolveLandlordNotificationHref(
  actionUrl?: string | null,
  type?: "info" | "success" | "warning" | "message" | "system",
  hints?: PortalNoticeHints & { postId?: number | null; billId?: number | null },
): string {
  const raw = actionUrl?.trim() ?? "";
  const haystack = `${hints?.title ?? ""} ${hints?.body ?? ""} ${raw}`.toLowerCase();
  const billFromUrl = queryValue(raw, "billId") ?? queryValue(raw, "bill_id");
  const billId = hints?.billId || (billFromUrl ? Number(billFromUrl) : null);

  if (
    raw.includes("community-feed")
    || raw.startsWith("/feed")
    || raw.includes("/screens/notices")
    || raw.startsWith("/notices")
    || haystack.includes("community post")
    || haystack.includes("shared a new post")
    || haystack.includes("notice")
    || haystack.includes("announcement")
    || haystack.includes("poll")
    || haystack.includes("event")
    || haystack.includes("marketplace")
    || haystack.includes("wellness")
    || haystack.includes("membership")
  ) {
    return "/notifications";
  }

  if (raw.includes("/screens/messages") || raw.startsWith("/messages") || type === "message" || haystack.includes("new message")) {
    return "/messages";
  }

  if (
    raw.includes("unit-bills")
    || raw.includes("available-services")
    || raw.includes("service-bill")
    || raw.includes("/screens/my-units")
    || haystack.includes("service bill")
    || haystack.includes("payment")
    || haystack.includes("due date")
    || haystack.includes("unit registration")
  ) {
    return billId ? `/units?bill=${billId}` : "/units";
  }

  if (haystack.includes("tenant request")) {
    return "/landlord/tenant-requests";
  }

  if (haystack.includes("property") || haystack.includes("ownership") || haystack.includes("tenant") || haystack.includes("occupancy")) {
    return "/landlord";
  }

  return "/notifications";
}
