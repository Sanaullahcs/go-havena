import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, RefreshControl, Platform } from "react-native";
import { PropertyType } from "../../../../constants/property-management-type";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "expo-router";
import { Fonts } from "../../../../constants/font";
import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import i18n, { localizedField } from "../../../../i18n";
import { getLocaleForLang } from "../../../../hooks/use-app-locale";
import InternalScreenHeader from "../../../../components/layout/internal-screen-header";
import { HeaderIconSlot } from "../../../../components/layout/header-chrome";
import { pageStyles } from "../../../../constants/page-styles";
import { Property, propertyStyles } from "../../../../constants/property-styles";
import { fetchMyBookings, cancelBooking } from "../../../../services/amenity-api";
import { isUpcomingReservation } from "../../../../utils/property-hub-activity";
import AmenityPaymentProofModal from "../../../../components/property/amenity-payment-proof-modal";
import { useApiAction } from "../../../../hooks/use-api-action";
import { useAppDialog } from "../../../../providers/app-dialog-provider";
import { sw, sf } from "../../../../utils/responsive";
import { rnShadow } from "../../../../utils/shadow";


const STATUS_META = {
  pending: { label: "propertyMgmt.statusPending", color: "#B45309", bg: "#FEF3C7", icon: "clock" },
  awaiting_payment: { label: "propertyMgmt.statusAwaitingPayment", color: "#B45309", bg: "#FEF3C7", icon: "credit-card" },
  confirmed: { label: "propertyMgmt.statusConfirmed", color: "#047857", bg: "#ECFDF5", icon: "check-circle" },
  rejected: { label: "propertyMgmt.statusDeclined", color: "#B91C1C", bg: "#FEF2F2", icon: "x-circle" },
  cancelled: { label: "propertyMgmt.statusCancelled", color: "#64748B", bg: "#F1F5F9", icon: "slash" },
};

function canPayBooking(reservation) {
  return reservation?.status === "awaiting_payment" && reservation?.booking_bill?.can_submit_proof === true;
}

const BOOKING_TAB_MATCHERS = {
  all: () => true,
  upcoming: (row) => row.timeframe === "upcoming",
  past: (row) => row.timeframe === "past",
  approved: (row) => row.status === "confirmed" || row.status === "awaiting_payment",
  rejected: (row) => row.status === "rejected",
  cancelled: (row) => row.status === "cancelled",
};

function formatDateTime(dateStr, timeStr) {
  if (!dateStr) return "";
  try {
    const [y, m, d] = String(dateStr).slice(0, 10).split("-").map(Number);
    const date = new Date(y, m - 1, d);
    const dateLabel = date.toLocaleDateString(getLocaleForLang(i18n.language), { month: "short", day: "numeric", year: "numeric" });
    return timeStr ? `${dateLabel} · ${timeStr}` : dateLabel;
  } catch {
    return dateStr;
  }
}

