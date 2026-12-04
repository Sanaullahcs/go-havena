"use client";

import { useState, useRef, useEffect } from "react";
import { getUser } from "@/lib/auth/session";
import { toastSuccess, toastError, confirmAction } from "@/lib/alert";
import { useRouter } from "next/navigation";
import { clearSession } from "@/lib/auth/session";
import { fetchMe, updateMe, uploadAvatar } from "@/lib/api/profile";
import { apiError } from "@/lib/api/client";
import { AdminPhoneInput } from "@/components/admin/phone-input";
import { PhoneDisplay } from "@/components/admin/phone-display";
import { emptyPhoneField, phoneFieldFromE164, type PhoneFieldState } from "@/lib/phone/format";
import { disableWebPush, enableWebPush, isWebPushEnabledLocally } from "@/lib/firebase/web-push";
import { PageLoader } from "@/components/shared/page-states";
import { formatAccountContact, formatAccountDisplayName, formatDisplayEmail } from "@/lib/user/email-display";
import { Bell, Camera, Home, LogOut, Mail, Pencil, Phone, Sparkles, UserRound, X } from "lucide-react";
import { useLandlordNavState } from "@/hooks/use-landlord-only-nav";

const ACHIEVEMENTS = [
  { id: 1, label: "Early Adopter", desc: "One of the first 50 residents to join" },
  { id: 2, label: "Community Voice", desc: "Made 10+ community feed posts" },
  { id: 3, label: "Wellness Starter", desc: "Completed your first wellness course" },
  { id: 4, label: "Marketplace Fan", desc: "Saved 5+ marketplace listings" },
];

const NOTIFICATION_PREFS = [
  { key: "emailNotifications", label: "Email notifications",  desc: "Receive email summaries of new notices" },
  { key: "pushNotifications",  label: "Push notifications",   desc: "Browser push for urgent community alerts" },
  { key: "publicProfile",      label: "Public profile",       desc: "Allow other residents to view your profile" },
  { key: "weeklyDigest",       label: "Weekly digest",        desc: "Receive a weekly community digest email" },
];

