import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Gamepad2,
  History,
  Image as ImageIcon,
  Layers,
  Lock,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
  UserCheck,
  Wand2,
} from 'lucide-react';
import {
  generateDecoratedNames,
  generateUnlimitedProfilePresets,
  PROFILE_PRESET_IDEAS,
  type ProfilePresetIdea,
} from '../lib/nameDecorator';
import {
  computeGamingAndStreamingSummary,
  getDiscordAchievementCatalog,
  sanitizeHttpUrl,
} from '../lib/questEngine';
import {
  getPresetFallbackAvatar,
  getPresetFallbackBanner,
  resolveLocalAssetUrl,
} from '../lib/localAssets';
import type {
  ActivityItem,
  DiscordOnlineStatus,
  ManagedAccountSummary,
  PresenceScheduleMode,
  ProfileIdeaResult,
  ProfileSearchCategory,
  VoiceSessionState,
} from '../lib/types';

interface DiscordProfileViewProps {
  selectedAccount: ManagedAccountSummary | null;
  voiceSession: VoiceSessionState;
  onRefreshProfile: (accountId: string) => Promise<void>;
  onUpdateProfile: (
    accountId: string,
    payload: {
      globalName?: string;
      bio?: string;
      avatarUrl?: string;
      avatarDataUri?: string;
      bannerUrl?: string;
      bannerDataUri?: string;
      accentColor?: string;
    }
  ) => Promise<{ warning?: string }>;
  onRestoreBackup: (
    accountId: string,
    backupId?: string
  ) => Promise<{ warning?: string }>;
  onSearchProfiles: (
    query: string,
    category?: ProfileSearchCategory
  ) => Promise<ProfileIdeaResult[]>;
  onDownloadMedia: (url: string, filename: string) => Promise<void>;
  onApplyPresetPresence: (payload: {
    onlineStatus: DiscordOnlineStatus;
    applyToAllAccounts: boolean;
    scheduleMode?: PresenceScheduleMode;
    timezone?: string;
    activities: ActivityItem[];
  }) => Promise<{ assetWarnings?: string[] } | void>;
  onGoConnect: () => void;
}

type SearchCategoryTab = ProfileSearchCategory;
type PresetCategoryTab = 'all' | 'luxury' | 'gaming' | 'anime' | 'video';
type AchievementFilterTab = 'all' | 'unlocked';
type ProfileSubTab = 'overview' | 'badges' | 'editor' | 'library';

function readFileAsDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('تعذر قراءة ملف الصورة.'));
      }
    };
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });
}

