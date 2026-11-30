"use client";

import Image from "next/image";

const ART_SRC = "/dashboard/community-hero-art.webp";

export type DashboardHeroArtTone = "system" | "community" | "resident";

const TONE_GLOW: Record<DashboardHeroArtTone, string> = {
  system: "from-[#1B4F8A]/14 via-[#38BDF8]/10 to-transparent",
  community: "from-[#14B8A6]/14 via-[#BAE6FD]/10 to-transparent",
  resident: "from-[#059669]/14 via-[#99F6E4]/10 to-transparent",
};

const SIZE_CLASS = {
  ribbon: "h-[4.75rem] w-[min(46vw,15.5rem)] sm:h-[5.5rem] sm:w-[min(42vw,17.5rem)]",
  default: "h-[6.75rem] w-[min(50vw,19rem)] sm:h-[7.75rem] sm:w-[min(44vw,21rem)]",
  tall: "h-[9.25rem] w-[min(54vw,24rem)] sm:h-[11rem] sm:w-[min(48vw,26rem)] lg:h-[12.25rem] lg:w-[28rem]",
} as const;

export function DashboardHeroArt({
  tone = "community",
  size = "default",
  bleedTop = false,
  fit = "fixed",
  className = "",
}: {
  tone?: DashboardHeroArtTone;
  size?: keyof typeof SIZE_CLASS;
  bleedTop?: boolean;
  /** `hero` = full artwork in the band above the filter row (community dashboard). */
  fit?: "fixed" | "hero";
  className?: string;
}) {
  const heroBand = fit === "hero" && size === "tall";

  return (
    <div
      className={[
        "pointer-events-none absolute z-0 select-none",
        heroBand
          ? "right-0 top-2 bottom-10 flex items-center justify-end sm:right-1 sm:top-3 sm:bottom-11 lg:right-2"
          : ["right-0 sm:right-1 lg:right-2", bleedTop ? "top-1 sm:top-2" : "top-2 sm:top-3"],
        className,
      ]
        .flat()
        .filter(Boolean)
        .join(" ")}
      aria-hidden
    >
      <div className={`absolute -inset-6 bg-gradient-to-l ${TONE_GLOW[tone]} opacity-80 blur-xl`} />
      <div
        className={[
          "relative [mask-image:linear-gradient(to_left,#000_72%,transparent_98%)] [-webkit-mask-image:linear-gradient(to_left,#000_72%,transparent_98%)]",
          heroBand
            ? "h-full w-[min(52vw,24rem)] sm:w-[min(46vw,26rem)] lg:w-[27rem]"
            : SIZE_CLASS[size],
        ].join(" ")}
      >
        <Image
          src={ART_SRC}
          alt=""
          fill
          loading="lazy"
          fetchPriority="low"
          sizes="(max-width: 768px) 48vw, 432px"
          className="object-contain object-right"
        />
      </div>
      <span className="absolute bottom-1.5 right-[20%] hidden h-px w-14 bg-gradient-to-l from-[#1B4F8A]/30 to-transparent sm:block" />
      <span className="absolute bottom-4 right-[30%] hidden h-9 w-px bg-gradient-to-t from-[#14B8A6]/35 to-transparent sm:block" />
      <span className="absolute right-[12%] top-3 hidden h-1.5 w-1.5 rounded-full border border-[#14B8A6]/40 bg-white/80 sm:block" />
    </div>
  );
}