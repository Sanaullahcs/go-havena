import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Platform,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../layout/screen-header";
import PropertyHubHero from "../property/property-hub-hero";
import PropertyHubSectionHeader from "../property/property-hub-section-header";
import PropertyHubStats from "../property/property-hub-stats";
import PropertyQuickGrid from "../property/property-quick-grid";
import { PropertyManagementRoutes, navigatePropertyHubRoute } from "../../constants/property-management-routes";
import { getCurrentRole } from "../../constants/role-session";
import { getCachedUser } from "../../services/auth-session";
import { usesKuickpay } from "../../utils/payment-provider";
import { isServiceRouteEnabled } from "../../constants/resident-features";
import { useSessionUser } from "../../hooks/use-session-user";
import { Layout } from "../../constants/tokens";
import { HOME_SCROLL_BOTTOM_PAD } from "../../constants/home-styles";
import { sw } from "../../utils/responsive";
import {
  PropertyHubTheme,
  getPropertyHubServices,
  filterPropertyServicesForViewer,
} from "../../constants/property-management-theme";
import {
  billingAccessFromUser,
  getCachedViewerBillingAccess,
  resolveViewerBillingAccess,
} from "../../services/property-services-api";
import {
  fetchMyBookings,
  fetchBookingInbox,
  fetchAdminAmenities,
} from "../../services/amenity-api";
import { rnShadow } from "../../utils/shadow";
import {
  countUpcomingReservations,
} from "../../utils/property-hub-activity";

const ROUTES = { ...PropertyManagementRoutes, HELP: "/screens/help" };

function billingContactFromSession(user) {
  if (getCurrentRole() === "admin") return false;
  const fromUser = billingAccessFromUser(user);
  if (fromUser) return fromUser.isBillingContact;
  return Boolean(getCachedViewerBillingAccess()?.isBillingContact);
}

function getInitialHubStats(isAdmin, t) {
  if (!isAdmin) return [];

  return [
    {
      id: "pending-reviews",
      label: t("services.amenityReviews"),
      value: "0",
      tone: "default",
      routeKey: "ADMIN_AMENITIES",
      variant: "amenityReview",
    },
  ];
}