export const DiscordProfileView: React.FC<DiscordProfileViewProps> = ({
  selectedAccount,
  voiceSession,
  onRefreshProfile,
  onUpdateProfile,
  onRestoreBackup,
  onSearchProfiles,
  onDownloadMedia,
  onApplyPresetPresence,
  onGoConnect,
}) => {
  const profile = selectedAccount?.profile ?? null;

  const [baseName, setBaseName] = useState(
    profile?.globalName || selectedAccount?.globalName || selectedAccount?.username || 'السلطان'
  );
  const [decoratedName, setDecoratedName] = useState(
    profile?.globalName || selectedAccount?.globalName || ''
  );
  const [bioInput, setBioInput] = useState(profile?.bio || '');
  const [avatarUrlInput, setAvatarUrlInput] = useState('');
  const [avatarDataUri, setAvatarDataUri] = useState<string | null>(null);
  const [bannerUrlInput, setBannerUrlInput] = useState('');
  const [bannerDataUri, setBannerDataUri] = useState<string | null>(null);
  const [accentInput, setAccentInput] = useState(profile?.accentColor || '#18181b');
  const [accentTouched, setAccentTouched] = useState(false);

  const [previewAvatarOverride, setPreviewAvatarOverride] = useState<string | null>(null);
  const [previewBannerOverride, setPreviewBannerOverride] = useState<string | null>(null);
  const [previewAccentOverride, setPreviewAccentOverride] = useState<string | null>(null);

  const [activeProfileTab, setActiveProfileTab] = useState<ProfileSubTab>('overview');
  const [achievementFilter, setAchievementFilter] = useState<AchievementFilterTab>('unlocked');
  const [presetCategory, setPresetCategory] = useState<PresetCategoryTab>('all');
  const [unlimitedSeed, setUnlimitedSeed] = useState(1);
  const [unlimitedPresets, setUnlimitedPresets] = useState<ProfilePresetIdea[]>(() =>
    generateUnlimitedProfilePresets(1, 'all', 9)
  );

  const [refreshing, setRefreshing] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileWarning, setProfileWarning] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchCategory, setSearchCategory] = useState<SearchCategoryTab>('all');
  const [internetProfiles, setInternetProfiles] = useState<ProfileIdeaResult[]>([]);
  const [searchingProfiles, setSearchingProfiles] = useState(false);

  useEffect(() => {
    setAvatarUrlInput('');
    setAvatarDataUri(null);
    setBannerUrlInput('');
    setBannerDataUri(null);
    setProfileError(null);
    setProfileMsg(null);
    setProfileWarning(null);
    setPreviewAvatarOverride(null);
    setPreviewBannerOverride(null);
    setPreviewAccentOverride(null);
  }, [selectedAccount?.id]);

  useEffect(() => {
    const nextName =
      profile?.globalName || selectedAccount?.globalName || selectedAccount?.username || 'Damnit';
    setBaseName(nextName);
    setDecoratedName(nextName);
    setBioInput(profile?.bio || '');
    setAccentInput(profile?.accentColor || '#18181b');
    setAccentTouched(false);
    setPreviewAvatarOverride(null);
    setPreviewBannerOverride(null);
    setPreviewAccentOverride(null);
  }, [selectedAccount?.id, profile?.globalName, profile?.bio, profile?.accentColor]);

  const variants = useMemo(() => generateDecoratedNames(baseName), [baseName]);

  const badges = useMemo(() => profile?.badges ?? [], [profile?.badges]);
  const accountQuests = selectedAccount?.quests ?? [];
  const gamingStreamingSummary = useMemo(
    () => computeGamingAndStreamingSummary(accountQuests, voiceSession),
    [accountQuests, voiceSession]
  );
  const achievementsCatalog = useMemo(
    () => getDiscordAchievementCatalog(badges, accountQuests, voiceSession),
    [badges, accountQuests, voiceSession]
  );
  const extraAccountBadges = useMemo(() => {
    const knownPrefixes = [
      'streaming',
      'quest_completed',
      'orbs_apprentice',
      'active_developer',
      'premium',
      'guild_booster',
      'hypesquad_house_',
      'legacy_username',
      'early_supporter',
      'bug_hunter_',
      'verified_developer',
      'certified_moderator',
      'partner',
      'staff',
    ];
    return badges.filter(
      (b) => !knownPrefixes.some((prefix) => b.id.toLowerCase().startsWith(prefix))
    );
  }, [badges]);

  const unlockedCount = useMemo(
    () =>
      achievementsCatalog.filter((a) => a.unlocked).length + extraAccountBadges.length,
    [achievementsCatalog, extraAccountBadges.length]
  );

  const filteredPresets = useMemo(
    () =>
      presetCategory === 'all'
        ? PROFILE_PRESET_IDEAS
        : PROFILE_PRESET_IDEAS.filter((p) => p.categoryId === presetCategory),
    [presetCategory]
  );

  const triggerDownload = async (key: string, url: string | null | undefined, filename: string) => {
    if (!url) return;
    setProfileError(null);
    setDownloadingKey(key);
    try {
      await onDownloadMedia(url, filename);
      setProfileMsg(`تم بدء تحميل الملف (${filename}) بنجاح.`);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'تعذر تحميل الصورة.');
    } finally {
      setDownloadingKey(null);
    }
  };

  const runSearch = async (
    queryText = searchQuery,
    category: SearchCategoryTab = searchCategory
  ) => {
    setSearchingProfiles(true);
    try {
      const defaultQuery =
        category === 'luxury'
          ? 'cyberpunk'
          : category === 'discord'
            ? 'gaming'
            : category === 'video'
              ? 'Arcane'
              : category === 'gaming'
                ? 'Valorant'
                : category === 'music'
                  ? 'Fairuz'
                  : 'Gojo';
      const results = await onSearchProfiles(
        queryText.trim() || defaultQuery,
        category
      );
      setInternetProfiles(results);
    } finally {
      setSearchingProfiles(false);
    }
  };

  useEffect(() => {
    void runSearch('', 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const applyProfilePayload = async (
    payload: {
      globalName?: string;
      bio?: string;
      avatarUrl?: string;
      avatarDataUri?: string;
      bannerUrl?: string;
      bannerDataUri?: string;
      accentColor?: string;
    },
    successText: string
  ) => {
    if (!selectedAccount) return;
    setProfileError(null);
    setProfileMsg(null);
    setProfileWarning(null);
    setSavingProfile(true);
    try {
      const res = await onUpdateProfile(selectedAccount.id, payload);
      setProfileMsg(successText);
      if (res.warning) setProfileWarning(res.warning);
      setPreviewAvatarOverride(null);
      setPreviewBannerOverride(null);
      setPreviewAccentOverride(null);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'تعذر تحديث البروفايل على ديسكورد.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveCustomToDiscord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    await applyProfilePayload(
      {
        globalName: decoratedName.trim() || baseName.trim(),
        bio: bioInput,
        avatarDataUri: avatarDataUri || undefined,
        avatarUrl: !avatarDataUri && avatarUrlInput.trim() ? avatarUrlInput.trim() : undefined,
        bannerDataUri: bannerDataUri || undefined,
        bannerUrl: !bannerDataUri && bannerUrlInput.trim() ? bannerUrlInput.trim() : undefined,
        accentColor: accentTouched ? accentInput : undefined,
      },
      'تم تفعيل وحفظ التغييرات على حسابك في ديسكورد مع الاحتفاظ بنسخة سابقة لبروفايلك.'
    );
  };

  const handleApplyPreset = async (preset: ProfilePresetIdea) => {
    const styledName = preset.nameTemplate(baseName);
    setDecoratedName(styledName);
    setBioInput(preset.bio);
    setAvatarUrlInput(preset.avatarUrl);
    setAvatarDataUri(null);
    setBannerUrlInput(preset.bannerUrl);
    setBannerDataUri(null);
    setAccentInput(preset.accentHex);

    if (!selectedAccount) {
      setPreviewAvatarOverride(preset.avatarUrl);
      setPreviewBannerOverride(preset.bannerUrl);
      setPreviewAccentOverride(preset.accentHex);
      setProfileMsg(`تمت معاينة بروفايل «${preset.titleAr}» — اربط حسابك لتفعيله على ديسكورد.`);
      return;
    }

    setProfileError(null);
    setProfileMsg(null);
    setProfileWarning(null);
    setSavingProfile(true);
    try {
      let profileUpdatedOk = false;
      let profileFailMsg = '';
      let warningText = '';
      try {
        const res = await onUpdateProfile(selectedAccount.id, {
          globalName: styledName,
          bio: preset.bio,
          avatarUrl: preset.avatarUrl,
          bannerUrl: preset.bannerUrl,
          accentColor: preset.accentHex,
        });
        profileUpdatedOk = true;
        if (res.warning) warningText = res.warning;
      } catch (profileErr) {
        profileFailMsg =
          profileErr instanceof Error ? profileErr.message : 'تعذر تحديث البروفايل على ديسكورد.';
      }

      let browserTz = 'Asia/Riyadh';
      try {
        browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Riyadh';
      } catch {
        // Keep default
      }

      await onApplyPresetPresence({
        onlineStatus: preset.onlineStatus,
        applyToAllAccounts: false,
        scheduleMode: 'scheduled',
        timezone: browserTz,
        activities: preset.activities,
      });

      setPreviewAvatarOverride(null);
      setPreviewBannerOverride(null);
      setPreviewAccentOverride(null);

      if (profileUpdatedOk) {
        setProfileMsg(
          `تم تفعيل بروفايل «${preset.titleAr}» (صورة + اسم + بايو + أنشطة مجدولة) وحفظ نسخة سابقة لبروفايلك.`
        );
        if (warningText) setProfileWarning(warningText);
      } else {
        setProfileError(profileFailMsg);
        setProfileWarning('تم تفعيل أنشطة الحالة المجدولة، لكن تحديث بيانات البروفايل في ديسكورد رُفض بالسبب أعلاه.');
      }
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'تعذر تفعيل البروفايل على ديسكورد.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleApplyInternetProfile = async (item: ProfileIdeaResult) => {
    setAvatarUrlInput(item.avatarUrl);
    setAvatarDataUri(null);
    setBannerUrlInput(item.bannerUrl || '');
    setBannerDataUri(null);
    if (!selectedAccount) {
      setPreviewAvatarOverride(item.avatarUrl);
      setPreviewBannerOverride(item.bannerUrl);
      setProfileMsg(`تمت معاينة «${item.title}» — اربط حسابك لتفعيله على ديسكورد.`);
      return;
    }

    await applyProfilePayload(
      {
        avatarUrl: item.avatarUrl,
        bannerUrl: item.bannerUrl || undefined,
      },
      `تم وضع صورة وبنر «${item.title}» على حسابك في ديسكورد وحفظ نسخة سابقة لبروفايلك.`
    );
  };

  const handleRestore = async (backupId: string) => {
    if (!selectedAccount) return;
    setProfileError(null);
    setProfileMsg(null);
    setProfileWarning(null);
    setRestoringId(backupId);
    try {
      const res = await onRestoreBackup(selectedAccount.id, backupId);
      setProfileMsg('تمت استعادة النسخة السابقة لبروفايلك على ديسكورد بنجاح.');
      if (res.warning) setProfileWarning(res.warning);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'تعذر استعادة النسخة السابقة.'
      );
    } finally {
      setRestoringId(null);
    }
  };

  const displayAvatar =
    previewAvatarOverride ||
    profile?.avatarUrl ||
    selectedAccount?.avatarUrl ||
    '/assets/aistudio/damnit_avatar_3_4048e908.gif';
  const displayBanner = previewBannerOverride ?? profile?.bannerUrl ?? null;
  const displayAccent = previewAccentOverride || profile?.accentColor || '#1E2433';
  const displayName =
    decoratedName || profile?.globalName || selectedAccount?.globalName || 'اسم الحساب';
  const backups = selectedAccount?.profileBackups ?? [];
  const hasPreviewOverride = Boolean(
    previewAvatarOverride || previewBannerOverride || previewAccentOverride
  );

  return (
    <div className="space-y-8">
      {/* Section 1: Authentic Discord Account Profile, ALL Achievements & Previous Backups */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 overflow-hidden">
        <div
          className="h-36 w-full relative"
          style={{ backgroundColor: displayAccent }}
        >
          {displayBanner && (
            <img
              src={displayBanner}
              alt="غلاف البروفايل"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          )}
        </div>

        <div className="p-6 pt-0">
          <div className="flex flex-wrap items-end justify-between gap-4 -mt-12 mb-4 relative z-10">
            <img
              src={displayAvatar}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="h-24 w-24 rounded-full object-cover border-4 border-[#0A0A0A] bg-black shrink-0 shadow-lg"
            />

            <div className="flex flex-wrap items-center gap-2 pt-14 sm:pt-0">
              {displayAvatar && (
                <button
                  type="button"
                  disabled={downloadingKey === 'hero-avatar'}
                  onClick={() =>
                    void triggerDownload(
                      'hero-avatar',
                      displayAvatar,
                      `discord-avatar-${selectedAccount?.username || 'profile'}.png`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                  {downloadingKey === 'hero-avatar' ? 'جاري التحميل...' : 'تحميل الصورة'}
                </button>
              )}
              {displayBanner && (
                <button
                  type="button"
                  disabled={downloadingKey === 'hero-banner'}
                  onClick={() =>
                    void triggerDownload(
                      'hero-banner',
                      displayBanner,
                      `discord-banner-${selectedAccount?.username || 'profile'}.jpg`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                  {downloadingKey === 'hero-banner' ? 'جاري التحميل...' : 'تحميل البنر'}
                </button>
              )}
              {hasPreviewOverride && (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewAvatarOverride(null);
                    setPreviewBannerOverride(null);
                    setPreviewAccentOverride(null);
                  }}
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20 whitespace-nowrap"
                >
                  إنهاء المعاينة والعودة لحسابي
                </button>
              )}
              {selectedAccount ? (
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={async () => {
                    setRefreshing(true);
                    try {
                      await onRefreshProfile(selectedAccount.id);
                    } finally {
                      setRefreshing(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-4 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap shrink-0"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {refreshing ? 'جاري التحديث...' : 'تحديث البروفايل والشارات'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onGoConnect}
                  className="rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200 whitespace-nowrap shrink-0"
                >
                  ربط حساب ديسكورد
                </button>
              )}
            </div>
          </div>

          <div className="mb-5 min-w-0">
            <h2 className="font-display text-xl font-bold text-white truncate">
              {selectedAccount ? displayName : 'اربط حسابك لعرض شكلك وإنجازاتك الحقيقية'}
            </h2>
            <p className="text-xs text-zinc-400 truncate mt-0.5" dir="ltr">
              {selectedAccount
                ? `@${selectedAccount.username} · ID: ${selectedAccount.id}`
                : 'معاينة حية لبروفايل ديسكورد'}
            </p>
          </div>

          {profileError && (
            <p role="alert" className="mb-4 text-xs text-red-400 font-medium">
              {profileError}
            </p>
          )}
          {profileMsg && (
            <p className="mb-4 text-xs text-white font-medium">{profileMsg}</p>
          )}
          {profileWarning && (
            <p className="mb-4 text-xs text-amber-300 font-medium">{profileWarning}</p>
          )}
          {profile?.profileFetchWarning && (
            <p className="mb-4 text-xs text-amber-300 font-medium">
              {profile.profileFetchWarning}
            </p>
          )}

          {/* Organized 4-Tab Sub-Navigation inside Profile & Badges */}
          <div
            role="tablist"
            aria-label="أقسام البروفايل والشارات"
            className="flex flex-wrap items-center gap-2 pt-4 pb-4 border-t border-b border-white/12"
          >
            {(
              [
                {
                  id: 'overview' as const,
                  label: `النبذة والنسخ (${backups.length})`,
                  icon: <History className="h-3.5 w-3.5" aria-hidden="true" />,
                },
                {
                  id: 'badges' as const,
                  label: `الشارات والإنجازات (${unlockedCount})`,
                  icon: <Award className="h-3.5 w-3.5" aria-hidden="true" />,
                },
                {
                  id: 'editor' as const,
                  label: 'تعديل البروفايل والزخرفة',
                  icon: <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />,
                },
                {
                  id: 'library' as const,
                  label: 'البروفايلات اللامحدودة والبحث',
                  icon: <Layers className="h-3.5 w-3.5" aria-hidden="true" />,
                },
              ]
            ).map((tab) => {
              const active = activeProfileTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveProfileTab(tab.id)}
                  className={`relative inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap overflow-hidden ${
                    active
                      ? 'text-black'
                      : 'bg-black border border-white/12 text-zinc-300 hover:text-white hover:border-white/30'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="profileSubTabBg"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-white"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-2">
                    {tab.icon}
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeProfileTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="pt-5"
            >
              {activeProfileTab === 'overview' && (
                /* Bio + Previous Profile Backups */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-2">
              <h3 className="text-xs font-semibold text-zinc-300">النبذة التعريفية (Bio)</h3>
              <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-line bg-black border border-white/12 rounded-lg p-3.5 min-h-[82px]">
                {bioInput.trim() || 'لا توجد نبذة مكتوبة في الحساب حالياً.'}
              </p>
            </div>

            <div className="lg:col-span-7 space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                <History className="h-4 w-4 text-white" aria-hidden="true" />
                النسخ السابقة المحفوظة (استعادة البروفايل السابق) ({backups.length})
              </h3>

              {backups.length === 0 ? (
                <div className="rounded-lg bg-black border border-white/12 p-4 text-xs text-zinc-400 leading-relaxed">
                  عند تفعيل أي بروفايل جاهز أو تغيير صورتك وبنرك، يتم حفظ نسخة احتياطية كاملة من بروفايلك السابق هنا تلقائياً لتتمكن من استعادته بضغطة زر.
                </div>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto pl-1">
                  {backups.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-lg bg-black border border-white/12 p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {b.avatarUrl ? (
                          <img
                            src={b.avatarUrl}
                            alt={b.globalName}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 rounded-full object-cover border border-white/10 shrink-0 bg-[#141414]"
                          />
                        ) : (
                          <div className="h-10 w-10 rounded-full bg-[#141414] border border-white/10 flex items-center justify-center shrink-0">
                            <ImageIcon className="h-4 w-4 text-zinc-500" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-white truncate">
                            {b.globalName || 'البروفايل السابق'} · {b.label}
                          </p>
                          <p className="text-xs text-zinc-400 truncate">
                            {b.bio || 'بدون بايو'} · {new Date(b.savedAt).toLocaleString('ar-EG')}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={restoringId === b.id}
                        onClick={() => void handleRestore(b.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 hover:bg-white/12 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                        {restoringId === b.id ? 'جاري الاستعادة...' : 'استعادة البروفايل السابق'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
              )}

              {activeProfileTab === 'badges' && (
                /* Complete Discord Achievements, Gaming Hours & Streaming Badges Section */
                <div className="space-y-5">
            {/* Gaming & Streaming Hours Badge Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-black border border-white/10 p-4 flex items-center gap-3.5">
                <div className="h-11 w-11 rounded-lg bg-white/15 border border-white/30 flex items-center justify-center shrink-0">
                  <Radio className="h-5 w-5 text-white" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-zinc-400">شارة الستريمنغ وساعات البث</p>
                  <p className="text-sm font-bold text-white truncate">
                    {gamingStreamingSummary.streamingTier >= 1
                      ? `${gamingStreamingSummary.streamingTierNameAr} (المستوى ${gamingStreamingSummary.streamingTier})`
                      : 'لم تُفتح بعد (أكمل 5 س بث)'}
                  </p>
                  <p className="text-[11px] text-zinc-400 font-mono-tabular mt-0.5">
                    {gamingStreamingSummary.streamingHoursTotal.toFixed(2)} س بث · {gamingStreamingSummary.streamingProgressPercent}% نحو {gamingStreamingSummary.streamingNextTierHours} س
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-black border border-white/10 p-4 flex items-center gap-3.5">
                <div className="h-11 w-11 rounded-lg bg-white/15 border border-white/30 flex items-center justify-center shrink-0">
                  <Gamepad2 className="h-5 w-5 text-white" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-zinc-400">شارة الألعاب وساعات اللعب</p>
                  <p className="text-sm font-bold text-white font-mono-tabular truncate">
                    {gamingStreamingSummary.gamingHoursTotal.toFixed(2)} ساعة مسجلة
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {gamingStreamingSummary.completedPlayQuests} مهمة ألعاب مكتملة · {gamingStreamingSummary.completedVideoQuests} فيديو
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-black border border-white/10 p-4 flex items-center gap-3.5">
                <div className="h-11 w-11 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                  <Award className="h-5 w-5 text-amber-400" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-zinc-400">شارات الحساب الحقيقية</p>
                  <p className="text-sm font-bold text-white font-mono-tabular truncate">
                    {badges.length} شارة رسمية في ديسكورد
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {gamingStreamingSummary.completedStreamQuests} مهمة بث جماعي منجزة
                  </p>
                </div>
              </div>
            </div>

            {/* Real Unlocked Badges directly from Discord Account */}
            {selectedAccount && (
              <div className="rounded-xl bg-black border border-white/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-white flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-white" aria-hidden="true" />
                    شارات حسابك الفعلية كما يرجعها ديسكورد ({badges.length})
                  </h3>
                  <span className="text-[11px] text-zinc-400">
                    مأخوذة مباشرة من ملف حسابك الرسمي دون إضافة أي شارات غير مملوكة
                  </span>
                </div>

                {badges.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    لم يرجع ديسكورد شارات نشطة على هذا الحساب بعد — اضغط «تحديث البروفايل والشارات» لإعادة الفحص.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {badges.map((b) => (
                      <div
                        key={b.id}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#0A0A0A] border border-white/30 px-3 py-1.5"
                      >
                        {b.iconUrl ? (
                          <img
                            src={b.iconUrl}
                            alt={b.description}
                            referrerPolicy="no-referrer"
                            className="h-5 w-5 object-contain shrink-0"
                          />
                        ) : (
                          <Award className="h-4 w-4 text-white shrink-0" aria-hidden="true" />
                        )}
                        <span className="text-xs font-medium text-white">{b.description}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Award className="h-4 w-4 text-white" aria-hidden="true" />
                  شاراتك المفتوحة ودليل الإنجازات ({unlockedCount} مفتوحة حالياً)
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  تظهر افتراضياً الشارات التي تمتلكها فعلاً وشارات الألعاب والستريمنغ الخاصة بك — ويمكنك التبديل لعرض كل شارات ديسكورد.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="تصفية الإنجازات"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-black border border-white/12 self-start"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={achievementFilter === 'unlocked'}
                  onClick={() => setAchievementFilter('unlocked')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                    achievementFilter === 'unlocked'
                      ? 'bg-white text-black'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  المفتوحة بحسابي ({unlockedCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={achievementFilter === 'all'}
                  onClick={() => setAchievementFilter('all')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                    achievementFilter === 'all'
                      ? 'bg-white text-black'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  كل الشارات المرجعية ({achievementsCatalog.length + extraAccountBadges.length})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Extra unlocked badges from account (e.g., guild badges, partner badges) */}
              {extraAccountBadges.map((badge) => (
                <div
                  key={badge.id}
                  className="flex items-start gap-3 rounded-lg bg-black border border-white/30 p-3"
                >
                  {badge.iconUrl ? (
                    <img
                      src={badge.iconUrl}
                      alt={badge.description}
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 object-contain shrink-0"
                    />
                  ) : (
                    <Award className="h-7 w-7 text-white shrink-0" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-white truncate">
                        {badge.description}
                      </p>
                      <CheckCircle2 className="h-3.5 w-3.5 text-white shrink-0" aria-hidden="true" />
                    </div>
                    <p className="text-xs text-zinc-200 mt-0.5">مفتوحة في حسابك</p>
                  </div>
                </div>
              ))}

              {/* Full official Discord Achievements catalog */}
              {achievementsCatalog
                .filter((item) => (achievementFilter === 'unlocked' ? item.unlocked : true))
                .map((item) => (
                  <div
                    key={item.id}
                    className={`flex items-start gap-3 rounded-lg bg-black border p-3 transition-colors ${
                      item.unlocked
                        ? 'border-white/30'
                        : 'border-white/12 opacity-75'
                    }`}
                  >
                    <img
                      src={resolveLocalAssetUrl(item.iconUrl)}
                      alt={item.titleAr}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className={`h-8 w-8 object-contain shrink-0 ${
                        item.unlocked ? '' : 'grayscale opacity-70'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-white truncate">
                          {item.titleAr}
                        </p>
                        {item.unlocked ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-white shrink-0" aria-hidden="true" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                        {item.descriptionAr}
                      </p>
                    </div>
                  </div>
                ))}
            </div>
          </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      {/* Section 2: Name Decorator, Custom Avatar/Banner & Direct Discord Account Update */}
      {activeProfileTab === 'editor' && (
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
            <Wand2 className="h-4 w-4 text-white" aria-hidden="true" />
            تخصيص الصورة والبنر والاسم والبايو مباشرة على ديسكورد
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            ارفع صورة وبنر مخصصين أو ضع روابطهما واختر زخرفة اسمك — يتم حفظ نسخة احتياطية لبروفايلك تلقائياً قبل كل تعديل.
          </p>
        </div>

        <form onSubmit={handleSaveCustomToDiscord} className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-4">
              <label htmlFor="base-name-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
                الاسم الأساسي لتوليد الزخارف
              </label>
              <input
                id="base-name-input"
                type="text"
                value={baseName}
                onChange={(e) => setBaseName(e.target.value)}
                placeholder="اكتب اسمك هنا..."
                className="w-full rounded-lg bg-black border border-white/10 px-3.5 py-2.5 text-xs text-white focus:border-white focus:outline-none"
              />
            </div>

            <div className="lg:col-span-4">
              <label htmlFor="decorated-name-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
                الاسم النهائي الذي سيظهر في ديسكورد
              </label>
              <input
                id="decorated-name-input"
                type="text"
                maxLength={32}
                value={decoratedName}
                onChange={(e) => setDecoratedName(e.target.value)}
                placeholder="اختر زخرفة أو عدّل يدوياً..."
                className="w-full rounded-lg bg-black border border-white/10 px-3.5 py-2.5 text-xs text-white focus:border-white focus:outline-none"
              />
            </div>

            <div className="lg:col-span-4">
              <label htmlFor="profile-bio-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
                النبذة التعريفية (Bio)
              </label>
              <input
                id="profile-bio-input"
                type="text"
                maxLength={190}
                value={bioInput}
                onChange={(e) => setBioInput(e.target.value)}
                placeholder="اكتب بايو الحساب..."
                className="w-full rounded-lg bg-black border border-white/10 px-3.5 py-2.5 text-xs text-white focus:border-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-5">
              <label htmlFor="custom-avatar-url" className="block text-xs font-medium text-zinc-300 mb-1.5">
                صورة البروفايل المخصصة (رابط أو رفع ملف)
              </label>
              <div className="flex gap-2">
                <input
                  id="custom-avatar-url"
                  type="url"
                  dir="ltr"
                  value={avatarUrlInput}
                  onChange={(e) => {
                    setAvatarUrlInput(e.target.value);
                    setAvatarDataUri(null);
                  }}
                  placeholder="https://..."
                  className="flex-1 rounded-lg bg-black border border-white/10 px-3 py-2 text-xs text-white text-left focus:border-white focus:outline-none"
                />
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs text-white cursor-pointer whitespace-nowrap shrink-0">
                  <Upload className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                  <span>{avatarDataUri ? 'تم اختيار ملف' : 'رفع صورة'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.currentTarget.value = '';
                      if (!f) return;
                      try {
                        setProfileError(null);
                        const data = await readFileAsDataUri(f);
                        setAvatarDataUri(data);
                        setPreviewAvatarOverride(data);
                      } catch (err) {
                        setProfileError(err instanceof Error ? err.message : 'تعذر قراءة ملف الصورة.');
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="lg:col-span-5">
              <label htmlFor="custom-banner-url" className="block text-xs font-medium text-zinc-300 mb-1.5">
                بنر البروفايل المخصص (رابط أو رفع ملف)
              </label>
              <div className="flex gap-2">
                <input
                  id="custom-banner-url"
                  type="url"
                  dir="ltr"
                  value={bannerUrlInput}
                  onChange={(e) => {
                    setBannerUrlInput(e.target.value);
                    setBannerDataUri(null);
                  }}
                  placeholder="https://..."
                  className="flex-1 rounded-lg bg-black border border-white/10 px-3 py-2 text-xs text-white text-left focus:border-white focus:outline-none"
                />
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs text-white cursor-pointer whitespace-nowrap shrink-0">
                  <Upload className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                  <span>{bannerDataUri ? 'تم اختيار بنر' : 'رفع بنر'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.currentTarget.value = '';
                      if (!f) return;
                      try {
                        setProfileError(null);
                        const data = await readFileAsDataUri(f);
                        setBannerDataUri(data);
                        setPreviewBannerOverride(data);
                      } catch (err) {
                        setProfileError(err instanceof Error ? err.message : 'تعذر قراءة ملف البنر.');
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="custom-accent-color" className="block text-xs font-medium text-zinc-300 mb-1.5">
                لون الغلاف
              </label>
              <input
                id="custom-accent-color"
                type="color"
                value={accentInput}
                onChange={(e) => {
                  setAccentInput(e.target.value);
                  setAccentTouched(true);
                  setPreviewAccentOverride(e.target.value);
                }}
                className="h-9 w-full rounded-lg bg-black border border-white/10 p-1 cursor-pointer"
              />
            </div>
          </div>

          {(profileError || profileMsg || profileWarning) && (
            <div className="rounded-lg bg-black border border-white/10 p-3 space-y-1 text-xs">
              {profileError && <p role="alert" className="text-red-400 font-medium">{profileError}</p>}
              {profileMsg && <p className="text-white font-medium">{profileMsg}</p>}
              {profileWarning && <p className="text-amber-300 font-medium">{profileWarning}</p>}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-zinc-400">
              يتم التعديل بأمان وحفظ نسخة احتياطية كاملة لبروفايلك السابق تلقائياً (الصور المدعومة في ديسكورد: PNG / JPG / GIF).
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (avatarDataUri || avatarUrlInput.trim()) {
                    setPreviewAvatarOverride(avatarDataUri || sanitizeHttpUrl(avatarUrlInput));
                  }
                  if (bannerDataUri || bannerUrlInput.trim()) {
                    setPreviewBannerOverride(bannerDataUri || sanitizeHttpUrl(bannerUrlInput));
                  }
                  setPreviewAccentOverride(accentInput);
                }}
                className="rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-xs font-medium text-white whitespace-nowrap"
              >
                معاينة بالبطاقة
              </button>
              <button
                type="submit"
                disabled={!selectedAccount || savingProfile}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-45 whitespace-nowrap"
              >
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {savingProfile
                  ? 'جاري الحفظ والتفعيل...'
                  : 'تفعيل وحفظ التغييرات على ديسكورد'}
              </button>
            </div>
          </div>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-white/12">
          {variants.map((v) => (
            <div
              key={v.id}
              className="rounded-lg bg-black border border-white/12 p-3 flex flex-col justify-between gap-2.5"
            >
              <div>
                <p className="text-xs text-zinc-400">{v.labelAr}</p>
                <p className="mt-1 text-sm font-semibold text-white truncate">{v.value}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDecoratedName(v.value)}
                  className="flex-1 rounded-md bg-white/8 hover:bg-white/15 px-2.5 py-1.5 text-xs font-medium text-white"
                >
                  اختيار
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy(v.id, v.value)}
                  aria-label={`نسخ ${v.labelAr}`}
                  className="rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white"
                >
                  {copiedId === v.id ? (
                    <Check className="h-3.5 w-3.5 text-white" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
      )}

      {/* Section 3: Curated + Unlimited Generated Profiles & External Search */}
      {activeProfileTab === 'library' && (
      <div className="space-y-6">
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />
              بروفايلات أصلية وفخمة جاهزة ({filteredPresets.length} + {unlimitedPresets.length} مولّد)
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              مجموعة مختارة من أعمال Wallhaven 4K وSteam وRiot Games وAniList وTVMaze + مولّد بروفايلات لا محدود جاهز للتفعيل أو التحميل.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="تصنيف البروفايلات الجاهزة"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-black border border-white/12 self-start"
          >
            {(
              [
                { id: 'all', label: `الكل (${PROFILE_PRESET_IDEAS.length})` },
                { id: 'luxury', label: 'فخم 4K' },
                { id: 'gaming', label: 'ألعاب' },
                { id: 'anime', label: 'أنمي' },
                { id: 'video', label: 'مسلسلات وأفلام' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={presetCategory === tab.id}
                onClick={() => {
                  setPresetCategory(tab.id);
                  const nextSeed = unlimitedSeed + 1;
                  setUnlimitedSeed(nextSeed);
                  setUnlimitedPresets(generateUnlimitedProfilePresets(nextSeed, tab.id, 9));
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  presetCategory === tab.id
                    ? 'bg-white text-black'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {(profileError || profileMsg || profileWarning) && (
          <div className="rounded-lg bg-black border border-white/10 p-3 space-y-1 text-xs">
            {profileError && <p role="alert" className="text-red-400 font-medium">{profileError}</p>}
            {profileMsg && <p className="text-white font-medium">{profileMsg}</p>}
            {profileWarning && <p className="text-amber-300 font-medium">{profileWarning}</p>}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredPresets.map((preset) => (
            <article
              key={preset.id}
              data-testid={`preset-profile-${preset.id}`}
              className="rounded-xl bg-black border border-white/12 overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div
                  className="h-24 w-full relative overflow-hidden"
                  style={{ backgroundColor: preset.accentHex }}
                >
                  <img
                    src={resolveLocalAssetUrl(preset.bannerUrl) || getPresetFallbackBanner(preset.categoryId)}
                    alt={`بنر ${preset.titleAr}`}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (img.dataset.fallbackApplied) return;
                      img.dataset.fallbackApplied = '1';
                      img.src = getPresetFallbackBanner(preset.categoryId);
                    }}
                    className="h-full w-full object-cover"
                  />
                </div>

                <div className="px-4 pb-4">
                  <div className="flex items-end justify-between -mt-8 mb-3 relative z-10">
                    <img
                      src={resolveLocalAssetUrl(preset.avatarUrl) || getPresetFallbackAvatar(preset.categoryId)}
                      alt={preset.titleAr}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (img.dataset.fallbackApplied) return;
                        img.dataset.fallbackApplied = '1';
                        img.src = getPresetFallbackAvatar(preset.categoryId);
                      }}
                      className="h-16 w-16 rounded-full object-cover border-4 border-black bg-[#0A0A0A] shrink-0"
                    />
                    <span className="text-[11px] text-zinc-300 bg-[#0A0A0A]/95 border border-white/10 px-2.5 py-1 rounded-md">
                      {preset.categoryAr} · {preset.sourceName}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="font-display text-sm font-bold text-white">
                      {preset.titleAr}
                    </h3>
                    <p className="text-xs text-white font-medium truncate">
                      الاسم: {preset.nameTemplate(baseName)}
                    </p>
                    <p className="text-xs text-zinc-300 whitespace-pre-line">{preset.bio}</p>
                    <p className="text-xs text-zinc-400 truncate">
                      الجدول: {preset.activities.map((a) => a.name).join(' · ')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="px-4 pb-4 space-y-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewAvatarOverride(preset.avatarUrl);
                      setPreviewBannerOverride(preset.bannerUrl);
                      setPreviewAccentOverride(preset.accentHex);
                      setDecoratedName(preset.nameTemplate(baseName));
                      setBioInput(preset.bio);
                    }}
                    className="rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap"
                  >
                    معاينة
                  </button>
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={() => void handleApplyPreset(preset)}
                    className="flex-1 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-black transition-colors whitespace-nowrap"
                  >
                    {savingProfile ? 'جاري التفعيل...' : 'تفعيل على ديسكورد'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={downloadingKey === `preset-av-${preset.id}`}
                    onClick={() =>
                      void triggerDownload(
                        `preset-av-${preset.id}`,
                        preset.avatarUrl,
                        `${preset.id}-avatar.jpg`
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-white/4 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 whitespace-nowrap"
                  >
                    <Download className="h-3 w-3 text-white" aria-hidden="true" />
                    تحميل الصورة
                  </button>
                  <button
                    type="button"
                    disabled={downloadingKey === `preset-bn-${preset.id}`}
                    onClick={() =>
                      void triggerDownload(
                        `preset-bn-${preset.id}`,
                        preset.bannerUrl,
                        `${preset.id}-banner.jpg`
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-white/4 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 whitespace-nowrap"
                  >
                    <Download className="h-3 w-3 text-white" aria-hidden="true" />
                    تحميل البنر
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* Unlimited Profile Presets Generator Section */}
        <div className="pt-6 border-t border-white/12 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                <Wand2 className="h-4 w-4 text-white" aria-hidden="true" />
                مولّد البروفايلات الجاهزة بلا حدود ({unlimitedPresets.length} قالب جاهز حالياً)
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                اضغط لتوليد دفعات جديدة غير محدودة من البروفايلات (اسم مزخرف + بايو + صورة + بنر + نشاط مخصص) حسب التصنيف المختار.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="generate-unlimited-profiles-btn"
                onClick={() => {
                  const nextSeed = unlimitedSeed + 1;
                  setUnlimitedSeed(nextSeed);
                  setUnlimitedPresets((prev) => [
                    ...generateUnlimitedProfilePresets(nextSeed, presetCategory, 9),
                    ...prev,
                  ]);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                توليد بروفايلات جديدة بلا حدود
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextSeed = unlimitedSeed + 1;
                  setUnlimitedSeed(nextSeed);
                  setUnlimitedPresets(generateUnlimitedProfilePresets(nextSeed, presetCategory, 9));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black px-3 py-2 text-xs font-medium text-zinc-200 hover:text-white whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                دفعة جديدة فقط
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {unlimitedPresets.map((preset) => (
              <article
                key={preset.id}
                data-testid={`unlimited-profile-${preset.id}`}
                className="rounded-xl bg-black border border-white/12 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div
                    className="h-24 w-full relative overflow-hidden"
                    style={{ backgroundColor: preset.accentHex }}
                  >
                    <img
                      src={resolveLocalAssetUrl(preset.bannerUrl) || getPresetFallbackBanner(preset.categoryId)}
                      alt={`بنر ${preset.titleAr}`}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (img.dataset.fallbackApplied) return;
                        img.dataset.fallbackApplied = '1';
                        img.src = getPresetFallbackBanner(preset.categoryId);
                      }}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="px-4 pb-4">
                    <div className="flex items-end justify-between -mt-8 mb-3 relative z-10">
                      <img
                        src={resolveLocalAssetUrl(preset.avatarUrl) || getPresetFallbackAvatar(preset.categoryId)}
                        alt={preset.titleAr}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const img = e.currentTarget;
                          if (img.dataset.fallbackApplied) return;
                          img.dataset.fallbackApplied = '1';
                          img.src = getPresetFallbackAvatar(preset.categoryId);
                        }}
                        className="h-16 w-16 rounded-full object-cover border-4 border-black bg-[#0A0A0A] shrink-0"
                      />
                      <span className="text-[11px] text-zinc-300 bg-[#0A0A0A]/95 border border-white/10 px-2.5 py-1 rounded-md">
                        {preset.categoryAr}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <h4 className="font-display text-sm font-bold text-white truncate">
                        {preset.titleAr}
                      </h4>
                      <p className="text-xs text-white font-medium truncate">
                        الاسم: {preset.nameTemplate(baseName)}
                      </p>
                      <p className="text-xs text-zinc-300 whitespace-pre-line">{preset.bio}</p>
                      <p className="text-xs text-zinc-400 truncate">
                        النشاط: {preset.activities.map((a) => a.name).join(' · ')}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="px-4 pb-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewAvatarOverride(preset.avatarUrl);
                        setPreviewBannerOverride(preset.bannerUrl);
                        setPreviewAccentOverride(preset.accentHex);
                        setDecoratedName(preset.nameTemplate(baseName));
                        setBioInput(preset.bio);
                      }}
                      className="rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap"
                    >
                      معاينة
                    </button>
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={() => void handleApplyPreset(preset)}
                      className="flex-1 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-black transition-colors whitespace-nowrap"
                    >
                      {savingProfile ? 'جاري التفعيل...' : 'تفعيل على ديسكورد'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={downloadingKey === `unlim-av-${preset.id}`}
                      onClick={() =>
                        void triggerDownload(
                          `unlim-av-${preset.id}`,
                          preset.avatarUrl,
                          `${preset.id}-avatar.jpg`
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-white/4 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 whitespace-nowrap"
                    >
                      <Download className="h-3 w-3 text-white" aria-hidden="true" />
                      تحميل الصورة
                    </button>
                    <button
                      type="button"
                      disabled={downloadingKey === `unlim-bn-${preset.id}`}
                      onClick={() =>
                        void triggerDownload(
                          `unlim-bn-${preset.id}`,
                          preset.bannerUrl,
                          `${preset.id}-banner.jpg`
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-white/4 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 whitespace-nowrap"
                    >
                      <Download className="h-3 w-3 text-white" aria-hidden="true" />
                      تحميل البنر
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Section 4: Expanded Trusted External Sources (Wallhaven 4K, Discord Discovery/Servers, Steam, Riot, Nekos GIFs, AniList, TVMaze, Apple Music) */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Film className="h-4 w-4 text-white" aria-hidden="true" />
              مكتبة البحث الموسّعة للصور والبنرات وسيرفرات ديسكورد
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              يجلب تصاميم فخمة 4K وصور متحركة وبنرات وسيرفرات حقيقية من Wallhaven وDiscord Discovery وSteam وNekos.best وRiot Games وAniList وTVMaze مع تحميل مباشر.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="تصنيف بروفايلات الإنترنت"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-black border border-white/12 self-start"
          >
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'luxury', label: 'فخم 4K · Wallhaven' },
                { id: 'discord', label: 'سيرفرات وبروفايلات ديسكورد' },
                { id: 'gaming', label: 'ألعاب · Steam / Riot' },
                { id: 'anime', label: 'أنمي وGIFs · Nekos / AniList' },
                { id: 'video', label: 'أفلام ومسلسلات' },
                { id: 'music', label: 'موسيقى' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={searchCategory === tab.id}
                onClick={() => {
                  setSearchCategory(tab.id);
                  void runSearch(searchQuery, tab.id);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  searchCategory === tab.id
                    ? 'bg-white text-black'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(searchQuery, searchCategory);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
            <label htmlFor="internet-profile-search" className="sr-only">
              ابحث عن شخصية أو لعبة أو خلفية فخمة أو سيرفر ديسكورد
            </label>
            <input
              id="internet-profile-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالإنجليزية (مثال: cyberpunk, samurai, dark knight, valorant, gojo, arcane, car, space)..."
              className="w-full rounded-lg bg-black border border-white/10 py-2.5 pr-10 pl-4 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searchingProfiles}
            className="rounded-lg bg-white px-5 py-2.5 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {searchingProfiles ? 'جاري البحث...' : 'بحث في المصادر الموثوقة'}
          </button>
        </form>

        {(profileError || profileMsg || profileWarning) && (
          <div className="rounded-lg bg-black border border-white/10 p-3 space-y-1 text-xs">
            {profileError && <p role="alert" className="text-red-400 font-medium">{profileError}</p>}
            {profileMsg && <p className="text-white font-medium">{profileMsg}</p>}
            {profileWarning && <p className="text-amber-300 font-medium">{profileWarning}</p>}
          </div>
        )}

        {internetProfiles.length === 0 && !searchingProfiles ? (
          <div className="rounded-lg bg-black border border-white/12 p-6 text-center text-xs text-zinc-400">
            لا توجد نتائج مطابقة حالياً — جرّب كلمة بحث أخرى بالإنجليزية أو بدّل المصدر.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {internetProfiles.map((item) => {
              const safeSource = sanitizeHttpUrl(item.sourceUrl || '');
              return (
                <article
                  key={item.id}
                  data-testid={`internet-profile-${item.id}`}
                  className="rounded-xl bg-black border border-white/12 overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="h-24 w-full bg-[#141414] relative overflow-hidden">
                      {item.bannerUrl ? (
                        <img
                          src={resolveLocalAssetUrl(item.bannerUrl) || getPresetFallbackBanner(item.category)}
                          alt={`بنر ${item.title}`}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (img.dataset.fallbackApplied) return;
                            img.dataset.fallbackApplied = '1';
                            img.src = getPresetFallbackBanner(item.category);
                          }}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="h-full w-full bg-gradient-to-r from-[#141414] to-[#1F1F23]" />
                      )}
                      {item.sourceName && (
                        <span className="absolute top-2 left-2 rounded bg-black/85 border border-white/10 px-2 py-0.5 text-[10px] text-zinc-200">
                          {item.sourceName}
                        </span>
                      )}
                    </div>

                    <div className="px-4 pb-3">
                      <div className="flex items-end justify-between -mt-7 mb-2 relative z-10">
                        <img
                          src={resolveLocalAssetUrl(item.avatarUrl) || getPresetFallbackAvatar(item.category)}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (img.dataset.fallbackApplied) return;
                            img.dataset.fallbackApplied = '1';
                            img.src = getPresetFallbackAvatar(item.category);
                          }}
                          className="h-14 w-14 rounded-full object-cover border-4 border-black bg-[#141414] shrink-0"
                        />
                        {safeSource && (
                          <a
                            href={safeSource}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`فتح مصدر ${item.title}`}
                            className="text-zinc-400 hover:text-white p-1"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                      <h3 className="text-xs font-bold text-white truncate">{item.title}</h3>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">{item.subtitle}</p>
                    </div>
                  </div>

                  <div className="px-4 pb-4 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingProfile}
                        onClick={() => void handleApplyInternetProfile(item)}
                        className="flex-1 rounded-md bg-white hover:bg-zinc-200 disabled:opacity-50 px-2.5 py-1.5 text-xs font-semibold text-black whitespace-nowrap"
                      >
                        تفعيل على ديسكورد
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewAvatarOverride(item.avatarUrl);
                          setPreviewBannerOverride(item.bannerUrl);
                          setAvatarUrlInput(item.avatarUrl);
                          setAvatarDataUri(null);
                          setBannerUrlInput(item.bannerUrl || '');
                          setBannerDataUri(null);
                        }}
                        className="rounded-md bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                      >
                        معاينة
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy(`img-${item.id}`, item.avatarUrl)}
                        className="rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white whitespace-nowrap"
                      >
                        {copiedId === `img-${item.id}` ? 'تم النسخ' : 'نسخ'}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={downloadingKey === `net-av-${item.id}`}
                        onClick={() =>
                          void triggerDownload(
                            `net-av-${item.id}`,
                            item.avatarUrl,
                            `${item.id}-avatar.jpg`
                          )
                        }
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-white/4 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 whitespace-nowrap"
                      >
                        <Download className="h-3 w-3 text-white" aria-hidden="true" />
                        تحميل الصورة
                      </button>
                      {item.bannerUrl ? (
                        <button
                          type="button"
                          disabled={downloadingKey === `net-bn-${item.id}`}
                          onClick={() =>
                            void triggerDownload(
                              `net-bn-${item.id}`,
                              item.bannerUrl,
                              `${item.id}-banner.jpg`
                            )
                          }
                          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-white/4 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 whitespace-nowrap"
                        >
                          <Download className="h-3 w-3 text-white" aria-hidden="true" />
                          تحميل البنر
                        </button>
                      ) : (
                        <span className="inline-flex items-center justify-center rounded-md border border-white/5 px-2.5 py-1.5 text-[11px] text-zinc-500">
                          بدون بنر
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      </div>
      )}
    </div>
  );
};
