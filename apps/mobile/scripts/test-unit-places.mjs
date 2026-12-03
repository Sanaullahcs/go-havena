import assert from "node:assert/strict";
import {
  canMoveOutOfHome,
  isAwayOwnershipRequest,
  hasLandlordDashboardAccess,
  isLandlordProperty,
  isPendingOwnershipClaim,
  isWhereILive,
  residenceRole,
  selectLandlordPlaces,
} from "../utils/unit-places.js";

const ownerHome = {
  association_status: "active",
  ownership_status: "approved",
  occupancy: "live_here",
  ownership_id: 9,
};
const tenantHome = { association_status: "active", occupancy: null };
const pendingJoin = { association_status: "pending", occupancy: null };
const rentedOwned = { association_status: "ownership", ownership_status: "approved", occupancy: "rented" };
const vacantOwned = { association_status: "ownership", ownership_status: "approved", occupancy: "vacant" };
const pendingClaim = { association_status: "ownership", ownership_status: "pending", occupancy: "vacant" };
const pendingAwayPackage = { association_status: "pending", occupancy: "rented", ownership_status: "pending" };
const syncedOwner = { association_status: "ownership", ownership_status: "approved", occupancy: "live_here", ownership_id: 4 };

assert.equal(isWhereILive(ownerHome), true);
assert.equal(isWhereILive(tenantHome), true);
assert.equal(isWhereILive(pendingJoin), true);
assert.equal(isWhereILive(syncedOwner), true);
assert.equal(isWhereILive(rentedOwned), false);
assert.equal(isWhereILive(vacantOwned), false);
assert.equal(isWhereILive(pendingClaim), false);
assert.equal(isWhereILive(pendingAwayPackage), false);
assert.equal(isAwayOwnershipRequest(pendingAwayPackage), true);
assert.equal(isAwayOwnershipRequest(ownerHome), false);

assert.equal(residenceRole(ownerHome), "owner");
assert.equal(residenceRole(tenantHome), "tenant");
assert.equal(residenceRole(pendingJoin), "pending");
assert.equal(canMoveOutOfHome(ownerHome), true);
assert.equal(canMoveOutOfHome(tenantHome), false);

const livedInWhileMarkedRented = {
  occupancy: "rented",
  residents: [{ id: 22, status: "active" }],
};
assert.equal(isLandlordProperty(rentedOwned, 22), true);
assert.equal(isLandlordProperty(vacantOwned, 22), true);
assert.equal(isLandlordProperty({ occupancy: "live_here", residents: [] }, 22), false);
assert.equal(isLandlordProperty(livedInWhileMarkedRented, 22), false);

assert.equal(hasLandlordDashboardAccess({ units: [rentedOwned] }), true);
assert.equal(hasLandlordDashboardAccess({ units: [vacantOwned] }), true);
assert.equal(hasLandlordDashboardAccess({ units: [ownerHome, pendingClaim] }), false);
assert.equal(hasLandlordDashboardAccess({ units: [ownerHome, rentedOwned] }), true);
assert.equal(hasLandlordDashboardAccess(null), false);
assert.equal(
  hasLandlordDashboardAccess({
    active_context_community_id: 2,
    landlord_access: { community_id: 2, landlord_dashboard: false, owner_occupied_only: true },
    units: [rentedOwned],
  }),
  false,
);
assert.equal(
  hasLandlordDashboardAccess({
    active_context_community_id: 1,
    landlord_access: { community_id: 1, landlord_dashboard: true },
    units: [ownerHome],
  }),
  true,
);

const lived = new Set([3]);
assert.equal(isPendingOwnershipClaim({ unit_id: 8, occupancy: "vacant" }, lived), true);
assert.equal(isPendingOwnershipClaim({ unit_id: 3, occupancy: "live_here" }, lived), false);

const places = selectLandlordPlaces(
  {
    landlord_units: [
      { unit_id: 3, unit_number: "201", occupancy: "rented", residents: [{ id: 3, status: "active" }] },
    ],
    owned_units: [
      { unit_id: 3, unit_number: "201", occupancy: "rented" },
      { unit_id: 15, unit_number: "775", occupancy: "live_here" },
    ],
    tenant_units: [{ unit_id: 17, unit_number: "2221", occupancy: "live_here" }],
    pending_claims: [
      { id: 4, unit_id: 18, unit_number: "222", occupancy: "vacant" },
      { id: 3, unit_id: 16, unit_number: "002", occupancy: "live_here" },
    ],
  },
  [],
  22,
);
assert.deepEqual(places.properties.map((unit) => unit.unit_number), ["201"]);
assert.deepEqual(places.pending.map((claim) => claim.unit_number), ["222", "002"]);

console.log("All unit place tests passed.");
