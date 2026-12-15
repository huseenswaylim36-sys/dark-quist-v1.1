import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  AppWindow,
  Check,
  CheckCircle2,
  Eye,
  Laptop,
  Lock,
  LogOut,
  Monitor,
  RefreshCw,
  Shield,
  ShieldAlert,
  Sliders,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { computeAccountSecurityScore } from '../../lib/discordTools';
import type {
  AccountInspectorDetails,
  AppEngineState,
  DiscordAuthSessionItem,
  DiscordOAuthTokenItem,
  DiscordOnlineStatus,
  DiscordPersonalSettings,
  ManagedAccountSummary,
} from '../../lib/types';

interface AccountSecurityAndSettingsPanelProps {
  selectedAccount: ManagedAccountSummary | null;
  inspector: AccountInspectorDetails | null;
  authorizedFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onStateUpdate: (state: AppEngineState) => void;
  onGoConnect: () => void;
}

const SCOPE_LABELS: Record<string, string> = {
  identify: 'بيانات الحساب',
  email: 'البريد الإلكتروني',
  guilds: 'قائمة السيرفرات',
  'guilds.join': 'إدخالك سيرفرات تلقائياً',
  'guilds.members.read': 'قراءة رتبك بالسيرفرات',
  connections: 'الحسابات المرتبطة',
  'activities.read': 'قراءة نشاطك',
  'messages.read': 'قراءة رسائل',
  bot: 'صلاحيات بوت',
};

const RISKY_SCOPES = new Set(['guilds.join', 'messages.read']);

