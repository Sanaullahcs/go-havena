"use client";

import { LandlordTenantRequestsView } from "@/components/landlord/landlord-tenant-requests-view";
import { useLandlordPortfolio } from "@/hooks/use-landlord-portfolio";

export default function LandlordTenantRequestsPage() {
  const { selectedCommunityId, load } = useLandlordPortfolio();

  return (
    <LandlordTenantRequestsView
      communityId={selectedCommunityId}
      onDecided={() => void load()}
    />
  );
}
