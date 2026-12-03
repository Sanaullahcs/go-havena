import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { KeyboardEvents } from "react-native-keyboard-controller";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import InternalScreenHeader from "../../../components/layout/internal-screen-header";
import LocaleTextInput from "../../../components/ui/locale-text-input";
import { Fonts } from "../../../constants/font";
import { useApiAction } from "../../../hooks/use-api-action";
import { claimLandlordOwnership, decideLandlordAdvisory, fetchLandlordAccess, fetchLandlordPortfolio, occupancyLabelKey, updateLandlordOccupancy } from "../../../services/landlord-api";
import { clearSession, getCommunityId } from "../../../services/auth-session";
import { useSessionUser } from "../../../hooks/use-session-user";
import { fetchCommunityUnits, fetchMyUnits } from "../../../services/property-services-api";
import { isAwayOwnershipRequest, selectLandlordPlaces, unwrapPortfolio } from "../../../utils/unit-places";
import { uploadUtilityBill } from "../../../services/profile-api";
import { pickImage } from "../../../utils/pickImage";
import { sf, sw } from "../../../utils/responsive";

const OCCUPANCIES = ["live_here", "rented", "vacant"];

function billPresentation(bill, t) {
  const label = String(bill?.label || "");
  if (label === "paid") return { text: t("landlord.billPaid"), bg: "#ECFDF5", color: "#047857" };
  if (label === "overdue") return { text: t("landlord.billOverdue"), bg: "#FEF2F2", color: "#B91C1C" };
  if (label === "unpaid") return { text: t("landlord.billUnpaid"), bg: "#FFFBEB", color: "#B45309" };
  return { text: t("landlord.billNone"), bg: "#F8FAFC", color: "#64748B" };
}

function visibleResidents(unit) {
  return (unit?.residents || []).filter((person) => person.status === "active" || person.status === "pending");
}

function occupancyTone(occupancy) {
  if (occupancy === "rented") return { bg: "#FFF7ED", text: "#C2410C", bar: "#F59E0B" };
  if (occupancy === "vacant") return { bg: "#F1F5F9", text: "#334155", bar: "#94A3B8" };
  if (occupancy === "live_here") return { bg: "#E7F8F4", text: "#0F766E", bar: "#0F766E" };
  return { bg: "#F8FAFC", text: "#64748B", bar: "#CBD5E1" };
}

