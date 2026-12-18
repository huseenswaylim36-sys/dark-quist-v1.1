import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Cloud,
  Copy,
  ExternalLink,
  LayoutDashboard,
  ListChecks,
  LogOut,
  PlugZap,
  Radio,
  RefreshCw,
  Sparkles,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { resolveActiveScheduledActivities } from '../lib/questEngine';
import type {
  BotConnectionSummary,
  DiscordOAuthUser,
  ManagedAccountSummary,
  PresenceConfig,
} from '../lib/types';

export type ActiveTab =
  | 'overview'
  | 'quests'
  | 'presence'
  | 'profile'
  | 'voice'
  | 'tools'
  | 'connect';

interface SidebarNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  accounts: ManagedAccountSummary[];
  selectedAccount: ManagedAccountSummary | null;
  primaryAccount: ManagedAccountSummary | null;
  bot: BotConnectionSummary;
  presence: PresenceConfig;
  voiceConnected: boolean;
  runningQuestsCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  authUserLabel: string;
  authUserAvatar: string | null;
  discordOAuthUser: DiscordOAuthUser | null;
  cloudSyncStatus: 'synced' | 'syncing' | 'error' | 'discord-session';
  cloudSyncError?: string | null;
  googleLoading?: boolean;
  authError?: string | null;
  onLinkGoogle?: () => void;
  onCancelGoogleSignIn?: () => void;
  onSyncNow?: () => void;
  onSignOut: () => Promise<void>;
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeTab,
  onSelectTab,
  accounts,
  selectedAccount,
  primaryAccount,
  bot,
  presence,
  voiceConnected,
  runningQuestsCount,
  mobileOpen,
  onCloseMobile,
  authUserLabel,
  authUserAvatar,
  discordOAuthUser,
  cloudSyncStatus,
  cloudSyncError,
  googleLoading = false,
  authError,
  onLinkGoogle,
  onCancelGoogleSignIn,
  onSyncNow,
  onSignOut,
}) => {
  const [copiedHost, setCopiedHost] = useState(false);
  const activeActivitiesCount = presence.active
    ? presence.activities.filter((a) => a.enabled && a.name.trim()).length
    : 0;
  const activeNowScheduled = resolveActiveScheduledActivities(presence);
  const readyCount = accounts.filter((a) => a.gatewayStatus === 'ready').length;
  const customStatusPreview = [
    presence.customStatusEmoji?.trim(),
    presence.customStatusText?.trim(),
  ]
    .filter(Boolean)
    .join(' ');

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'overview',
      label: 'النظرة الشاملة',
      subtitle:
        accounts.length > 0
          ? `${readyCount}/${accounts.length} متصل 24/7`
          : 'ملخص القيادة والاتصال',
      icon: <LayoutDashboard className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'quests',
      label: 'مهام ديسكورد',
      subtitle:
        accounts.length === 0
          ? 'بانتظار وضع التوكن'
          : runningQuestsCount > 0
            ? `${runningQuestsCount} قيد الإنجاز`
            : `${selectedAccount?.quests.length ?? 0} مهمة نشطة`,
      icon: <ListChecks className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'presence',
      label: 'الحالة والنشاط المخصص',
      subtitle:
        activeActivitiesCount > 0
          ? presence.scheduleMode === 'simultaneous'
            ? `${activeActivitiesCount} حالات مفعّلة معاً`
            : activeNowScheduled[0]
              ? `نشط الآن: ${activeNowScheduled[0].name}`
              : `${activeActivitiesCount} حالات مجدولة بالوقت`
          : customStatusPreview
            ? `نصية: ${customStatusPreview}`
            : 'تخصيص الحالة والأنشطة',
      icon: <Sparkles className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'profile',
      label: 'بروفايل ديسكورد والشارات',
      subtitle: selectedAccount?.profile
        ? `${selectedAccount.profile.badges.length} شارة · زخرفة وأفكار`
        : 'الشارات، الزخرفة، والبحث',
      icon: <UserCheck className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'voice',
      label: 'الروم الصوتي والبث',
      subtitle: voiceConnected ? 'جلسة صوتية محفوظة ونشطة' : 'تثبيت الروم والشارة',
      icon: <Radio className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'tools',
      label: 'مركز الحساب والأدوات',
      subtitle: 'فحص الحساب · الأشخاص · الخاص · التدوير',
      icon: <Wrench className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'connect',
      label: 'الحسابات والخزنة والسكربتات',
      subtitle:
        accounts.length > 0 || bot.connected
          ? `${accounts.length} حساب · ${bot.connected ? 'بوت متصل' : 'بدون بوت'}`
          : 'ربط الحسابات وسكربتات Node.js',
      icon: <PlugZap className="h-4 w-4 shrink-0" />,
    },
  ];

  const handleSelect = (id: ActiveTab) => {
    onSelectTab(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#080808] border-l border-white/12 p-5 overflow-y-auto">
      <div>
        <div className="flex items-center justify-between pb-6 border-b border-white/12">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/damnit_avatar_3_4048e908.gif"
              alt="Damnit"
              className="h-10 w-10 rounded-full object-cover border border-white/30 bg-black shrink-0"
            />
            <div>
              <span
                className="font-display text-lg font-bold tracking-tight text-white block leading-tight"
                dir="ltr"
              >
                Damnit
              </span>
              <span
                className={`text-[11px] block ${
                  cloudSyncStatus === 'error' || cloudSyncError ? 'text-red-300' : 'text-zinc-400'
                }`}
              >
                {cloudSyncStatus === 'error' || cloudSyncError
                  ? 'تعذرت المزامنة السحابية'
                  : cloudSyncStatus === 'syncing'
                    ? 'جاري المزامنة السحابية...'
                    : cloudSyncStatus === 'synced'
                      ? 'متزامن سحابياً للأبد'
                      : 'خزنة محلية مشفرة AES-256'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="إغلاق القائمة الجانبية"
            className="lg:hidden rounded-lg p-2 text-zinc-400 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="التنقل الرئيسي" className="mt-6 space-y-1.5">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-right transition-colors overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  active
                    ? 'text-black font-semibold'
                    : 'text-zinc-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebarActiveBg"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-white"
                    aria-hidden="true"
                  />
                )}
                <span className={`relative z-10 ${active ? 'text-black' : 'text-zinc-400'}`}>
                  {item.icon}
                </span>
                <span className="relative z-10 min-w-0 flex-1">
                  <span className="block text-sm font-medium whitespace-nowrap truncate">
                    {item.label}
                  </span>
                  <span
                    className={`block text-xs truncate ${
                      active ? 'text-zinc-700' : 'text-zinc-400'
                    }`}
                  >
                    {item.subtitle}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="pt-5 border-t border-white/12 space-y-3 mt-5">
        <div className="flex items-center gap-3">
          <img
            src={
              selectedAccount?.avatarUrl ||
              primaryAccount?.avatarUrl ||
              discordOAuthUser?.avatarUrl ||
              authUserAvatar ||
              '/assets/aistudio/damnit_avatar_3_4048e908.gif'
            }
            alt={authUserLabel}
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded-full object-cover border border-white/25 shrink-0 bg-black"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">
              {selectedAccount
                ? selectedAccount.globalName || selectedAccount.username
                : authUserLabel}
            </p>
            <p className="text-[11px] text-zinc-400 truncate">
              {primaryAccount
                ? `الأساسي: @${primaryAccount.username} · ${accounts.length} مربوط`
                : discordOAuthUser
                  ? `@${discordOAuthUser.username} · بانتظار التوكن`
                  : 'بانتظار وضع توكن ديسكورد'}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] text-zinc-200">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${
                readyCount > 0 ? 'bg-white damnit-live-dot' : 'bg-zinc-500'
              }`}
              aria-hidden="true"
            />
            {readyCount > 0 && voiceConnected
              ? 'أونلاين + فويس AFK 24/7'
              : readyCount > 0
                ? 'أونلاين 24/7'
                : 'بانتظار ربط الحساب'}
          </span>
          <span className="font-mono text-[10px] text-white" dir="ltr">
            AES-256
          </span>
        </div>

        {cloudSyncStatus !== 'discord-session' && onSyncNow && (
          <button
            type="button"
            disabled={cloudSyncStatus === 'syncing'}
            onClick={onSyncNow}
            className={`w-full inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
              cloudSyncStatus === 'error'
                ? 'border-red-500/40 bg-red-500/10 text-red-200 hover:bg-red-500/20'
                : 'border-white/20 bg-white/8 text-white hover:bg-white/15'
            }`}
          >
            {cloudSyncStatus === 'syncing' ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {cloudSyncStatus === 'syncing'
                ? 'جاري حفظ السحابة...'
                : cloudSyncStatus === 'error'
                  ? 'إعادة محاولة الحفظ السحابي'
                  : 'مزامنة السحابة الآن'}
            </span>
          </button>
        )}

        {cloudSyncStatus === 'discord-session' && onLinkGoogle && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={googleLoading}
                onClick={onLinkGoogle}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/8 px-3 py-2 text-[11px] font-semibold text-white hover:bg-white/15 disabled:opacity-50 transition-colors"
              >
                {googleLoading && <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>
                  {googleLoading ? 'جاري فتح نافذة جوجل...' : 'ربط جوجل للمزامنة السحابية بين الأجهزة'}
                </span>
              </button>
              {googleLoading && onCancelGoogleSignIn && (
                <button
                  type="button"
                  onClick={onCancelGoogleSignIn}
                  data-testid="cancel-google-sync-btn"
                  className="rounded-lg border border-white/25 bg-black px-2.5 py-2 text-[11px] font-semibold text-zinc-200 hover:bg-white/10 hover:text-white shrink-0"
                >
                  إلغاء
                </button>
              )}
            </div>
            {authError && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/35 bg-red-500/10 p-2.5 text-[11px] text-red-200 space-y-2 leading-relaxed"
              >
                <p>{authError}</p>
                {typeof window !== 'undefined' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard
                          .writeText(window.location.hostname)
                          .then(() => {
                            setCopiedHost(true);
                            setTimeout(() => setCopiedHost(false), 1600);
                          })
                          .catch(() => undefined);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-white/20 bg-black/60 px-2 py-1 text-[10px] font-medium text-white hover:bg-black"
                    >
                      {copiedHost ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedHost ? 'تم نسخ الدومين' : 'نسخ الدومين'}</span>
                    </button>
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-white/20 bg-black/60 px-2 py-1 text-[10px] font-medium text-white hover:bg-black"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>فتح في تبويب مستقل</span>
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => void onSignOut()}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-black px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10 hover:text-white transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          تسجيل الخروج
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:sticky lg:top-0 lg:h-screen w-[272px] shrink-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-[280px] max-w-[85vw] h-full">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
};