export const AccountSecurityAndSettingsPanel: React.FC<AccountSecurityAndSettingsPanelProps> = ({
  selectedAccount,
  inspector,
  authorizedFetch,
  onStateUpdate,
  onGoConnect,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [oauthApps, setOauthApps] = useState<DiscordOAuthTokenItem[]>([]);
  const [sessions, setSessions] = useState<DiscordAuthSessionItem[]>([]);
  const [settings, setSettings] = useState<DiscordPersonalSettings | null>(null);

  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [logoutHashBusy, setLogoutHashBusy] = useState<string | null>(null);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [customTextDraft, setCustomTextDraft] = useState('');
  const [customEmojiDraft, setCustomEmojiDraft] = useState('');

  const accountId = selectedAccount?.id ?? null;

  const loadAllSecurityData = useCallback(async () => {
    if (!accountId) {
      setOauthApps([]);
      setSessions([]);
      setSettings(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [appsRes, sessRes, setRes] = await Promise.all([
        authorizedFetch(`/api/account/oauth-apps?accountId=${encodeURIComponent(accountId)}`),
        authorizedFetch(`/api/account/sessions?accountId=${encodeURIComponent(accountId)}`),
        authorizedFetch(`/api/account/settings?accountId=${encodeURIComponent(accountId)}`),
      ]);

      if (appsRes.ok) {
        const appsJson = (await appsRes.json()) as { apps?: DiscordOAuthTokenItem[] };
        setOauthApps(appsJson.apps ?? []);
      }
      if (sessRes.ok) {
        const sessJson = (await sessRes.json()) as { sessions?: DiscordAuthSessionItem[] };
        setSessions(sessJson.sessions ?? []);
      }
      if (setRes.ok) {
        const setJson = (await setRes.json()) as { settings?: DiscordPersonalSettings };
        if (setJson.settings) {
          setSettings(setJson.settings);
          setCustomTextDraft(setJson.settings.customStatusText ?? '');
          setCustomEmojiDraft(setJson.settings.customStatusEmoji ?? '');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل بيانات أمان وإعدادات الحساب.');
    } finally {
      setLoading(false);
    }
  }, [accountId, authorizedFetch]);

  useEffect(() => {
    void loadAllSecurityData();
  }, [loadAllSecurityData]);

  const securityAudit = useMemo(
    () =>
      computeAccountSecurityScore({
        mfaEnabled: Boolean(inspector?.mfaEnabled),
        verifiedEmail: Boolean(inspector?.verified),
        hasPhone: Boolean(inspector?.phoneMasked),
        accountAgeDays: inspector?.accountAgeDays ?? null,
        oauthAppsCount: oauthApps.length,
        activeSessionsCount: sessions.length,
      }),
    [inspector, oauthApps.length, sessions.length]
  );

  const handleRevokeApp = async (app: DiscordOAuthTokenItem) => {
    if (!accountId) return;
    setRevokingId(app.id);
    setError(null);
    setToast(null);
    try {
      const res = await authorizedFetch(
        `/api/account/oauth-apps/${encodeURIComponent(app.id)}?accountId=${encodeURIComponent(accountId)}`,
        { method: 'DELETE' }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر إلغاء صلاحية التطبيق.');
      setOauthApps((prev) => prev.filter((item) => item.id !== app.id));
      setToast(`تم سحب صلاحية «${app.applicationName}» من حسابك بنجاح.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل إلغاء التطبيق.');
    } finally {
      setRevokingId(null);
    }
  };

  const handleLogoutSession = async (hashes: string[], label: string) => {
    if (!accountId || hashes.length === 0) return;
    setLogoutHashBusy(hashes[0]);
    setError(null);
    setToast(null);
    try {
      const res = await authorizedFetch('/api/account/sessions/logout', {
        method: 'POST',
        body: JSON.stringify({ accountId, sessionIdHashes: hashes }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر تسجيل خروج الجلسة.');
      const hashSet = new Set(hashes);
      setSessions((prev) => prev.filter((s) => !hashSet.has(s.idHash)));
      setToast(`تم إغلاق ${label} بنجاح.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنهاء الجلسة.');
    } finally {
      setLogoutHashBusy(null);
    }
  };

  const handlePatchSettings = async (patch: Partial<DiscordPersonalSettings>) => {
    if (!accountId) return;
    setSettingsSaving(true);
    setError(null);
    setToast(null);
    try {
      const res = await authorizedFetch('/api/account/settings', {
        method: 'PATCH',
        body: JSON.stringify({ accountId, ...patch }),
      });
      const data = (await res.json()) as {
        settings?: DiscordPersonalSettings;
        state?: AppEngineState;
        error?: string;
      };
      if (!res.ok || !data.settings) {
        throw new Error(data.error ?? 'رفض ديسكورد تحديث الإعدادات.');
      }
      setSettings(data.settings);
      setCustomTextDraft(data.settings.customStatusText ?? '');
      setCustomEmojiDraft(data.settings.customStatusEmoji ?? '');
      if (data.state) onStateUpdate(data.state);
      setToast('تم تطبيق وحفظ إعدادات حسابك على ديسكورد فوراً.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ إعدادات الحساب.');
    } finally {
      setSettingsSaving(false);
    }
  };

  if (!selectedAccount) {
    return (
      <div className="surface-card rounded-2xl p-8 text-center space-y-3">
        <p className="text-sm text-zinc-300">اربط حساب ديسكورد واحد على الأقل لإدارة أمانه وجلساته وإعداداته الحية.</p>
        <button
          type="button"
          onClick={onGoConnect}
          className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200"
        >
          إضافة حساب الآن
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {(error || toast) && (
        <div
          role={error ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-xs font-medium border ${
            error
              ? 'border-red-500/35 bg-red-500/10 text-red-200'
              : 'border-white/25 bg-white/8 text-white'
          }`}
        >
          {error || toast}
        </div>
      )}

      {/* 1. Account Security & Protection Score */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="surface-card rounded-2xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl border border-white/20 bg-black flex items-center justify-center shrink-0">
              <Shield className="h-5 w-5 text-white" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-white">
                تدقيق أمان وحماية الحساب ({selectedAccount.username})
              </h3>
              <p className="text-xs text-zinc-400">
                فحص شامل للتحقق بخطوتين، الأجهزة النشطة، التطبيقات المصرح لها، ومستوى الحماية.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-white/20 bg-black px-4 py-2 text-center">
              <span className="text-[10px] text-zinc-400 block">درجة الأمان</span>
              <span className="font-mono-tabular text-lg font-bold text-white">
                {securityAudit.score}%
              </span>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadAllSecurityData()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              فحص الآن
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">{securityAudit.gradeLabelAr}</span>
            <span className="font-mono-tabular text-zinc-400">{securityAudit.score} / 100</span>
          </div>
          <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${securityAudit.score}%` }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="h-full rounded-full bg-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {securityAudit.checks.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border p-3.5 transition-colors ${
                item.passed
                  ? 'border-white/15 bg-black/90'
                  : 'border-red-500/30 bg-red-500/5'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">{item.labelAr}</span>
                {item.passed ? (
                  <CheckCircle2 className="h-4 w-4 text-white shrink-0" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" aria-hidden="true" />
                )}
              </div>
              <p className="mt-1.5 text-[11px] text-zinc-400 leading-relaxed">{item.hintAr}</p>
            </div>
          ))}
        </div>
      </motion.section>

      {/* 2. Active Devices & Sessions + Remote Sign-Out */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.04 }}
        className="surface-card rounded-2xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div>
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <Laptop className="h-4 w-4 text-white" aria-hidden="true" />
              الأجهزة وجلسات تسجيل الدخول النشطة ({sessions.length})
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              شاهد كل جهاز مسجل دخول لحسابك حالياً مع الموقع ونظام التشغيل، وأغلِق أي جهاز غير معروف فوراً.
            </p>
          </div>

          {sessions.length > 1 && (
            <button
              type="button"
              disabled={Boolean(logoutHashBusy)}
              onClick={() =>
                void handleLogoutSession(
                  sessions.filter((s) => !s.current).map((s) => s.idHash),
                  'جميع الأجهزة الأخرى'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/15 px-3.5 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/25 disabled:opacity-45"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              طرد جميع الجلسات الأخرى
            </button>
          )}
        </div>

        {loading && sessions.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-400">جاري فحص الجلسات النشطة...</p>
        ) : sessions.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-400">
            تعذر عرض الجلسات لهذا الحساب أو لا توجد جلسات مسجلة حالياً.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {sessions.map((s) => {
              const isMobile = /android|ios|iphone|ipad|mobile/i.test(`${s.os} ${s.platform}`);
              return (
                <div
                  key={s.idHash}
                  className="rounded-xl bg-black border border-white/12 p-4 flex items-center justify-between gap-3 hover:border-white/28 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-lg border border-white/15 bg-[#0A0A0A] flex items-center justify-center shrink-0">
                      {isMobile ? (
                        <Smartphone className="h-4 w-4 text-white" aria-hidden="true" />
                      ) : (
                        <Monitor className="h-4 w-4 text-white" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-bold text-white truncate">
                          {s.os} · {s.platform}
                        </p>
                        {s.current && (
                          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-black shrink-0">
                            الأحدث
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {s.location}
                        {s.approximateLastUsedTime
                          ? ` · آخر نشاط ${new Date(s.approximateLastUsedTime).toLocaleDateString('ar-EG')}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  {!s.current && (
                    <button
                      type="button"
                      disabled={logoutHashBusy === s.idHash}
                      onClick={() => void handleLogoutSession([s.idHash], `${s.os} (${s.location})`)}
                      className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-[11px] font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-45 shrink-0"
                    >
                      {logoutHashBusy === s.idHash ? 'جاري...' : 'إغلاق'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </motion.section>

      {/* 3. Authorized OAuth2 Applications Audit & Revoke */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.08 }}
        className="surface-card rounded-2xl p-6 space-y-5"
      >
        <div className="pb-4 border-b border-white/10">
          <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
            <AppWindow className="h-4 w-4 text-white" aria-hidden="true" />
            التطبيقات والمواقع المصرح لها بحسابك ({oauthApps.length})
          </h3>
          <p className="mt-1 text-xs text-zinc-400">
            كشف أي تطبيق أو موقع ربطته بحسابك وصلاحياته (خاصة صلاحية <span dir="ltr" className="font-mono text-zinc-300">guilds.join</span> التي تُدخلك سيرفرات تلقائياً) وإلغاؤها بضغطة واحدة.
          </p>
        </div>

        {loading && oauthApps.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-400">جاري فحص التطبيقات المصرح لها...</p>
        ) : oauthApps.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-400">
            حسابك نظيف! لا توجد تطبيقات خارجية مصرح لها حالياً.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[420px] overflow-y-auto pl-1">
            {oauthApps.map((app) => {
              const hasRiskyScope = app.scopes.some((sc) => RISKY_SCOPES.has(sc));
              return (
                <div
                  key={app.id}
                  className={`rounded-xl bg-black border p-4 space-y-3 transition-colors ${
                    hasRiskyScope ? 'border-amber-500/35' : 'border-white/12 hover:border-white/28'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={app.applicationIconUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                        alt={app.applicationName}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 rounded-full object-cover border border-white/20 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-xs font-bold text-white truncate">{app.applicationName}</h4>
                          {app.botVerified && (
                            <Check className="h-3.5 w-3.5 text-white shrink-0" aria-label="تطبيق موثق" />
                          )}
                        </div>
                        {app.applicationDescription && (
                          <p className="text-[11px] text-zinc-400 line-clamp-1 mt-0.5">
                            {app.applicationDescription}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={revokingId === app.id}
                      onClick={() => void handleRevokeApp(app)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-45 shrink-0"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      {revokingId === app.id ? 'جاري...' : 'سحب الصلاحية'}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {app.scopes.map((sc) => {
                      const risky = RISKY_SCOPES.has(sc);
                      return (
                        <span
                          key={sc}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] ${
                            risky
                              ? 'border-amber-500/40 bg-amber-500/15 text-amber-200 font-semibold'
                              : 'border-white/12 bg-white/5 text-zinc-300'
                          }`}
                        >
                          {risky && <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />}
                          {SCOPE_LABELS[sc] || sc}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </motion.section>

      {/* 4. Live Personal Discord Account Settings & Privacy Editor */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.12 }}
        className="surface-card rounded-2xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div>
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <Sliders className="h-4 w-4 text-white" aria-hidden="true" />
              إعدادات وخصوصية حسابك الحية (تُطبَّق فوراً في ديسكورد)
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              تحكّم مباشرة في الخصوصية، قبول الخاص من الغرباء، وضع المطور، إظهار لعبتك الحالية، وحالتك الدائمة.
            </p>
          </div>
        </div>

        {!settings ? (
          <p className="py-6 text-center text-xs text-zinc-400">
            {loading ? 'جاري جلب إعداداتك الشخصية...' : 'اضغط «فحص الآن» بالأعلى لتحميل إعدادات الحساب.'}
          </p>
        ) : (
          <div className="space-y-5">
            {/* Online Status + Custom Status quick row */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 rounded-xl bg-black border border-white/12 p-4 space-y-3">
                <label className="text-xs font-bold text-white block">حالة الاتصال في إعدادات ديسكورد</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'online', label: 'متصل أونلاين' },
                      { id: 'idle', label: 'خامل (Idle)' },
                      { id: 'dnd', label: 'ممنوع الإزعاج' },
                      { id: 'invisible', label: 'مخفي' },
                    ] as Array<{ id: DiscordOnlineStatus; label: string }>
                  ).map((st) => {
                    const active = settings.status === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={settingsSaving}
                        onClick={() => void handlePatchSettings({ status: st.id })}
                        className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-white text-black'
                            : 'border border-white/12 bg-[#0A0A0A] text-zinc-300 hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-7 rounded-xl bg-black border border-white/12 p-4 space-y-3">
                <label className="text-xs font-bold text-white block">الحالة النصية الشخصية (Custom Status)</label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={customEmojiDraft}
                    onChange={(e) => setCustomEmojiDraft(e.target.value)}
                    placeholder="🔥"
                    maxLength={8}
                    className="w-16 rounded-lg bg-[#0A0A0A] border border-white/15 px-2.5 py-2 text-center text-xs text-white focus:border-white focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customTextDraft}
                    onChange={(e) => setCustomTextDraft(e.target.value)}
                    placeholder="اكتب حالتك الشخصية في ديسكورد..."
                    maxLength={128}
                    className="flex-1 min-w-[180px] rounded-lg bg-[#0A0A0A] border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={settingsSaving}
                    onClick={() =>
                      void handlePatchSettings({
                        customStatusEmoji: customEmojiDraft,
                        customStatusText: customTextDraft,
                      })
                    }
                    className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                  >
                    حفظ
                  </button>
                </div>
              </div>
            </div>

            {/* Privacy & Experience Toggles */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                {
                  key: 'defaultGuildsRestricted' as const,
                  icon: <Lock className="h-4 w-4 text-white" aria-hidden="true" />,
                  title: 'منع الرسائل الخاصة من أعضاء السيرفرات الجدد',
                  desc: 'يحميك من السبام ورسائل الاحتيال عند دخول أي سيرفر جديد.',
                  value: settings.defaultGuildsRestricted,
                },
                {
                  key: 'showCurrentGame' as const,
                  icon: <Eye className="h-4 w-4 text-white" aria-hidden="true" />,
                  title: 'إظهار اللعبة أو النشاط الحالي في البروفايل',
                  desc: 'تحكم في ظهور نشاطك للآخرين مباشرة على بطاقة حسابك.',
                  value: settings.showCurrentGame,
                },
                {
                  key: 'developerMode' as const,
                  icon: <Sliders className="h-4 w-4 text-white" aria-hidden="true" />,
                  title: 'تفعيل وضع المطور (Developer Mode)',
                  desc: 'يتيح نسخ معرفات المستخدمين والرسائل والقنوات داخل تطبيق ديسكورد.',
                  value: settings.developerMode,
                },
                {
                  key: 'messageDisplayCompact' as const,
                  icon: <Sliders className="h-4 w-4 text-white" aria-hidden="true" />,
                  title: 'نمط عرض الرسائل المضغوط (Compact)',
                  desc: 'عرض رسائل أكثر في الشاشة داخل محادثات ديسكورد.',
                  value: settings.messageDisplayCompact,
                },
                {
                  key: 'inlineEmbedMedia' as const,
                  icon: <Eye className="h-4 w-4 text-white" aria-hidden="true" />,
                  title: 'معاينة الروابط والصور تلقائياً في المحادثة',
                  desc: 'إظهار أو إخفاء معاينات الصور والفيديوهات المدمجة.',
                  value: settings.inlineEmbedMedia,
                },
                {
                  key: 'gifAutoPlay' as const,
                  icon: <Eye className="h-4 w-4 text-white" aria-hidden="true" />,
                  title: 'تشغيل صور GIF المتحركة تلقائياً',
                  desc: 'إيقافها يقلل استهلاك البطارية والإنترنت على أجهزتك.',
                  value: settings.gifAutoPlay,
                },
              ].map((toggle) => (
                <button
                  key={toggle.key}
                  type="button"
                  disabled={settingsSaving}
                  onClick={() => void handlePatchSettings({ [toggle.key]: !toggle.value })}
                  className="rounded-xl bg-black border border-white/12 p-4 flex items-center justify-between gap-3 text-right hover:border-white/30 transition-colors disabled:opacity-50"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-0.5 shrink-0">{toggle.icon}</div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">{toggle.title}</p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">{toggle.desc}</p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-[10px] font-bold shrink-0 ${
                      toggle.value
                        ? 'bg-white text-black'
                        : 'border border-white/15 bg-[#0A0A0A] text-zinc-400'
                    }`}
                  >
                    {toggle.value ? 'مفعّل' : 'متوقف'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </motion.section>
    </div>
  );
};