export default function ProfilePage() {
  const router   = useRouter();
  const user     = getUser();
  const { landlordPortalNav } = useLandlordNavState();
  const email    = formatDisplayEmail(user?.email);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [editing, setEditing]     = useState(false);
  const [form, setForm]           = useState({ name: "", phone: "", unit: "", bio: "" });
  const [phoneField, setPhoneField] = useState<PhoneFieldState>(emptyPhoneField());
  const [prefs, setPrefs]         = useState<Record<string, boolean>>({ emailNotifications: true, pushNotifications: false, publicProfile: true, weeklyDigest: true });
  const [saving, setSaving]       = useState(false);
  const [loading, setLoading]     = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchMe()
      .then((data) => {
        setForm({
          name: data.name ?? data.profile?.display_name ?? "",
          phone: data.phone ?? "",
          unit: data.profile?.unit_number ?? "",
          bio: data.profile?.bio ?? "",
        });
        setPhoneField(phoneFieldFromE164(data.phone));
        setAvatarUrl(data.profile?.avatar_url ?? null);
      })
      .catch((err) => toastError(apiError(err)))
      .finally(() => setLoading(false));

    setPrefs((prev) => ({
      ...prev,
      pushNotifications: isWebPushEnabledLocally(),
    }));
  }, []);

  const handlePrefChange = async (key: string, value: boolean) => {
    if (key === "pushNotifications") {
      if (value) {
        const result = await enableWebPush();
        if (!result.ok) {
          toastError(result.message);
          return;
        }
        toastSuccess("Browser push notifications enabled.");
      } else {
        await disableWebPush();
      }
    }

    setPrefs((prev) => ({ ...prev, [key]: value }));
  };

  const name     = formatAccountDisplayName(
    { name: form.name || user?.name, phone: form.phone || user?.phone, email: user?.email },
    "Resident",
  );
  const contactLine = formatAccountContact({ phone: form.phone || user?.phone, email: user?.email });
  const initials = name.split(" ").map((n: string) => n[0]).slice(0, 2).join("").toUpperCase();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateMe({
        name: form.name,
        phone: phoneField.valid ? phoneField.e164 : form.phone || undefined,
        unit_number: form.unit,
        bio: form.bio,
      });
      setEditing(false);
      toastSuccess("Profile updated successfully.");
    } catch (err) {
      toastError(apiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadAvatar(file);
      setAvatarUrl(res.avatar_url);
      toastSuccess("Profile photo updated.");
    } catch (err) {
      toastError(apiError(err));
    }
  };

  const handleLogout = async () => {
    const r = await confirmAction({ title: "Sign out?", text: "You will be returned to the resident login screen.", confirmText: "Sign out", icon: "question", color: "red" });
    if (r.isConfirmed) { clearSession(); router.replace("/login"); }
  };

  if (loading) return <PageLoader variant="profile" />;

  const profileFields = [
    { label: "Full Name", value: form.name || "—", icon: <UserRound className="h-4 w-4" /> },
    { label: "Email", value: email ?? "—", icon: <Mail className="h-4 w-4" /> },
    { label: "Phone", value: form.phone ? <PhoneDisplay value={form.phone} compact /> : "—", icon: <Phone className="h-4 w-4" /> },
    { label: "Unit", value: form.unit || "—", icon: <Home className="h-4 w-4" /> },
    { label: "Bio", value: form.bio || "—", icon: <Sparkles className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-[1.35rem]">My Profile</h1>
        <p className="mt-1 text-[13px] text-slate-500">
          {landlordPortalNav
            ? "Your account for managing the units you own."
            : "Your account details and notification preferences."}
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white px-5 py-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="relative shrink-0">
              {avatarUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={avatarUrl} alt={name} className="h-16 w-16 rounded-2xl object-cover" />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E7F8F4] text-lg font-bold text-[#0F766E]">
                  {initials}
                </div>
              )}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                title="Change photo"
                className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:text-slate-800"
              >
                <Camera className="h-3 w-3" />
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[16px] font-semibold text-slate-900">{name}</h2>
              <p className="mt-0.5 truncate text-[13px] text-slate-500">
                Unit {form.unit || "—"}{contactLine ? ` · ${contactLine}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 transition hover:border-slate-300"
          >
            {editing ? <><X className="h-3.5 w-3.5" /> Cancel</> : <><Pencil className="h-3.5 w-3.5" /> Edit Profile</>}
          </button>
        </div>

        {landlordPortalNav ? null : (
          <div className="mt-5 grid grid-cols-3 divide-x divide-slate-100 border-t border-slate-100 pt-4">
            {[
              { label: "Community Points", value: "482" },
              { label: "Feed Posts", value: "18" },
              { label: "Badges", value: "4" },
            ].map((stat) => (
              <div key={stat.label} className="px-2 text-center first:pl-0 last:pr-0 sm:px-4">
                <p className="text-[1.35rem] font-bold tabular-nums leading-none text-slate-900">{stat.value}</p>
                <p className="mt-1.5 text-[12px] text-slate-400">{stat.label}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <section className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
            <div className="mb-1">
              <h2 className="text-[15px] font-semibold text-slate-900">{editing ? "Edit information" : "Profile information"}</h2>
              <p className="text-[12px] text-slate-400">Details saved on your account</p>
            </div>

            {editing ? (
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="nl-label mb-1.5">Full Name</label>
                    <input className="nl-input w-full" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
                  </div>
                  <div>
                    <label className="nl-label mb-1.5">Unit Number</label>
                    <input className="nl-input w-full" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} />
                  </div>
                </div>
                <div>
                  <label className="nl-label mb-1.5">Phone</label>
                  <AdminPhoneInput
                    value={form.phone}
                    onChange={(state) => {
                      setPhoneField(state);
                      setForm((f) => ({ ...f, phone: state.e164 || f.phone }));
                    }}
                  />
                </div>
                <div>
                  <label className="nl-label mb-1.5">Bio</label>
                  <textarea className="nl-input w-full resize-none" rows={3} value={form.bio} onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))} />
                </div>
                <div className="flex gap-2 pt-1">
                  <button type="submit" disabled={saving} className="flex items-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#0D655E] disabled:opacity-60">
                    {saving ? <><svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" /></svg>Saving…</> : "Save Changes"}
                  </button>
                  <button type="button" onClick={() => setEditing(false)} className="nl-btn-secondary">Cancel</button>
                </div>
              </form>
            ) : (
              <dl className="divide-y divide-slate-100">
                {profileFields.map((field) => (
                  <div key={field.label} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#E7F8F4] text-[#0F766E]">
                      {field.icon}
                    </span>
                    <div className="min-w-0">
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400">{field.label}</dt>
                      <dd className="mt-0.5 break-words text-[14px] font-medium text-slate-800">{field.value}</dd>
                    </div>
                  </div>
                ))}
              </dl>
            )}
          </section>

          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4">
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold text-slate-900">Sign out</h3>
              <p className="text-[12px] text-slate-400">You will be returned to the login page.</p>
            </div>
            <button type="button" onClick={handleLogout} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-600 transition hover:border-slate-300 hover:text-slate-900">
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </section>
        </div>

        <div className="space-y-4 lg:col-span-2">
          {landlordPortalNav ? null : (
            <section className="rounded-2xl border border-slate-200 bg-white">
              <div className="border-b border-slate-100 px-5 py-4">
                <h2 className="text-[15px] font-semibold text-slate-900">Achievements</h2>
                <p className="text-[12px] text-slate-400">Earned through community participation</p>
              </div>
              <ul>
                {ACHIEVEMENTS.map((badge) => (
                  <li key={badge.id} className="flex items-center gap-3 border-t border-slate-100 px-5 py-3.5 first:border-t-0">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E7F8F4] text-[11px] font-semibold text-[#0F766E]">
                      {badge.label.slice(0, 2)}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-slate-800">{badge.label}</span>
                      <span className="block text-[12px] text-slate-400">{badge.desc}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E7F8F4] text-[#0F766E]">
                <Bell className="h-4 w-4" />
              </span>
              <h2 className="text-[15px] font-semibold text-slate-900">Notifications</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {(landlordPortalNav
                ? [
                    { key: "emailNotifications", label: "Email notifications", desc: "Bills, occupancy, and unit updates" },
                    { key: "pushNotifications", label: "Push notifications", desc: "Browser alerts for bills and unit changes" },
                  ]
                : NOTIFICATION_PREFS
              ).map((pref) => (
                <div key={pref.key} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-slate-800">{pref.label}</p>
                    <p className="text-[11px] text-slate-400">{pref.desc}</p>
                  </div>
                  <Toggle value={prefs[pref.key]} onChange={(value) => handlePrefChange(pref.key, value)} />
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!value)}
      role="switch"
      aria-checked={value}
      className={`flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ${value ? "bg-[#0F766E]" : "bg-slate-200"}`}
    >
      <span className={`h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 ${value ? "translate-x-5" : "translate-x-0.5"}`} />
    </button>
  );
}

