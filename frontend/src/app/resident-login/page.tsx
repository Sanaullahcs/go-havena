"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function ResidentLoginRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const legacyToken = searchParams.get("staff_invite");
    if (legacyToken) {
      router.replace(`/staff-invite?token=${encodeURIComponent(legacyToken)}`);
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    params.delete("portal");
    const qs = params.toString();
    router.replace(qs ? `/login?${qs}` : "/login");
  }, [router, searchParams]);

  return <div className="min-h-dvh bg-[#f4f6fb]" />;
}

export default function ResidentLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#f4f6fb]" />}>
      <ResidentLoginRedirect />
    </Suspense>
  );
}