export default function MyBooking() {
  const { t } = useTranslation();
  const router = useRouter();
  const [selectedTab, setSelectedTab] = useState("all");
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [proofFor, setProofFor] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const cancelInFlightRef = useRef(new Set());
  const { runAction, showFailure } = useApiAction();
  const { showConfirm } = useAppDialog();

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await fetchMyBookings();
      setBookings(data);
    } catch (err) {
      await showFailure(t("propertyMgmt.couldNotLoadBookings"), err);
      setBookings([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showFailure]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = useCallback(() => { setRefreshing(true); load(true); }, [load]);

  const handleCancel = useCallback(async (reservation) => {
    const bookingId = reservation?.id;
    if (bookingId == null) return;
    if (cancelInFlightRef.current.has(bookingId) || cancellingId === bookingId) return;

    setCancellingId(bookingId);
    const isPending = reservation?.status === "pending";
    let confirmed;
    try {
      confirmed = await showConfirm(
        isPending ? t("propertyMgmt.cancelRequest") : t("propertyMgmt.cancelReservation"),
        isPending
          ? t("propertyMgmt.withdrawMsg")
          : t("propertyMgmt.cancelBookingMsg"),
        {
          confirmLabel: isPending ? t("propertyMgmt.withdrawBtn") : t("propertyMgmt.cancelBookingBtn"),
          cancelLabel: t("propertyMgmt.keepIt"),
          destructive: true,
        },
      );
    } catch {
      setCancellingId(null);
      return;
    }

    if (confirmed !== "confirm") {
      setCancellingId(null);
      return;
    }

    if (cancelInFlightRef.current.has(bookingId)) return;
    cancelInFlightRef.current.add(bookingId);

    try {
      await runAction({
        action: () => cancelBooking(bookingId),
        successTitle: isPending ? t("propertyMgmt.requestWithdrawn") : t("propertyMgmt.reservationCancelled"),
        successMessage: isPending ? t("propertyMgmt.withdrawnMsg") : t("propertyMgmt.cancelledMsg"),
        successActions: isPending ? [{ label: t("common.done"), variant: "primary" }] : undefined,
        errorTitle: t("propertyMgmt.couldNotCancelBooking"),
        onSuccessBeforeDialog: true,
        onSuccess: () => load(true),
      });
    } finally {
      cancelInFlightRef.current.delete(bookingId);
      setCancellingId(null);
    }
  }, [load, runAction, showConfirm, t]);

  // Compare as YYYY-MM-DD strings to stay timezone-safe (avoids UTC parsing
  // pushing today's/tomorrow's bookings into the past).
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;

  const categorized = bookings.map((b) => ({
    ...b,
    timeframe: isUpcomingReservation(b, todayKey) ? "upcoming" : "past",
  }));

  const upcomingCount = categorized.filter((b) => b.timeframe === "upcoming").length;
  const tabs = [
    { id: "all", title: t("propertyMgmt.allTab") },
    { id: "upcoming", title: t("propertyMgmt.upcomingTab") },
    { id: "past", title: t("propertyMgmt.pastTab") },
    { id: "approved", title: t("propertyMgmt.approvedTab") },
    { id: "rejected", title: t("propertyMgmt.rejectedTab") },
    { id: "cancelled", title: t("propertyMgmt.cancelledTab") },
  ];
  const timeframeLabels = {
    upcoming: t("propertyMgmt.reservationTimeframeUpcoming", { defaultValue: "Upcoming" }),
    past: t("propertyMgmt.pastTab"),
  };

  const filtered = (() => {
    const match = BOOKING_TAB_MATCHERS[selectedTab] ?? BOOKING_TAB_MATCHERS.all;
    const base = categorized.filter((b) => match(b));
    const dateKey = (row) => String(row.date ?? row.starts_at ?? "").slice(0, 10);
    const sortNewestFirst = selectedTab === "past" || selectedTab === "rejected" || selectedTab === "cancelled" || selectedTab === "approved";
    return [...base].sort((a, b) => {
      if (selectedTab === "all" && a.timeframe !== b.timeframe) {
        return a.timeframe === "upcoming" ? -1 : 1;
      }
      const compare = dateKey(a).localeCompare(dateKey(b));
      return sortNewestFirst ? -compare : compare;
    });
  })();

  return (
    <SafeAreaView style={propertyStyles.screenMuted} edges={["left", "right"]}>
      <InternalScreenHeader
        title={t("propertyMgmt.bookingsTitle")}
        subtitle={t("propertyMgmt.upcomingSubtitle", { count: upcomingCount })}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("settings.title")}
            onPress={() => router.push("/screens/settings")}
            hitSlop={10}
          >
            <HeaderIconSlot>
              <Feather name="settings" size={sf(16)} color="#1B4F8A" />
            </HeaderIconSlot>
          </Pressable>
        }
      />

      <View style={styles.toolbar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabBar}
          style={styles.tabScroll}
          keyboardShouldPersistTaps="handled"
        >
          {tabs.map((tab) => {
            const isSelected = selectedTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setSelectedTab(tab.id)}
                style={[styles.tab, isSelected && styles.tabActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={tab.title}
              >
                <Text
                  style={[styles.tabText, isSelected && styles.tabTextActive]}
                  numberOfLines={1}
                  includeFontPadding={false}
                >
                  {tab.title}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <ActivityIndicator color="#14B8A6" style={{ marginTop: 40 }} />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.content, pageStyles.scrollBottom]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#14B8A6" />}
        >
          {filtered.length === 0 ? (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Feather name="calendar" size={sf(28)} color="#94A3B8" />
              </View>
              <Text style={styles.emptyTitle}>{t("propertyMgmt.noReservations")}</Text>
              <Text style={styles.emptyText}>{t("propertyMgmt.bookAmenityHint")}</Text>
            </View>
          ) : (
            filtered.map((reservation) => {
              const isPast = reservation.timeframe === "past";
              const meta = STATUS_META[reservation.status] ?? STATUS_META.pending;
              const amenityObj = reservation.amenity ?? reservation;
              const amenityName = localizedField(amenityObj, "name") || (reservation.amenity_name ?? t("propertyMgmt.amenityFallback"));
              const dateLabel = formatDateTime(reservation.date ?? reservation.starts_at, null);
              const scheduleLine = [dateLabel || null, reservation.time_slot || null].filter(Boolean).join(" · ");
              const canPay = canPayBooking(reservation);
              const awaitingReview =
                reservation.status === "awaiting_payment" && reservation.booking_bill && !reservation.booking_bill.can_submit_proof;
              const canCancel =
                reservation.timeframe === "upcoming" &&
                reservation.can_cancel !== false &&
                (reservation.status === "pending" || reservation.status === "awaiting_payment" || reservation.status === "confirmed");
              const cancelLabel =
                reservation.status === "pending" ? t("propertyMgmt.cancelRequest") : t("propertyMgmt.cancelReservation");

              return (
                <View key={reservation.id} style={[styles.card, isPast && styles.cardPast]}>
                  <View style={styles.cardHeader}>
                    <View style={styles.titleBlock}>
                      <Text style={[styles.cardTitle, isPast && styles.cardTitlePast]} numberOfLines={2}>
                        {amenityName}
                      </Text>
                      {reservation.status === "pending" ? (
                        <Text style={styles.pendingNote}>{t("propertyMgmt.statusPendingApproval")}</Text>
                      ) : null}
                      {reservation.status === "awaiting_payment" ? (
                        <Text style={styles.pendingNote}>
                          {awaitingReview
                            ? t("propertyMgmt.statusPaymentReview")
                            : t("propertyMgmt.statusAwaitingPaymentHint")}
                        </Text>
                      ) : null}
                      {reservation.status === "rejected" && reservation.rejection_reason ? (
                        <Text style={styles.pendingNote}>{reservation.rejection_reason}</Text>
                      ) : null}
                    </View>
                    <View style={[styles.statusPill, { backgroundColor: meta.bg }, isPast && styles.statusPillPast]}>
                      <Feather name={meta.icon} size={sf(11)} color={meta.color} />
                      <Text style={[styles.statusText, { color: meta.color }, isPast && styles.statusTextPast]}>
                        {t(meta.label)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.details}>
                    {selectedTab === "all" ? (
                      <View
                        style={[
                          styles.timeframeChip,
                          reservation.timeframe === "upcoming" ? styles.timeframeChipUpcoming : styles.timeframeChipPast,
                        ]}
                      >
                        <Feather
                          name={reservation.timeframe === "upcoming" ? "calendar" : "archive"}
                          size={sf(10)}
                          color={reservation.timeframe === "upcoming" ? "#0F766E" : "#64748B"}
                        />
                        <Text
                          style={[
                            styles.timeframeChipText,
                            reservation.timeframe === "upcoming"
                              ? styles.timeframeChipTextUpcoming
                              : styles.timeframeChipTextPast,
                          ]}
                        >
                          {timeframeLabels[reservation.timeframe]}
                        </Text>
                      </View>
                    ) : null}
                    <View style={styles.detailRow}>
                      <View style={[styles.detailIcon, isPast && styles.detailIconPast]}>
                        <Feather name="calendar" size={sf(13)} color={isPast ? "#94A3B8" : "#1B4F8A"} />
                      </View>
                      <Text style={[styles.detailText, isPast && styles.detailTextPast]}>
                        {scheduleLine || t("propertyMgmt.dateTBD")}
                      </Text>
                    </View>
                    {Number(reservation.booking_fee ?? 0) > 0 ? (
                      <View style={styles.detailRow}>
                        <View style={[styles.detailIcon, isPast && styles.detailIconPast]}>
                          <Feather name="credit-card" size={sf(13)} color={isPast ? "#94A3B8" : "#1B4F8A"} />
                        </View>
                        <Text style={[styles.detailText, isPast && styles.detailTextPast]}>
                          {t("propertyMgmt.bookingFee")}: ${Number(reservation.booking_fee).toFixed(Number(reservation.booking_fee) % 1 === 0 ? 0 : 2)}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {canPay ? (
                    <Pressable
                      style={({ pressed }) => [styles.payBtn, pressed && styles.pressed]}
                      onPress={() => setProofFor(reservation.booking_bill)}
                      accessibilityRole="button"
                      accessibilityLabel={t("propertyMgmt.makePayment")}
                    >
                      <View style={styles.cancelInner}>
                        <Feather name="credit-card" size={sf(15)} color="#FFFFFF" />
                        <Text style={styles.payText}>{t("propertyMgmt.makePayment")}</Text>
                      </View>
                    </Pressable>
                  ) : null}
                  {canCancel ? (
                    <Pressable
                      style={({ pressed }) => [
                        styles.cancelBtn,
                        cancellingId === reservation.id && styles.cancelBtnBusy,
                        pressed && cancellingId !== reservation.id && styles.pressed,
                      ]}
                      onPress={() => void handleCancel(reservation)}
                      disabled={cancellingId === reservation.id}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: cancellingId === reservation.id, busy: cancellingId === reservation.id }}
                      accessibilityLabel={cancelLabel}
                    >
                      <View style={styles.cancelInner}>
                        {cancellingId === reservation.id ? (
                          <ActivityIndicator color="#DC2626" size="small" />
                        ) : (
                          <>
                            <Feather name="x" size={sf(15)} color="#DC2626" />
                            <Text style={styles.cancelText}>{cancelLabel}</Text>
                          </>
                        )}
                      </View>
                    </Pressable>
                  ) : null}
                </View>
              );
            })
          )}

          {proofFor ? (
            <AmenityPaymentProofModal
              visible
              bill={proofFor}
              amenityId={proofFor.amenity_id}
              amenityName={proofFor.amenity_name}
              onClose={() => setProofFor(null)}
              onSubmitted={() => {
                setProofFor(null);
                load(true);
              }}
            />
          ) : null}

          {upcomingCount > 0 && selectedTab !== "past" ? (
            <View style={styles.reminderCompact} accessibilityRole="text">
              <Feather name="bell" size={sf(14)} color="#047857" style={styles.reminderCompactIcon} />
              <Text style={styles.reminderCompactText}>{t("propertyMgmt.autoRemindersMsg")}</Text>
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    backgroundColor: "#FFFFFF",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
    overflow: "visible",
    zIndex: 1,
  },
  tabScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  tabBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Property.gutter,
    paddingVertical: sw(12),
    gap: sw(8),
    minHeight: sw(56),
  },
  tab: {
    backgroundColor: "#F1F5F9",
    height: sw(36),
    paddingHorizontal: sw(14),
    borderRadius: sw(10),
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  tabActive: { backgroundColor: "#1B4F8A" },
  tabText: {
    fontFamily: Fonts.medium,
    fontSize: PropertyType.bodyMd,
    lineHeight: sf(16),
    color: "#4A5565",
    fontWeight: "500",
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  tabTextActive: { fontFamily: Fonts.bold, color: "#FFFFFF", fontWeight: "700" },
  content: { paddingHorizontal: Property.gutter, paddingTop: sw(16), gap: sw(12) },
  empty: { paddingVertical: sw(40), alignItems: "center", gap: sw(8) },
  emptyIcon: {
    width: sw(64),
    height: sw(64),
    borderRadius: sw(20),
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: sw(4),
  },
  emptyTitle: {
    fontFamily: Fonts.bold,
    fontSize: PropertyType.bodyMd,
    color: "#101828",
    fontWeight: "700",
  },
  emptyText: {
    fontFamily: Fonts.regular,
    fontSize: PropertyType.bodyMd,
    color: "#6A7282",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: sw(16),
    padding: sw(16),
    gap: sw(12),
    ...Platform.select({
      ios: {
        ...rnShadow({ color: "#0F172A", offset: { width: 0, height: 2 }, opacity: 0.05, radius: 8 }),
      },
      android: { elevation: 1 },
    }),
  },
  cardPast: {
    backgroundColor: "#F8FAFC",
    borderColor: "#E2E8F0",
    ...Platform.select({
      ios: { boxShadow: "none" },
      android: { elevation: 0 },
    }),
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: sw(10),
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    gap: sw(4),
  },
  cardTitle: {
    fontFamily: Fonts.bold,
    fontSize: sf(15),
    lineHeight: sf(20),
    color: "#0F172A",
    fontWeight: "700",
    textTransform: "capitalize",
  },
  cardTitlePast: {
    color: "#475569",
    fontWeight: "600",
  },
  pendingNote: {
    fontFamily: Fonts.medium,
    fontSize: PropertyType.caption,
    lineHeight: PropertyType.captionLine,
    color: "#B45309",
    fontWeight: "500",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: sw(4),
    paddingVertical: sw(5),
    paddingHorizontal: sw(9),
    borderRadius: 999,
    flexShrink: 0,
  },
  statusText: {
    fontFamily: Fonts.semiBold,
    fontSize: sf(11),
    lineHeight: sf(14),
    fontWeight: "600",
  },
  statusPillPast: { opacity: 0.82 },
  statusTextPast: { fontWeight: "500" },
  details: {
    gap: sw(6),
    paddingTop: sw(2),
  },
  timeframeChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: sw(4),
    paddingVertical: sw(4),
    paddingHorizontal: sw(9),
    borderRadius: 999,
    marginBottom: sw(4),
  },
  timeframeChipUpcoming: {
    backgroundColor: "#E7F8F4",
    borderWidth: 1,
    borderColor: "#99F6E4",
  },
  timeframeChipPast: {
    backgroundColor: "#F1F5F9",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  timeframeChipText: {
    fontFamily: Fonts.semiBold,
    fontSize: sf(10),
    lineHeight: sf(13),
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  timeframeChipTextUpcoming: { color: "#0F766E" },
  timeframeChipTextPast: { color: "#475569" },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: sw(10),
  },
  detailIcon: {
    width: sw(28),
    height: sw(28),
    borderRadius: sw(8),
    backgroundColor: "#D1FAF5",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  detailText: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.medium,
    fontSize: sf(13),
    lineHeight: sf(18),
    color: "#334155",
    fontWeight: "500",
  },
  detailIconPast: { backgroundColor: "#E8EDF3" },
  detailTextPast: { color: "#64748B", fontWeight: "400" },
  payBtn: {
    marginTop: sw(2),
    backgroundColor: "#1B4F8A",
    borderRadius: sw(12),
    minHeight: sw(44),
    paddingHorizontal: sw(14),
    justifyContent: "center",
    alignItems: "center",
  },
  payText: {
    fontFamily: Fonts.semiBold,
    fontSize: sf(13),
    lineHeight: sf(16),
    color: "#FFFFFF",
    fontWeight: "600",
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  cancelBtnBusy: { opacity: 0.72 },
  cancelBtn: {
    marginTop: sw(2),
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: sw(12),
    minHeight: sw(44),
    paddingHorizontal: sw(14),
    justifyContent: "center",
    alignItems: "center",
  },
  cancelInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sw(6),
  },
  cancelText: {
    fontFamily: Fonts.semiBold,
    fontSize: sf(13),
    lineHeight: sf(16),
    color: "#DC2626",
    fontWeight: "600",
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  pressed: { opacity: 0.88 },
  reminderCompact: {
    marginTop: sw(4),
    borderWidth: 1,
    borderColor: "#BBF7D0",
    borderRadius: sw(12),
    backgroundColor: "#F0FDF4",
    paddingVertical: sw(10),
    paddingHorizontal: sw(12),
    flexDirection: "row",
    alignItems: "center",
    gap: sw(8),
  },
  reminderCompactIcon: { flexShrink: 0 },
  reminderCompactText: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.medium,
    fontSize: sf(12),
    lineHeight: sf(16),
    color: "#15803D",
    fontWeight: "500",
  },
});
