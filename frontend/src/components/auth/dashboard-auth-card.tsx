"use client";

import { useEffect, type ReactNode } from "react";
import { Bell, Building2, Users } from "lucide-react";
import { AuthStepDots } from "@/components/auth/auth-form-shell";
import { HavenaLockup } from "@/components/shared/havena-lockup";

const HIGHLIGHTS = [
  {
    icon: Building2,
    title: "Properties and units",
    text: "See what is occupied, rented, or waiting for a resident.",
  },
  {
    icon: Users,
    title: "People in the community",
    text: "Admins, landlords, and residents each open their own dashboard.",
  },
  {
    icon: Bell,
    title: "Notices and messages",
    text: "Keep updates and conversations with the people who live there.",
  },
];

export function DashboardAuthCard({
  eyebrow,
  title,
  subtitle,
  step,
  children,
  footer,
}: {
  eyebrow?: string;
  title: string;
  subtitle: string;
  step?: 1 | 2;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previousHtml = html.style.overflow;
    const previousBody = body.style.overflow;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      html.style.overflow = previousHtml;
      body.style.overflow = previousBody;
    };
  }, []);

  return (
    <main className="h-dvh overflow-hidden bg-[#f4f6fb] md:grid md:grid-cols-[minmax(280px,0.9fr)_minmax(320px,1.1fr)]">
      <aside className="hidden h-full flex-col border-r border-slate-200 bg-[#F7FBFA] px-8 py-6 md:flex lg:px-12 lg:py-8">
        <HavenaLockup size={40} />
        <div className="flex min-h-0 flex-1 flex-col justify-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0F766E]">
            Community platform
          </p>
          <h2 className="mt-2 max-w-sm text-[1.85rem] font-bold leading-[1.15] tracking-tight text-[#0A2A43] lg:text-[2.15rem]">
            Your neighborhood, organized.
          </h2>
          <p className="mt-2 max-w-sm text-[14px] leading-relaxed text-slate-500">
            One place for the community, the properties, and the people who live and work there.
          </p>
          <ul className="mt-5 max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {HIGHLIGHTS.map((item) => (
              <li key={item.title} className="flex items-center gap-3 border-t border-slate-100 px-3.5 py-2.5 first:border-t-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E7F8F4] text-[#0F766E]">
                  <item.icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold leading-tight text-slate-900">{item.title}</span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-slate-500">{item.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-[12px] text-slate-400">© Havena</p>
      </aside>

      <section className="flex h-full items-center justify-center overflow-hidden px-4 sm:px-8">
        <div className="w-full max-w-[420px]">
          <div className="mb-5 flex justify-center md:hidden">
            <HavenaLockup size={40} />
          </div>
          <section className="rounded-2xl border border-slate-200 bg-white px-6 py-6 sm:px-7">
            {eyebrow ? (
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{eyebrow}</p>
            ) : null}
            <div className={`${eyebrow ? "mt-2" : ""} flex items-start justify-between gap-4`}>
              <div className="min-w-0">
                <h1 className="text-[1.45rem] font-bold tracking-tight text-[#0A2A43]">{title}</h1>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-500">{subtitle}</p>
              </div>
              {step ? <AuthStepDots step={step} /> : null}
            </div>
            {children}
          </section>
          {footer ? <div className="mt-4 text-center text-[13px] text-slate-500">{footer}</div> : null}
        </div>
      </section>
    </main>
  );
}
