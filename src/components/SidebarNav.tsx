import React from 'react';
import { Award, ListChecks, PlugZap, Radio, Sparkles, UserCheck, X } from 'lucide-react';
import { resolveActiveScheduledActivities } from '../lib/questEngine';
import type { BotConnectionSummary, ManagedAccountSummary, PresenceConfig } from '../lib/types';

export type ActiveTab = 'quests' | 'presence' | 'profile' | 'voice' | 'connect';

interface SidebarNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  accounts: ManagedAccountSummary[];
  selectedAccount: ManagedAccountSummary | null;
  bot: BotConnectionSummary;
  presence: PresenceConfig;
  voiceConnected: boolean;
  runningQuestsCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeTab,
  onSelectTab,
  accounts,
  selectedAccount,
  bot,
  presence,
  voiceConnected,
  runningQuestsCount,
  mobileOpen,
  onCloseMobile,
}) => {
  const activeActivitiesCount = presence.active
    ? presence.activities.filter((a) => a.enabled && a.name.trim()).length
    : 0;
  const activeNowScheduled = resolveActiveScheduledActivities(presence);

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'quests',
      label: 'مهام ديسكورد',
      subtitle:
        accounts.length === 0
          ? 'بانتظار ربط الحساب'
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
          : 'جداول زمنية (من – إلى)',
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
      id: 'connect',
      label: 'الحسابات واستضافة جافا',
      subtitle:
        accounts.length > 0 || bot.connected
          ? `${accounts.length} حساب · ${bot.connected ? 'بوت متصل' : 'بدون بوت'}`
          : 'ربط الحسابات وتصدير Java',
      icon: <PlugZap className="h-4 w-4 shrink-0" />,
    },
  ];

  const handleSelect = (id: ActiveTab) => {
    onSelectTab(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#0F131C] border-l border-white/8 p-5">
      <div>
        <div className="flex items-center justify-between pb-6 border-b border-white/8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#5865F2] text-white">
              <Award className="h-5 w-5" />
            </div>
            <div>
              <span className="font-display text-lg font-bold tracking-tight text-white block leading-tight">
                نُجُز
              </span>
              <span className="text-xs text-slate-400">تحكم ديسكورد المباشر</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="إغلاق القائمة الجانبية"
            className="lg:hidden rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5865F2]"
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
                className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-3 text-right transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5865F2] ${
                  active
                    ? 'bg-[#5865F2]/15 text-white border border-[#5865F2]/40'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'
                }`}
              >
                <span className={active ? 'text-[#818CF8]' : 'text-slate-400'}>
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium whitespace-nowrap truncate">
                    {item.label}
                  </span>
                  <span className="block text-xs text-slate-400 truncate">
                    {item.subtitle}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="pt-5 border-t border-white/8 space-y-3">
        <div className="flex items-center gap-3">
          {selectedAccount?.avatarUrl ? (
            <img
              src={selectedAccount.avatarUrl}
              alt={selectedAccount.username}
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-lg object-cover border border-white/10 shrink-0"
            />
          ) : (
            <img
              src="/src/assets/images/bot_watcher_avatar_1796928688833.jpg"
              alt="حالة الحساب"
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-lg object-cover border border-white/10 shrink-0"
            />
          )}
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-200 truncate">
              {selectedAccount
                ? selectedAccount.globalName || selectedAccount.username
                : 'لم يتم ربط الحساب بعد'}
            </p>
            <p className="text-xs text-slate-400 truncate">
              {selectedAccount
                ? selectedAccount.gatewayStatus === 'ready'
                  ? `متصل · ${accounts.length} حساب`
                  : 'جاري مزامنة البوابة...'
                : 'أضف حساباً للبدء'}
            </p>
          </div>
        </div>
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
            className="fixed inset-0 bg-black/60"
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