export default function PropertyManagment() {
  const router = useRouter();
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const isWide = windowWidth >= 768;
  const contentMaxWidth = Math.min(windowWidth, isWide ? 720 : windowWidth);

  const sessionUser = useSessionUser();
  const [isAdmin, setIsAdmin] = useState(() => getCurrentRole() === "admin");
  const [isBillingContact, setIsBillingContact] = useState(
    () => billingContactFromSession(sessionUser ?? getCachedUser()),
  );
  const hubServices = useMemo(() => {
    const services = getPropertyHubServices(isAdmin, t);
    const visible = isAdmin
      ? services
      : filterPropertyServicesForViewer(services, { isBillingContact, kuickpay: usesKuickpay(sessionUser) });
    return visible.filter((item) => isServiceRouteEnabled(sessionUser, item.routeKey));
  }, [isAdmin, isBillingContact, sessionUser, t]);
  const showReservations = isServiceRouteEnabled(sessionUser, "MY_BOOKING");

  const [refreshing, setRefreshing] = useState(false);
  const [hubStats, setHubStats] = useState(() => getInitialHubStats(getCurrentRole() === "admin", t));
  const [bookingCounts, setBookingCounts] = useState({
    myReservationCount: 0,
    approveRequestCount: 0,
  });
  const refreshBillingAccess = useCallback(async ({ force = false } = {}) => {
    if (getCurrentRole() === "admin") {
      setIsBillingContact(false);
      return;
    }
    const known = billingAccessFromUser(getCachedUser());
    if (known) setIsBillingContact(known.isBillingContact);
    if (!force && known) return;
    try {
      const billingAccess = await resolveViewerBillingAccess({ force });
      setIsBillingContact(Boolean(billingAccess.isBillingContact));
    } catch {
      if (!known && !getCachedViewerBillingAccess()) setIsBillingContact(false);
    }
  }, []);

  useEffect(() => {
    setIsBillingContact(billingContactFromSession(sessionUser));
  }, [sessionUser]);

  const loadActivity = useCallback(async () => {
    const admin = getCurrentRole() === "admin";
    setIsAdmin(admin);
    if (admin) {
      setIsBillingContact(false);
    } else if (!billingAccessFromUser(getCachedUser())) {
      void refreshBillingAccess();
    }

    try {
      if (admin) {
        const [bookings, amenitiesRes, myBookings] = await Promise.all([
          fetchBookingInbox({ status: "pending" }).catch(() => []),
          fetchAdminAmenities({ review_status: "pending" }).catch(() => ({ data: [] })),
          fetchMyBookings().catch(() => []),
        ]);
        const pendingAmenities = amenitiesRes?.data ?? [];
        const pendingBookings = bookings ?? [];
        const upcomingCount = countUpcomingReservations(myBookings);
        setBookingCounts({
          myReservationCount: upcomingCount,
          approveRequestCount: pendingBookings.length,
        });
        setHubStats([
          {
            id: "pending-reviews",
            label: t("services.amenityReviews"),
            value: String(pendingAmenities.length),
            tone: pendingAmenities.length ? "pending" : "default",
            routeKey: "ADMIN_AMENITIES",
            variant: "amenityReview",
          },
        ]);
        return;
      }

      const [inbox, bookings] = await Promise.all([
        fetchBookingInbox({ status: "pending" }).catch(() => []),
        fetchMyBookings().catch(() => []),
      ]);

      const pendingCount = (inbox ?? []).length;
      const upcomingCount = countUpcomingReservations(bookings);

      setBookingCounts({
        myReservationCount: upcomingCount,
        approveRequestCount: pendingCount,
      });
      setHubStats([]);
    } catch {
      setBookingCounts({ myReservationCount: 0, approveRequestCount: 0 });
      setHubStats(getInitialHubStats(getCurrentRole() === "admin", t));
    } finally {
      setRefreshing(false);
    }
  }, [refreshBillingAccess, t]);

  useFocusEffect(
    useCallback(() => {
      void loadActivity();
    }, [loadActivity]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void refreshBillingAccess({ force: true });
    void loadActivity();
  }, [loadActivity, refreshBillingAccess]);

  const goTo = (routeKey) => {
    navigatePropertyHubRoute(router, routeKey, ROUTES);
  };

  const visibleHubStats = hubStats.filter((item) => isServiceRouteEnabled(sessionUser, item.routeKey));

  return (
    <SafeAreaView style={styles.container} edges={["left", "right"]}>
      <ScreenHeader
        layout="stacked"
        title={t("services.title")}
        subtitle={isAdmin ? t("services.adminSubtitle") : t("services.residentSubtitle")}
        showBack
        iconOnly
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { maxWidth: contentMaxWidth, alignSelf: isWide ? "center" : undefined, width: "100%" },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={PropertyHubTheme.teal}
          />
        }
      >
        {showReservations ? (
          <View style={styles.heroSection}>
            <PropertyHubHero
              isAdmin={isAdmin}
              onAction={goTo}
              reservationCount={bookingCounts.myReservationCount}
            />
          </View>
        ) : null}

        {isAdmin && visibleHubStats.length > 0 ? (
          <View style={styles.section}>
            <PropertyHubSectionHeader
              title={t("services.needsAttention")}
              subtitle={t("services.needsAttentionSub")}
            />
            <PropertyHubStats items={visibleHubStats} onAction={goTo} />
          </View>
        ) : null}

        {hubServices.length > 0 ? (
          <View style={styles.section}>
            <PropertyHubSectionHeader
              title={t("services.explore")}
              subtitle={
                isAdmin
                  ? t("services.exploreAdminSub")
                  : t("services.exploreResidentSub")
              }
            />
            <PropertyQuickGrid
              actions={hubServices}
              onAction={goTo}
              badges={{
                myReservationCount: bookingCounts.myReservationCount,
                approveRequestCount: bookingCounts.approveRequestCount,
              }}
            />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PropertyHubTheme.surface,
  },
  scrollContent: {
    paddingHorizontal: Layout.screenPadding,
    paddingTop: sw(10),
    paddingBottom: HOME_SCROLL_BOTTOM_PAD,
  },
  heroSection: {
    marginBottom: sw(20),
  },
  section: {
    marginBottom: sw(26),
  },
});
