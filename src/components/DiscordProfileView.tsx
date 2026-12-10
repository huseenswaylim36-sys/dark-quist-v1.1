import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Film,
  History,
  Image as ImageIcon,
  Lock,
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
  PROFILE_PRESET_IDEAS,
  type ProfilePresetIdea,
} from '../lib/nameDecorator';
import { getDiscordAchievementCatalog, sanitizeHttpUrl } from '../lib/questEngine';
import type {
  ActivityItem,
  DiscordOnlineStatus,
  ManagedAccountSummary,
  ProfileIdeaResult,
} from '../lib/types';

interface DiscordProfileViewProps {
  selectedAccount: ManagedAccountSummary | null;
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
    category?: 'all' | 'anime' | 'video'
  ) => Promise<ProfileIdeaResult[]>;
  onApplyPresetPresence: (payload: {
    onlineStatus: DiscordOnlineStatus;
    applyToAllAccounts: boolean;
    activities: ActivityItem[];
  }) => Promise<{ assetWarnings?: string[] } | void>;
  onGoConnect: () => void;
}

type SearchCategoryTab = 'all' | 'video' | 'anime';
type AchievementFilterTab = 'all' | 'unlocked';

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
  onRefreshProfile,
  onUpdateProfile,
  onRestoreBackup,
  onSearchProfiles,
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
  const [accentInput, setAccentInput] = useState(profile?.accentColor || '#5865F2');

  const [previewAvatarOverride, setPreviewAvatarOverride] = useState<string | null>(null);
  const [previewBannerOverride, setPreviewBannerOverride] = useState<string | null>(null);
  const [previewAccentOverride, setPreviewAccentOverride] = useState<string | null>(null);

  const [achievementFilter, setAchievementFilter] = useState<AchievementFilterTab>('all');

  const [refreshing, setRefreshing] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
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
    const nextName =
      profile?.globalName || selectedAccount?.globalName || selectedAccount?.username || 'نُجُز';
    setBaseName(nextName);
    setDecoratedName(nextName);
    setBioInput(profile?.bio || '');
    setAccentInput(profile?.accentColor || '#5865F2');
    setPreviewAvatarOverride(null);
    setPreviewBannerOverride(null);
    setPreviewAccentOverride(null);
  }, [selectedAccount?.id, profile?.globalName, profile?.bio, profile?.accentColor]);

  const variants = useMemo(() => generateDecoratedNames(baseName), [baseName]);

  const badges = useMemo(() => profile?.badges ?? [], [profile?.badges]);
  const achievementsCatalog = useMemo(() => getDiscordAchievementCatalog(badges), [badges]);
  const extraAccountBadges = useMemo(() => {
    const knownPrefixes = [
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

  const runSearch = async (
    queryText = searchQuery,
    category: SearchCategoryTab = searchCategory
  ) => {
    setSearchingProfiles(true);
    try {
      const defaultQuery = category === 'video' ? 'Batman' : 'Gojo';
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
        accentColor: accentInput,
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
      let warningText = '';
      try {
        const res = await onUpdateProfile(selectedAccount.id, {
          globalName: styledName,
          bio: preset.bio,
          avatarUrl: preset.avatarUrl,
          bannerUrl: preset.bannerUrl,
          accentColor: preset.accentHex,
        });
        if (res.warning) warningText = res.warning;
      } catch (profileErr) {
        warningText =
          profileErr instanceof Error ? profileErr.message : 'تعذر تطبيق بعض عناصر البروفايل.';
      }

      await onApplyPresetPresence({
        onlineStatus: preset.onlineStatus,
        applyToAllAccounts: false,
        activities: preset.activities,
      });

      setPreviewAvatarOverride(null);
      setPreviewBannerOverride(null);
      setPreviewAccentOverride(null);
      setProfileMsg(
        `تم تفعيل بروفايل «${preset.titleAr}» (صورة + بنر + أنشطة) وحفظ نسخة سابقة لبروفايلك.`
      );
      if (warningText) setProfileWarning(warningText);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'تعذر تفعيل البروفايل بالكامل على ديسكورد.'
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
    '/src/assets/images/bot_watcher_avatar_1796928688833.jpg';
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
      <section className="rounded-xl bg-[#121722] border border-white/8 overflow-hidden">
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
              className="h-24 w-24 rounded-full object-cover border-4 border-[#121722] bg-[#0B0E14] shrink-0 shadow-lg"
            />

            <div className="flex flex-wrap items-center gap-2 pt-14 sm:pt-0">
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
                  className="rounded-lg bg-[#5865F2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4752C4] whitespace-nowrap shrink-0"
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
            <p className="text-xs text-slate-400 truncate mt-0.5" dir="ltr">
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
            <p className="mb-4 text-xs text-emerald-400 font-medium">{profileMsg}</p>
          )}
          {profileWarning && (
            <p className="mb-4 text-xs text-amber-300 font-medium">{profileWarning}</p>
          )}

          {/* Bio + Previous Profile Backups */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-white/8">
            <div className="lg:col-span-5 space-y-2">
              <h3 className="text-xs font-semibold text-slate-300">النبذة التعريفية (Bio)</h3>
              <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line bg-[#0B0E14] border border-white/8 rounded-lg p-3.5 min-h-[82px]">
                {bioInput.trim() || 'لا توجد نبذة مكتوبة في الحساب حالياً.'}
              </p>
            </div>

            <div className="lg:col-span-7 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <History className="h-4 w-4 text-[#818CF8]" aria-hidden="true" />
                النسخ السابقة المحفوظة (استعادة البروفايل السابق) ({backups.length})
              </h3>

              {backups.length === 0 ? (
                <div className="rounded-lg bg-[#0B0E14] border border-white/8 p-4 text-xs text-slate-400 leading-relaxed">
                  عند تفعيل أي بروفايل جاهز أو تغيير صورتك وبنرك، يتم حفظ نسخة احتياطية كاملة من بروفايلك السابق هنا تلقائياً لتتمكن من استعادته بضغطة زر.
                </div>
              ) : (
                <div className="space-y-2 max-h-52 overflow-y-auto pl-1">
                  {backups.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-lg bg-[#0B0E14] border border-white/8 p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {b.avatarUrl ? (
                          <img
                            src={b.avatarUrl}
                            alt={b.globalName}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 rounded-full object-cover border border-white/10 shrink-0 bg-[#1A202E]"
                          />
                        ) : (
                          <div className="h-10 w-10 rounded-full bg-[#1A202E] border border-white/10 flex items-center justify-center shrink-0">
                            <ImageIcon className="h-4 w-4 text-slate-500" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-white truncate">
                            {b.globalName || 'البروفايل السابق'} · {b.label}
                          </p>
                          <p className="text-xs text-slate-400 truncate">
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
                        <RotateCcw className="h-3.5 w-3.5 text-[#818CF8]" aria-hidden="true" />
                        {restoringId === b.id ? 'جاري الاستعادة...' : 'استعادة البروفايل السابق'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Complete Discord Achievements & Account Badges Section */}
          <div className="mt-6 pt-5 border-t border-white/8 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Award className="h-4 w-4 text-[#818CF8]" aria-hidden="true" />
                  كل إنجازات وشارات ديسكورد ({unlockedCount} مفتوحة في حسابك)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  عرض شامل لجميع الشارات الرسمية والإنجازات (Nitro، Booster، Quests، Active Developer، HypeSquad، وشارات السيرفرات).
                </p>
              </div>

              <div
                role="tablist"
                aria-label="تصفية الإنجازات"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/8 self-start"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={achievementFilter === 'all'}
                  onClick={() => setAchievementFilter('all')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                    achievementFilter === 'all'
                      ? 'bg-[#5865F2] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  كل الإنجازات ({achievementsCatalog.length + extraAccountBadges.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={achievementFilter === 'unlocked'}
                  onClick={() => setAchievementFilter('unlocked')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                    achievementFilter === 'unlocked'
                      ? 'bg-[#5865F2] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  المفتوحة بحسابي ({unlockedCount})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Extra unlocked badges from account (e.g., guild badges, tenure tiers) */}
              {extraAccountBadges.map((badge) => (
                <div
                  key={badge.id}
                  className="flex items-start gap-3 rounded-lg bg-[#0B0E14] border border-emerald-500/35 p-3"
                >
                  {badge.iconUrl ? (
                    <img
                      src={badge.iconUrl}
                      alt={badge.description}
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 object-contain shrink-0"
                    />
                  ) : (
                    <Award className="h-7 w-7 text-emerald-400 shrink-0" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-white truncate">
                        {badge.description}
                      </p>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                    </div>
                    <p className="text-xs text-emerald-400 mt-0.5">مفتوحة في حسابك</p>
                  </div>
                </div>
              ))}

              {/* Full official Discord Achievements catalog */}
              {achievementsCatalog
                .filter((item) => (achievementFilter === 'unlocked' ? item.unlocked : true))
                .map((item) => (
                  <div
                    key={item.id}
                    className={`flex items-start gap-3 rounded-lg bg-[#0B0E14] border p-3 transition-colors ${
                      item.unlocked
                        ? 'border-emerald-500/35'
                        : 'border-white/8 opacity-75'
                    }`}
                  >
                    <img
                      src={item.iconUrl}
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
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                        {item.descriptionAr}
                      </p>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Name Decorator, Custom Avatar/Banner & Direct Discord Account Update */}
      <section className="rounded-xl bg-[#121722] border border-white/8 p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
            <Wand2 className="h-4 w-4 text-[#818CF8]" aria-hidden="true" />
            تخصيص الصورة والبنر والاسم والبايو مباشرة على ديسكورد
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            ارفع صورة وبنر مخصصين أو ضع روابطهما واختر زخرفة اسمك — يتم حفظ نسخة احتياطية لبروفايلك تلقائياً قبل كل تعديل.
          </p>
        </div>

        <form onSubmit={handleSaveCustomToDiscord} className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-4">
              <label htmlFor="base-name-input" className="block text-xs font-medium text-slate-300 mb-1.5">
                الاسم الأساسي لتوليد الزخارف
              </label>
              <input
                id="base-name-input"
                type="text"
                value={baseName}
                onChange={(e) => setBaseName(e.target.value)}
                placeholder="اكتب اسمك هنا..."
                className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3.5 py-2.5 text-xs text-white focus:border-[#5865F2] focus:outline-none"
              />
            </div>

            <div className="lg:col-span-4">
              <label htmlFor="decorated-name-input" className="block text-xs font-medium text-slate-300 mb-1.5">
                الاسم النهائي الذي سيظهر في ديسكورد
              </label>
              <input
                id="decorated-name-input"
                type="text"
                maxLength={32}
                value={decoratedName}
                onChange={(e) => setDecoratedName(e.target.value)}
                placeholder="اختر زخرفة أو عدّل يدوياً..."
                className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3.5 py-2.5 text-xs text-white focus:border-[#5865F2] focus:outline-none"
              />
            </div>

            <div className="lg:col-span-4">
              <label htmlFor="profile-bio-input" className="block text-xs font-medium text-slate-300 mb-1.5">
                النبذة التعريفية (Bio)
              </label>
              <input
                id="profile-bio-input"
                type="text"
                maxLength={190}
                value={bioInput}
                onChange={(e) => setBioInput(e.target.value)}
                placeholder="اكتب بايو الحساب..."
                className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3.5 py-2.5 text-xs text-white focus:border-[#5865F2] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-5">
              <label htmlFor="custom-avatar-url" className="block text-xs font-medium text-slate-300 mb-1.5">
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
                  className="flex-1 rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2 text-xs text-white text-left focus:border-[#5865F2] focus:outline-none"
                />
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs text-white cursor-pointer whitespace-nowrap shrink-0">
                  <Upload className="h-3.5 w-3.5 text-[#818CF8]" aria-hidden="true" />
                  <span>{avatarDataUri ? 'تم اختيار ملف' : 'رفع صورة'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const data = await readFileAsDataUri(f);
                      setAvatarDataUri(data);
                      setPreviewAvatarOverride(data);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="lg:col-span-5">
              <label htmlFor="custom-banner-url" className="block text-xs font-medium text-slate-300 mb-1.5">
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
                  className="flex-1 rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2 text-xs text-white text-left focus:border-[#5865F2] focus:outline-none"
                />
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs text-white cursor-pointer whitespace-nowrap shrink-0">
                  <Upload className="h-3.5 w-3.5 text-[#818CF8]" aria-hidden="true" />
                  <span>{bannerDataUri ? 'تم اختيار بنر' : 'رفع بنر'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const data = await readFileAsDataUri(f);
                      setBannerDataUri(data);
                      setPreviewBannerOverride(data);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="custom-accent-color" className="block text-xs font-medium text-slate-300 mb-1.5">
                لون الغلاف
              </label>
              <input
                id="custom-accent-color"
                type="color"
                value={accentInput}
                onChange={(e) => {
                  setAccentInput(e.target.value);
                  setPreviewAccentOverride(e.target.value);
                }}
                className="h-9 w-full rounded-lg bg-[#0B0E14] border border-white/10 p-1 cursor-pointer"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-400">
              يتم التعديل بأمان وحفظ نسخة احتياطية كاملة لبروفايلك السابق تلقائياً.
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
                className="inline-flex items-center gap-2 rounded-lg bg-[#5865F2] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#4752C4] disabled:opacity-45 whitespace-nowrap"
              >
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {savingProfile
                  ? 'جاري الحفظ والتفعيل...'
                  : 'تفعيل وحفظ التغييرات على ديسكورد'}
              </button>
            </div>
          </div>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-white/8">
          {variants.map((v) => (
            <div
              key={v.id}
              className="rounded-lg bg-[#0B0E14] border border-white/8 p-3 flex flex-col justify-between gap-2.5"
            >
              <div>
                <p className="text-xs text-slate-400">{v.labelAr}</p>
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
                  className="rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                >
                  {copiedId === v.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Curated Ready-Made Profiles (Avatar + Banner + Name + Bio + Activities) */}
      <section className="rounded-xl bg-[#121722] border border-white/8 p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#818CF8]" aria-hidden="true" />
            بروفايلات جاهزة متكاملة (صورة + بنر + اسم + أنشطة)
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            فعّل أي بروفايل جاهز ليتم وضع صورته وبنره وأنشطته على حسابك في ديسكورد مع حفظ نسخة احتياطية لبروفايلك السابق.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {PROFILE_PRESET_IDEAS.map((preset) => (
            <article
              key={preset.id}
              data-testid={`preset-profile-${preset.id}`}
              className="rounded-xl bg-[#0B0E14] border border-white/8 overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div
                  className="h-24 w-full relative overflow-hidden"
                  style={{ backgroundColor: preset.accentHex }}
                >
                  <img
                    src={preset.bannerUrl}
                    alt={`بنر ${preset.titleAr}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>

                <div className="px-4 pb-4">
                  <div className="flex items-end justify-between -mt-8 mb-3 relative z-10">
                    <img
                      src={preset.avatarUrl}
                      alt={preset.titleAr}
                      referrerPolicy="no-referrer"
                      className="h-16 w-16 rounded-full object-cover border-4 border-[#0B0E14] bg-[#121722] shrink-0"
                    />
                    <span className="text-xs text-slate-300 bg-[#121722]/90 border border-white/10 px-2.5 py-1 rounded-md">
                      {preset.categoryAr}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="font-display text-sm font-bold text-white">
                      {preset.titleAr}
                    </h3>
                    <p className="text-xs text-[#818CF8] font-medium">
                      الاسم: {preset.nameTemplate(baseName)}
                    </p>
                    <p className="text-xs text-slate-300 whitespace-pre-line">{preset.bio}</p>
                    <p className="text-xs text-slate-400">
                      الأنشطة: {preset.activities.map((a) => a.name).join(' + ')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="px-4 pb-4 flex items-center gap-2">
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
                  className="flex-1 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap"
                >
                  {savingProfile ? 'جاري التفعيل...' : 'تفعيل على ديسكورد (صورة + بنر)'}
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Section 4: Internet Search for Video/Movie & Anime Profiles (Avatars + Banners) */}
      <section className="rounded-xl bg-[#121722] border border-white/8 p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Film className="h-4 w-4 text-[#818CF8]" aria-hidden="true" />
              البحث من الإنترنت: بروفايلات صور فيديوهات وأفلام وشخصيات مع بنرات
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              اختر فئة البحث (بما فيها بروفايلات صور فيديوهات وأفلام) لمعاينة الصورة والبنر أو تفعيلها مباشرة على حسابك.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="تصنيف بروفايلات الإنترنت"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/8 self-start"
          >
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'video', label: 'بروفايلات صور فيديوهات وأفلام' },
                { id: 'anime', label: 'أنمي وشخصيات' },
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
                    ? 'bg-[#5865F2] text-white'
                    : 'text-slate-300 hover:text-white'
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
            <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <label htmlFor="internet-profile-search" className="sr-only">
              ابحث عن شخصية أو فيلم أو فيديو
            </label>
            <input
              id="internet-profile-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالإنترنت (مثال: Batman، Arcane، Gojo، Breaking Bad، Cyberpunk)..."
              className="w-full rounded-lg bg-[#0B0E14] border border-white/10 py-2.5 pr-10 pl-4 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searchingProfiles}
            className="rounded-lg bg-[#5865F2] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#4752C4] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {searchingProfiles ? 'جاري البحث...' : 'بحث في الإنترنت'}
          </button>
        </form>

        {internetProfiles.length === 0 && !searchingProfiles ? (
          <div className="rounded-lg bg-[#0B0E14] border border-white/8 p-6 text-center text-xs text-slate-400">
            لا توجد نتائج مطابقة حالياً — جرّب كلمة بحث أخرى بالإنجليزية أو بدّل الفئة.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {internetProfiles.map((item) => {
              const safeSource = sanitizeHttpUrl(item.sourceUrl || '');
              return (
                <article
                  key={item.id}
                  data-testid={`internet-profile-${item.id}`}
                  className="rounded-xl bg-[#0B0E14] border border-white/8 overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="h-20 w-full bg-[#1A202E] relative overflow-hidden">
                      {item.bannerUrl ? (
                        <img
                          src={item.bannerUrl}
                          alt={`بنر ${item.title}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="h-full w-full bg-gradient-to-r from-[#1A202E] to-[#262E42]" />
                      )}
                    </div>

                    <div className="px-4 pb-3">
                      <div className="flex items-end justify-between -mt-7 mb-2 relative z-10">
                        <img
                          src={item.avatarUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="h-14 w-14 rounded-full object-cover border-4 border-[#0B0E14] bg-[#1A202E] shrink-0"
                        />
                        {safeSource && (
                          <a
                            href={safeSource}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`فتح مصدر ${item.title}`}
                            className="text-slate-400 hover:text-white p-1"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                      <h3 className="text-xs font-bold text-white truncate">{item.title}</h3>
                      <p className="text-xs text-slate-400 truncate mt-0.5">{item.subtitle}</p>
                    </div>
                  </div>

                  <div className="px-4 pb-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={() => void handleApplyInternetProfile(item)}
                      className="flex-1 rounded-md bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 px-2.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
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
                      className="rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white whitespace-nowrap"
                    >
                      {copiedId === `img-${item.id}` ? 'تم النسخ' : 'نسخ'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