export default function LandlordScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const sessionUser = useSessionUser();
  const { dialog, runAction, showSuccess } = useApiAction();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [portfolio, setPortfolio] = useState(null);
  const [claimOpen, setClaimOpen] = useState(false);
  const [unitNumber, setUnitNumber] = useState("");
  const [unitQuery, setUnitQuery] = useState("");
  const [isNewUnit, setIsNewUnit] = useState(false);
  const [occupancy, setOccupancy] = useState("rented");
  const [proofFile, setProofFile] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [awayRequests, setAwayRequests] = useState([]);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [section, setSection] = useState("units");
  const [rejecting, setRejecting] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState("");

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      try {
        const access = await fetchLandlordAccess();
        if (!access?.landlord_dashboard) {
          router.replace("/screens/my-units");
          return;
        }
        const [res, mine] = await Promise.all([
          fetchLandlordPortfolio(),
          fetchMyUnits().catch(() => ({ units: [] })),
        ]);
        setPortfolio(unwrapPortfolio(res?.data ?? res));
        setAwayRequests((mine.units || []).filter((unit) => isAwayOwnershipRequest(unit)));
      } catch (err) {
        if (err?.status === 403 || err?.code === "LANDLORD_NOT_ELIGIBLE") {
          router.replace("/screens/my-units");
          return;
        }
        await dialog.showError(t("landlord.title"), err?.message || String(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [dialog, router, t],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    if (!claimOpen) {
      setKeyboardHeight(0);
      return undefined;
    }

    const show = KeyboardEvents.addListener("keyboardWillShow", (event) => {
      setKeyboardHeight(Math.max(0, Number(event?.height) || 0));
    });
    const hide = KeyboardEvents.addListener("keyboardWillHide", () => {
      setKeyboardHeight(0);
    });

    return () => {
      show.remove();
      hide.remove();
      setKeyboardHeight(0);
    };
  }, [claimOpen]);

  const filteredCatalog = useMemo(() => {
    const query = unitQuery.trim().toLowerCase();
    if (!query) return catalog;
    return catalog.filter((row) => String(row.unit_number ?? "").toLowerCase().includes(query));
  }, [catalog, unitQuery]);

  async function openClaim() {
    setUnitNumber("");
    setUnitQuery("");
    setIsNewUnit(false);
    setOccupancy("rented");
    setProofFile(null);
    setClaimOpen(true);
    setCatalogLoading(true);
    try {
      const communityId = await getCommunityId();
      const rows = communityId ? await fetchCommunityUnits(communityId) : [];
      setCatalog((rows || []).filter((row) => row.kind !== "office"));
    } catch {
      setCatalog([]);
    } finally {
      setCatalogLoading(false);
    }
  }

  async function submitClaim() {
    const trimmed = unitNumber.trim();
    if (!trimmed) {
      await dialog.showError(t("landlord.title"), t("landlord.unitRequired"));
      return;
    }

    await runAction({
      action: async () => {
        if (!proofFile?.uri) {
          throw new Error(t("landlord.proofRequired"));
        }
        const uploaded = await uploadUtilityBill(proofFile.uri, proofFile);
        const proofUrl = uploaded?.data?.utility_bill_url;
        if (!proofUrl) throw new Error(t("landlord.proofRequired"));
        const exists = catalog.some(
          (row) => String(row.unit_number ?? "").trim().toLowerCase() === trimmed.toLowerCase(),
        );
        return claimLandlordOwnership({
          unit_number: trimmed,
          is_new_unit: !exists,
          occupancy,
          proof_url: proofUrl,
        });
      },
      successTitle: t("landlord.claimSent"),
      onSuccess: async () => {
        setClaimOpen(false);
        setUnitNumber("");
        await load({ silent: true });
      },
    });
  }

  async function changeOccupancy(ownershipId, occupancy) {
    const message =
      occupancy === "live_here"
        ? t("landlord.moveInBody")
        : occupancy === "vacant"
          ? t("landlord.markVacantBody")
          : t("landlord.markRentedBody");
    const confirmed = await dialog.showConfirm(t("landlord.title"), message, {
      confirmLabel: t("common.confirm"),
      cancelLabel: t("common.cancel"),
    });
    if (confirmed !== "confirm") return;

    await runAction({
      action: () => updateLandlordOccupancy(ownershipId, occupancy),
      silentSuccess: true,
      onSuccess: async (result) => {
        const revoked = Boolean(result?.landlord_access_revoked || result?.data?.landlord_access_revoked);
        if (revoked) {
          await dialog.showError(
            t("landlord.accessEndedTitle", { defaultValue: "Landlord access ended" }),
            t("landlord.accessEndedBody", {
              defaultValue: "This was your last approved rented or vacant unit. You are no longer eligible for the Landlord Dashboard, so you will be signed out.",
            }),
          );
          await clearSession({ keepBiometricUnlock: false });
          router.replace("/screens/login");
          return;
        }
        await showSuccess(
          t("landlord.occupancyUpdated"),
          occupancy === "live_here" ? t("landlord.movedInBody") : t("landlord.occupancySavedBody"),
        );
        await load({ silent: true });
      },
    });
  }

  async function acceptRequest(review) {
    const name = review.display_name || review.email || t("landlord.tenantRequestPerson");
    const confirmed = await dialog.showConfirm(
      t("landlord.tenantRequestAcceptTitle"),
      t("landlord.tenantRequestAcceptBody", { name, unit: review.unit_number }),
      { confirmLabel: t("landlord.advisoryApprove"), cancelLabel: t("common.cancel") },
    );
    if (confirmed !== "confirm") return;

    await runAction({
      action: () => decideLandlordAdvisory(review.id, "approved"),
      successTitle: t("landlord.tenantRequestAccepted"),
      onSuccess: async () => {
        await load({ silent: true });
      },
    });
  }

  function openReject(review) {
    setRejecting(review);
    setRejectReason("");
    setRejectError("");
  }

  async function submitReject() {
    const reason = rejectReason.trim();
    if (!reason) {
      setRejectError(t("landlord.tenantRequestReasonRequired"));
      return;
    }
    const review = rejecting;
    if (!review) return;

    await runAction({
      action: () => decideLandlordAdvisory(review.id, "rejected", reason),
      successTitle: t("landlord.tenantRequestRejected"),
      onSuccess: async () => {
        setRejecting(null);
        setRejectReason("");
        await load({ silent: true });
      },
    });
  }

  const userId = sessionUser?.id ?? null;
  const access = portfolio?.access;
  const places = useMemo(
    () => selectLandlordPlaces(portfolio, awayRequests, userId),
    [portfolio, awayRequests, userId],
  );
  const units = places.properties;
  const pending = places.pending;
  const propertyCount = units.length + pending.length;
  const requests = portfolio?.advisory_reviews || [];

  return (
    <SafeAreaView style={styles.screen} edges={["left", "right"]}>
      <InternalScreenHeader title={t("landlord.title")} onBack={() => router.back()} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: sw(16) }]}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load({ silent: true });
            }}
          />
        }
      >
        <View style={styles.hero}>
          <Text style={styles.heroEyebrow}>{t("landlord.eyebrow")}</Text>
          <Text style={styles.heroTitle}>
            {t("landlord.registeredCount", {
              count: propertyCount,
              defaultValue_one: "{{count}} property",
              defaultValue_other: "{{count}} properties",
            })}
          </Text>
          <Text style={styles.heroBody}>{t("landlord.subtitle")}</Text>
        </View>

        <View style={styles.tabRow}>
          <Pressable
            style={[styles.tab, section === "units" && styles.tabOn]}
            onPress={() => setSection("units")}
          >
            <Text style={[styles.tabText, section === "units" && styles.tabTextOn]}>{t("landlord.tabUnits")}</Text>
          </Pressable>
          <Pressable
            style={[styles.tab, section === "requests" && styles.tabOn]}
            onPress={() => setSection("requests")}
          >
            <Text style={[styles.tabText, section === "requests" && styles.tabTextOn]}>{t("landlord.tabRequests")}</Text>
            {requests.length > 0 ? (
              <View style={styles.tabCount}>
                <Text style={styles.tabCountText}>{requests.length}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginTop: sw(24) }} color="#0F766E" />
        ) : section === "requests" ? (
          requests.length === 0 ? (
            <View style={styles.empty}>
              <Feather name="user" size={28} color="#94A3B8" />
              <Text style={styles.emptyTitle}>{t("landlord.tenantRequestsEmptyTitle")}</Text>
              <Text style={styles.emptyBody}>{t("landlord.tenantRequestsEmptyBody")}</Text>
            </View>
          ) : (
            <View style={styles.list}>
              {requests.map((review) => (
                <View key={review.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={styles.iconWrap}>
                      <Feather name="user" size={18} color="#0F766E" />
                    </View>
                    <Text style={styles.unitNumber}>
                      {t("nav.unit", { number: review.unit_number })}
                    </Text>
                  </View>
                  <View style={styles.detailPanel}>
                    <View style={styles.detailBlock}>
                      <Text style={styles.detailLabel}>{t("landlord.tenantRequestPerson")}</Text>
                      <Text style={styles.detailText}>{review.display_name || review.email}</Text>
                    </View>
                    <Text style={styles.detailText}>{t("landlord.advisoryHint")}</Text>
                  </View>
                  <View style={styles.moveRow}>
                    <Pressable style={styles.moveBtn} onPress={() => void acceptRequest(review)}>
                      <Text style={styles.moveBtnText}>{t("landlord.advisoryApprove")}</Text>
                    </Pressable>
                    <Pressable style={styles.moveBtn} onPress={() => openReject(review)}>
                      <Text style={[styles.moveBtnText, { color: "#B91C1C" }]}>{t("landlord.advisoryReject")}</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          )
        ) : propertyCount === 0 ? (
          <View style={styles.empty}>
            <Feather name="layers" size={28} color="#94A3B8" />
            <Text style={styles.emptyTitle}>{t("landlord.emptyTitle")}</Text>
            <Text style={styles.emptyBody}>{t("landlord.emptyBody")}</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {pending.map((claim) => {
              const tone = occupancyTone(claim.occupancy);
              const status = {
                bg: "#FFFBEB",
                text: "#B45309",
                label: t("landlord.statusPending", { defaultValue: "Waiting for approval" }),
              };
              return (
                <View key={`claim-${claim.id}`} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={styles.iconWrap}>
                      <Feather name="home" size={18} color="#0F766E" />
                    </View>
                    <Text style={styles.unitNumber}>{t("nav.unit", { number: claim.unit_number })}</Text>
                  </View>
                  <View style={styles.detailPanel}>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>{t("landlord.occupancyLabel")}</Text>
                      <View style={[styles.badge, { backgroundColor: tone.bg }]}>
                        <Text style={[styles.badgeText, { color: tone.text }]}>{t(occupancyLabelKey(claim.occupancy))}</Text>
                      </View>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>{t("landlord.statusLabel", { defaultValue: "Status" })}</Text>
                      <View style={[styles.badge, { backgroundColor: status.bg }]}>
                        <Text style={[styles.badgeText, { color: status.text }]}>{status.label}</Text>
                      </View>
                    </View>
                    <View style={styles.detailBlock}>
                      <Text style={styles.detailText}>{t("landlord.pendingClaimBody")}</Text>
                    </View>
                  </View>
                </View>
              );
            })}

            {units.map((unit) => {
              const people = visibleResidents(unit);
              const bill = billPresentation(unit.bill_status, t);
              const tone = occupancyTone(unit.occupancy);
              const residentText = unit.occupancy === "vacant" || people.length === 0
                ? t("landlord.noResidentsYet")
                : people.map((person) => person.name || person.email).filter(Boolean).join(", ");
              const billingName = unit.billing_contact?.name;
              return (
                <View key={unit.unit_id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={styles.iconWrap}>
                      <Feather name="home" size={18} color="#0F766E" />
                    </View>
                    <Text style={styles.unitNumber}>{t("nav.unit", { number: unit.unit_number })}</Text>
                  </View>
                  <View style={styles.detailPanel}>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>{t("landlord.occupancyLabel")}</Text>
                      <View style={[styles.badge, { backgroundColor: tone.bg }]}>
                        <Text style={[styles.badgeText, { color: tone.text }]}>{t(occupancyLabelKey(unit.occupancy))}</Text>
                      </View>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>{t("landlord.statusLabel", { defaultValue: "Status" })}</Text>
                      <View style={[styles.badge, { backgroundColor: "#ECFDF5" }]}>
                        <Text style={[styles.badgeText, { color: "#047857" }]}>
                          {t("landlord.statusApproved", { defaultValue: "Approved" })}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>{t("landlord.billLabel", { defaultValue: "Bills" })}</Text>
                      <View style={[styles.badge, { backgroundColor: bill.bg }]}>
                        <Text style={[styles.badgeText, { color: bill.color }]}>
                          {bill.text}{unit.bill_status?.detail === "view_only" ? ` · ${t("landlord.viewOnlyBadge")}` : ""}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.detailBlock}>
                      <Text style={styles.detailLabel}>{t("myUnits.residentsLabel")}</Text>
                      <Text style={styles.detailText}>{residentText}</Text>
                    </View>
                    <View style={styles.detailBlock}>
                      <Text style={styles.detailLabel}>{t("myUnits.billingContactLabel")}</Text>
                      <Text style={[styles.detailText, !billingName && styles.detailMuted]}>
                        {billingName
                          ? t("landlord.billingContact", { name: billingName })
                          : t("myUnits.noBillingContact")}
                      </Text>
                    </View>
                  </View>

                  {unit.occupancy === "vacant" ? (
                    <View style={styles.moveRow}>
                      <Pressable
                        style={styles.moveBtn}
                        onPress={() => void changeOccupancy(unit.ownership_id, "live_here")}
                      >
                        <Text style={styles.moveBtnText}>{t("landlord.moveIn")}</Text>
                      </Pressable>
                      <Pressable
                        style={styles.moveBtn}
                        onPress={() => void changeOccupancy(unit.ownership_id, "rented")}
                      >
                        <Text style={styles.moveBtnText}>{t("landlord.markRented")}</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {section === "units" ? (
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, sw(12)) }]}>
        <Pressable style={styles.cta} onPress={() => void openClaim()}>
          <Feather name="plus" size={18} color="#FFFFFF" />
          <Text style={styles.ctaText}>
            {access?.landlord_dashboard ? t("landlord.addProperty") : t("landlord.becomeCta")}
          </Text>
        </Pressable>
      </View>
      ) : null}

      <Modal visible={Boolean(rejecting)} animationType="fade" transparent onRequestClose={() => setRejecting(null)}>
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmCard}>
            <Text style={styles.modalTitle}>{t("landlord.tenantRequestRejectTitle")}</Text>
            <Text style={styles.modalBody}>
              {t("landlord.tenantRequestRejectBody", {
                name: rejecting?.display_name || rejecting?.email || t("landlord.tenantRequestPerson"),
                unit: rejecting?.unit_number,
              })}
            </Text>
            <LocaleTextInput
              style={[styles.input, styles.reasonInput]}
              value={rejectReason}
              onChangeText={(text) => {
                setRejectReason(text);
                if (text.trim()) setRejectError("");
              }}
              placeholder={t("landlord.tenantRequestReasonPlaceholder")}
              multiline
            />
            {rejectError ? <Text style={styles.reasonError}>{rejectError}</Text> : null}
            <View style={styles.moveRow}>
              <Pressable style={styles.moveBtn} onPress={() => setRejecting(null)}>
                <Text style={styles.moveBtnText}>{t("common.cancel")}</Text>
              </Pressable>
              <Pressable style={styles.moveBtn} onPress={() => void submitReject()}>
                <Text style={[styles.moveBtnText, { color: "#B91C1C" }]}>{t("landlord.advisoryReject")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={claimOpen} animationType="slide" transparent onRequestClose={() => setClaimOpen(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setClaimOpen(false)} />
          <View
            style={[
              styles.modalCard,
              {
                marginBottom: keyboardHeight,
                maxHeight: Math.max(280, windowHeight - keyboardHeight - insets.top - sw(12)),
                paddingBottom: keyboardHeight > 0 ? sw(12) : Math.max(insets.bottom, sw(16)),
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t("landlord.claimTitle")}</Text>
              <Pressable onPress={() => setClaimOpen(false)} hitSlop={12}>
                <Feather name="x" size={20} color="#64748B" />
              </Pressable>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              bounces={false}
              contentContainerStyle={styles.modalScroll}
            >
              <Text style={styles.modalBody}>{t("landlord.claimBody")}</Text>
              <Text style={styles.fieldLabel}>{t("landlord.unitField")}</Text>
              <View style={styles.modeRow}>
                <Pressable
                  style={[styles.modeChip, !isNewUnit && styles.modeChipOn]}
                  onPress={() => {
                    setIsNewUnit(false);
                    setUnitNumber("");
                  }}
                >
                  <Text style={[styles.modeText, !isNewUnit && styles.modeTextOn]}>{t("landlord.existingUnit")}</Text>
                </Pressable>
                <Pressable
                  style={[styles.modeChip, isNewUnit && styles.modeChipOn]}
                  onPress={() => {
                    setIsNewUnit(true);
                    setUnitNumber("");
                    setUnitQuery("");
                  }}
                >
                  <Text style={[styles.modeText, isNewUnit && styles.modeTextOn]}>{t("landlord.newUnit")}</Text>
                </Pressable>
              </View>

              {isNewUnit ? (
                <LocaleTextInput
                  style={styles.input}
                  value={unitNumber}
                  onChangeText={setUnitNumber}
                  placeholder={t("landlord.newUnitPlaceholder")}
                  autoCapitalize="characters"
                  returnKeyType="done"
                />
              ) : (
                <>
                  <View style={styles.searchRow}>
                    <Feather name="search" size={16} color="#64748B" />
                    <LocaleTextInput
                      style={styles.searchInput}
                      value={unitQuery}
                      onChangeText={setUnitQuery}
                      placeholder={t("landlord.searchUnits")}
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="search"
                    />
                  </View>
                  <ScrollView
                    style={styles.catalogList}
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                  >
                    {catalogLoading ? (
                      <ActivityIndicator color="#1B4F8A" style={{ marginVertical: sw(16) }} />
                    ) : filteredCatalog.length === 0 ? (
                      <Text style={styles.catalogEmpty}>{t("landlord.noUnits")}</Text>
                    ) : (
                      filteredCatalog.map((row) => {
                        const selected = unitNumber === row.unit_number;
                        return (
                          <Pressable
                            key={row.id ?? row.unit_number}
                            style={[styles.catalogRow, selected && styles.catalogRowOn]}
                            onPress={() => setUnitNumber(row.unit_number)}
                          >
                            <Text style={[styles.catalogText, selected && styles.catalogTextOn]}>
                              {row.unit_number}
                            </Text>
                            {selected ? <Feather name="check" size={16} color="#1B4F8A" /> : null}
                          </Pressable>
                        );
                      })
                    )}
                  </ScrollView>
                </>
              )}

              <Pressable
                style={styles.toggleRow}
                onPress={() =>
                  pickImage((file) => setProofFile(file), { documentPick: true, allowCamera: true })
                }
              >
                <Feather name="paperclip" size={18} color="#1B4F8A" />
                <Text style={styles.toggleText}>
                  {proofFile?.name || proofFile?.uri ? t("landlord.proofAttached") : t("landlord.attachProof")}
                </Text>
              </Pressable>
              <Text style={styles.fieldLabel}>{t("landlord.occupancyLabel")}</Text>
              <View style={styles.occRow}>
                {OCCUPANCIES.map((key) => (
                  <Pressable
                    key={key}
                    style={[styles.occChip, occupancy === key && styles.occChipActive]}
                    onPress={() => setOccupancy(key)}
                  >
                    <Text style={[styles.occChipText, occupancy === key && styles.occChipTextActive]}>
                      {t(occupancyLabelKey(key))}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.modalActions}>
                <Pressable style={styles.cancelBtn} onPress={() => setClaimOpen(false)}>
                  <Text style={styles.cancelText}>{t("common.cancel")}</Text>
                </Pressable>
                <Pressable style={styles.submitBtn} onPress={() => void submitClaim()}>
                  <Text style={styles.submitText}>{t("landlord.submitClaim")}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  scroll: { flex: 1 },
  scrollContent: { padding: sw(16) },
  tabRow: {
    flexDirection: "row",
    gap: sw(8),
    marginBottom: sw(14),
  },
  tab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sw(6),
    borderRadius: sw(12),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
    paddingVertical: sw(10),
  },
  tabOn: { backgroundColor: "#E7F8F4", borderColor: "#0F766E" },
  tabText: { fontFamily: Fonts.medium, fontSize: sf(13), color: "#64748B" },
  tabTextOn: { fontFamily: Fonts.semiBold, color: "#0F766E" },
  tabCount: {
    minWidth: sw(18),
    height: sw(18),
    borderRadius: sw(9),
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0F766E",
  },
  tabCountText: { fontFamily: Fonts.bold, fontSize: sf(10), color: "#FFFFFF" },
  confirmBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: sw(20),
  },
  confirmCard: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: sw(18),
    padding: sw(18),
  },
  reasonInput: { minHeight: sw(88), textAlignVertical: "top" },
  reasonError: {
    fontFamily: Fonts.medium,
    fontSize: sf(12),
    color: "#B91C1C",
    marginTop: -sw(4),
    marginBottom: sw(8),
  },
  hero: {
    backgroundColor: "#F0FDFA",
    borderRadius: sw(18),
    padding: sw(16),
    marginBottom: sw(16),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#CCFBF1",
  },
  heroEyebrow: {
    fontFamily: Fonts.semiBold,
    fontSize: sf(11),
    color: "#0F766E",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  heroTitle: {
    marginTop: sw(6),
    fontFamily: Fonts.bold,
    fontSize: sf(22),
    color: "#0F172A",
  },
  heroBody: {
    marginTop: sw(4),
    fontFamily: Fonts.regular,
    fontSize: sf(13),
    color: "#64748B",
    lineHeight: sf(18),
  },
  list: { gap: sw(10) },
  footer: {
    paddingHorizontal: sw(16),
    paddingTop: sw(12),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
  },
  cta: {
    backgroundColor: "#0F766E",
    borderRadius: sw(14),
    minHeight: sw(48),
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: sw(8),
  },
  ctaText: { fontFamily: Fonts.semiBold, fontSize: sf(14), color: "#FFFFFF" },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: sw(8),
    backgroundColor: "#FFFBEB",
    padding: sw(12),
    borderRadius: sw(12),
    marginBottom: sw(10),
  },
  bannerText: { flex: 1, fontFamily: Fonts.medium, fontSize: sf(13), color: "#B45309" },
  empty: { alignItems: "center", paddingVertical: sw(40), gap: sw(8) },
  emptyTitle: { fontFamily: Fonts.semiBold, fontSize: sf(16), color: "#0F172A" },
  emptyBody: { fontFamily: Fonts.regular, fontSize: sf(13), color: "#64748B", textAlign: "center", paddingHorizontal: sw(24) },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: sw(16),
    padding: sw(14),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: sw(12),
    marginBottom: sw(12),
  },
  iconWrap: {
    width: sw(40),
    height: sw(40),
    borderRadius: sw(12),
    backgroundColor: "#F0FDFA",
    alignItems: "center",
    justifyContent: "center",
  },
  unitNumber: { flex: 1, fontFamily: Fonts.bold, fontSize: sf(16), color: "#0F172A" },
  detailPanel: {
    borderRadius: sw(12),
    backgroundColor: "#F8FAFC",
    padding: sw(12),
    gap: sw(10),
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sw(12),
  },
  detailBlock: { gap: sw(4) },
  detailLabel: { fontFamily: Fonts.semiBold, fontSize: sf(12), color: "#475569" },
  detailText: { fontFamily: Fonts.regular, fontSize: sf(13), color: "#334155", lineHeight: sf(18) },
  detailMuted: { color: "#94A3B8", fontStyle: "italic" },
  badge: {
    borderRadius: 999,
    paddingHorizontal: sw(10),
    paddingVertical: sw(4),
    flexShrink: 1,
  },
  badgeText: { fontFamily: Fonts.semiBold, fontSize: sf(11) },
  moveRow: { marginTop: sw(12), flexDirection: "row", gap: sw(8) },
  moveBtn: {
    flex: 1,
    borderRadius: sw(12),
    backgroundColor: "#F0FDFA",
    paddingVertical: sw(10),
    alignItems: "center",
  },
  moveBtnText: { fontFamily: Fonts.semiBold, fontSize: sf(12), color: "#0F766E" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.45)", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: "#fff",
    borderTopLeftRadius: sw(18),
    borderTopRightRadius: sw(18),
    paddingHorizontal: sw(20),
    paddingTop: sw(16),
    maxHeight: "88%",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: sw(4),
  },
  modalScroll: { paddingBottom: sw(12) },
  modalTitle: { fontFamily: Fonts.bold, fontSize: sf(18), color: "#0F172A" },
  modalBody: { fontFamily: Fonts.regular, fontSize: sf(14), color: "#64748B", marginTop: sw(6), marginBottom: sw(12) },
  input: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: sw(12),
    paddingHorizontal: sw(12),
    paddingVertical: sw(10),
    fontFamily: Fonts.regular,
    fontSize: sf(15),
    marginBottom: sw(10),
  },
  modeRow: { flexDirection: "row", gap: sw(8), marginBottom: sw(10) },
  modeChip: {
    flex: 1,
    alignItems: "center",
    paddingVertical: sw(10),
    borderRadius: sw(12),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  modeChipOn: { backgroundColor: "#E8F0F7", borderColor: "#1B4F8A" },
  modeText: { fontFamily: Fonts.medium, fontSize: sf(13), color: "#64748B" },
  modeTextOn: { fontFamily: Fonts.semiBold, color: "#1B4F8A" },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: sw(8),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: sw(12),
    paddingHorizontal: sw(12),
    marginBottom: sw(8),
  },
  searchInput: {
    flex: 1,
    paddingVertical: sw(10),
    fontFamily: Fonts.regular,
    fontSize: sf(15),
    color: "#0F172A",
  },
  catalogList: { maxHeight: sw(180), marginBottom: sw(10) },
  catalogEmpty: {
    fontFamily: Fonts.regular,
    fontSize: sf(13),
    color: "#64748B",
    paddingVertical: sw(12),
  },
  catalogRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: sw(12),
    paddingHorizontal: sw(12),
    borderRadius: sw(10),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: sw(6),
  },
  catalogRowOn: { backgroundColor: "#E8F0F7", borderColor: "#1B4F8A" },
  catalogText: { fontFamily: Fonts.medium, fontSize: sf(14), color: "#0F172A" },
  catalogTextOn: { fontFamily: Fonts.semiBold, color: "#1B4F8A" },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: sw(8), marginBottom: sw(12) },
  toggleText: { fontFamily: Fonts.medium, fontSize: sf(14), color: "#334155" },
  fieldLabel: { fontFamily: Fonts.semiBold, fontSize: sf(13), color: "#334155", marginBottom: sw(8) },
  occRow: { flexDirection: "row", flexWrap: "wrap", gap: sw(8), marginBottom: sw(16) },
  occChip: {
    paddingHorizontal: sw(12),
    paddingVertical: sw(8),
    borderRadius: sw(20),
    borderWidth: 1,
    borderColor: "#CBD5E1",
  },
  occChipActive: { backgroundColor: "#E8F0F7", borderColor: "#1B4F8A" },
  occChipText: { fontFamily: Fonts.medium, fontSize: sf(12), color: "#475569" },
  occChipTextActive: { color: "#1B4F8A" },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: sw(12), marginTop: sw(8) },
  cancelBtn: { paddingVertical: sw(10), paddingHorizontal: sw(14) },
  cancelText: { fontFamily: Fonts.medium, fontSize: sf(14), color: "#64748B" },
  submitBtn: { backgroundColor: "#1B4F8A", paddingVertical: sw(10), paddingHorizontal: sw(18), borderRadius: sw(10) },
  submitText: { fontFamily: Fonts.semiBold, fontSize: sf(14), color: "#fff" },
});
