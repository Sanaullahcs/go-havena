function text(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function associationStatus(unit) {
  return text(unit?.association_status);
}

export function ownershipStatus(unit) {
  return text(unit?.ownership_status);
}

export function occupancyOf(unit) {
  return text(unit?.occupancy);
}

function isAwayOccupancy(unit) {
  const occupancy = occupancyOf(unit);
  return occupancy === "rented" || occupancy === "vacant";
}

/**
 * My Units: a unit this person lives in, or a request to live there.
 * Rented-out and vacant ownership stays off this list.
 */
export function isWhereILive(unit) {
  const assoc = associationStatus(unit);
  const ownership = ownershipStatus(unit);
  const occupancy = occupancyOf(unit);

  if (assoc === "active") return true;

  if (assoc === "pending" || assoc === "rejected" || assoc === "invite") {
    if (isAwayOccupancy(unit)) return false;
    return true;
  }

  return ownership === "approved" && occupancy === "live_here";
}

/** Owner, tenant, or a resident request still with the admin. */
export function residenceRole(unit) {
  const assoc = associationStatus(unit);
  if (assoc === "rejected") return "rejected";
  if (assoc === "pending" || assoc === "invite") return "pending";
  if (ownershipStatus(unit) === "approved") return "owner";
  return "tenant";
}

export function canMoveOutOfHome(unit) {
  return (
    residenceRole(unit) === "owner" &&
    associationStatus(unit) === "active" &&
    ownershipStatus(unit) === "approved" &&
    Number(unit?.ownership_id) > 0
  );
}

export function hasPendingOwnershipWhileLiving(unit) {
  return isWhereILive(unit) && ownershipStatus(unit) === "pending";
}

export function viewerLivesInPortfolioUnit(unit, userId) {
  if (occupancyOf(unit) === "live_here") return true;
  if (userId == null || userId === "") return false;
  return (unit?.residents || []).some(
    (person) => String(person?.id) === String(userId) && text(person?.status) === "active",
  );
}

/** Pending request for a rented or empty unit that is not a home. */
export function isAwayOwnershipRequest(unit) {
  if (isWhereILive(unit)) return false;
  const assoc = associationStatus(unit);
  const ownership = ownershipStatus(unit);
  if (assoc !== "pending" && assoc !== "rejected" && ownership !== "pending") return false;
  return isAwayOccupancy(unit);
}

/**
 * Landlord menu for the community the user is acting in.
 * An approved rented or vacant unit in that community qualifies.
 * Living there as a resident, tenant, or owner-occupier does not.
 * Access in another community is ignored.
 */
export function hasLandlordDashboardAccess(user) {
  const scoped = user?.landlord_access;
  const activeId = Number(user?.active_context_community_id || 0);
  const scopedId = Number(scoped?.community_id || 0);
  if (scoped && typeof scoped.landlord_dashboard === "boolean") {
    if (!activeId || !scopedId || activeId === scopedId) {
      return Boolean(scoped.landlord_dashboard);
    }
  }

  const units = Array.isArray(user?.units) ? user.units : [];
  return units.some((unit) => {
    const unitCommunityId = Number(unit?.community_id || 0);
    if (activeId && unitCommunityId && unitCommunityId !== activeId) return false;
    const occupancy = occupancyOf(unit);
    return ownershipStatus(unit) === "approved" && (occupancy === "rented" || occupancy === "vacant");
  });
}

/** Landlord tab: rented or empty. A home marked "I live here" stays on My Units. */
export function isLandlordProperty(unit, userId) {
  if (!isAwayOccupancy(unit)) return false;
  if (userId == null || userId === "") return true;
  const livesHere = (unit?.residents || []).some(
    (person) => String(person?.id) === String(userId) && text(person?.status) === "active",
  );
  return !livesHere;
}

export function isPendingOwnershipClaim(claim, livedInUnitIds) {
  const unitId = Number(claim?.unit_id);
  if (!unitId) return true;
  return !livedInUnitIds?.has(unitId);
}

export function unwrapPortfolio(value) {
  if (!value || typeof value !== "object") return {};
  if (
    Array.isArray(value.landlord_units) ||
    Array.isArray(value.pending_claims) ||
    Array.isArray(value.owned_units) ||
    value.access
  ) {
    return value;
  }
  if (value.data && typeof value.data === "object") return unwrapPortfolio(value.data);
  return value;
}

function unitKey(unit) {
  return Number(unit?.unit_id ?? unit?.id) || 0;
}

/**
 * Rented and empty units, plus ownership claims that are still waiting.
 * Homes the user already lives in are left out.
 */
export function selectLandlordPlaces(portfolio, awayRequests = [], userId = null) {
  const data = unwrapPortfolio(portfolio);
  const livedIn = new Set();
  for (const unit of data.tenant_units ?? []) {
    const id = unitKey(unit);
    if (id) livedIn.add(id);
  }
  for (const unit of data.owned_units ?? []) {
    const id = unitKey(unit);
    if (id && occupancyOf(unit) === "live_here") livedIn.add(id);
  }

  const properties = [];
  const seen = new Set();
  const sources = [...(data.landlord_units ?? []), ...(data.access?.landlord_units ?? []), ...(data.owned_units ?? [])];
  for (const unit of sources) {
    const id = unitKey(unit);
    if (!id || seen.has(id) || livedIn.has(id) || !isLandlordProperty(unit, userId)) continue;
    seen.add(id);
    properties.push(unit);
  }

  const pending = [];
  const pendingSeen = new Set();
  for (const claim of data.pending_claims ?? []) {
    const id = unitKey(claim);
    if (id && (livedIn.has(id) || pendingSeen.has(id))) continue;
    if (id) pendingSeen.add(id);
    pending.push(claim);
  }
  for (const unit of awayRequests) {
    const id = unitKey(unit);
    if (!id || livedIn.has(id) || pendingSeen.has(id) || seen.has(id)) continue;
    pendingSeen.add(id);
    pending.push({
      id: `request-${id}`,
      unit_id: id,
      unit_number: unit.unit_number,
      occupancy: unit.occupancy,
    });
  }

  return { properties, pending };
}
