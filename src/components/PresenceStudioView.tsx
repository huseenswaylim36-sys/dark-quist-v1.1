import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  Gamepad2,
  Headphones,
  Image as ImageIcon,
  MonitorPlay,
  Music,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trophy,
  Tv,
  Upload,
} from 'lucide-react';
import { createDefaultActivityItem, sanitizeHttpUrl } from '../lib/questEngine';
import type {
  ActivityImageCheckResult,
  ActivityItem,
  ActivityType,
  DetectableGame,
  DiscordOnlineStatus,
  ManagedAccountSummary,
  MediaShowResult,
  MusicTrackResult,
  PresenceConfig,
} from '../lib/types';

interface PresenceStudioViewProps {
  accounts: ManagedAccountSummary[];
  selectedAccount: ManagedAccountSummary | null;
  presence: PresenceConfig;
  onSearchGames: (query: string) => Promise<DetectableGame[]>;
  onSearchMusic: (query: string) => Promise<MusicTrackResult[]>;
  onSearchShows: (query: string) => Promise<MediaShowResult[]>;
  onUploadMedia: (dataUri: string) => Promise<string>;
  onCheckImages: (activities: ActivityItem[]) => Promise<ActivityImageCheckResult[]>;
  onSetPresence: (payload: {
    onlineStatus: DiscordOnlineStatus;
    applyToAllAccounts: boolean;
    activities: ActivityItem[];
  }) => Promise<{ assetWarnings?: string[] } | void>;
  onClearPresence: () => Promise<void>;
  onGoConnect: () => void;
}

const SECTION_META: Array<{
  type: ActivityType;
  titleAr: string;
  actionWordAr: string;
  descAr: string;
  nameLabelAr: string;
  namePlaceholder: string;
  detailsLabelAr: string;
  detailsPlaceholder: string;
  stateLabelAr: string;
  statePlaceholder: string;
}> = [
  {
    type: 0,
    titleAr: 'وضعية اللعب (Playing)',
    actionWordAr: 'يلعب',
    descAr: 'إظهار لعبة من قائمة ديسكورد أو أي اسم مخصص مع صورة وأزرار.',
    nameLabelAr: 'اسم اللعبة',
    namePlaceholder: 'مثال: VALORANT أو GTA V',
    detailsLabelAr: 'الطور / التفاصيل',
    detailsPlaceholder: 'مثال: Ranked Match',
    stateLabelAr: 'الحالة الفرعية',
    statePlaceholder: 'مثال: In Party (2 of 5)',
  },
  {
    type: 2,
    titleAr: 'الاستماع للأغاني (Listening)',
    actionWordAr: 'يستمع إلى',
    descAr: 'ابحث عن أي أغنية من الإنترنت أو ارفع صورة مخصصة لتظهر على بطاقة ديسكورد.',
    nameLabelAr: 'اسم الأغنية',
    namePlaceholder: 'مثال: كيفك أنت',
    detailsLabelAr: 'اسم الفنان',
    detailsPlaceholder: 'مثال: فيروز',
    stateLabelAr: 'الألبوم',
    statePlaceholder: 'مثال: ألبوم مختارات',
  },
  {
    type: 3,
    titleAr: 'المشاهدة (Watching)',
    actionWordAr: 'يشاهد',
    descAr: 'ابحث عن فيلم أو مسلسل أو فيديو، أو ارفع صورة مخصصة مع زر تفاعلي يظهر بديسكورد.',
    nameLabelAr: 'اسم الفيلم / المسلسل / الفيديو',
    namePlaceholder: 'مثال: Attack on Titan أو Batman',
    detailsLabelAr: 'الموسم أو الحلقة',
    detailsPlaceholder: 'مثال: الحلقة 12 - الموسم الأخير',
    stateLabelAr: 'وصف إضافي',
    statePlaceholder: 'مثال: جودة 4K',
  },
  {
    type: 1,
    titleAr: 'البث المباشر (Streaming)',
    actionWordAr: 'يبث',
    descAr: 'تظهر مع الشارة البنفسجية ورابط البث وصورة الغلاف وأزرار المشاهدة.',
    nameLabelAr: 'عنوان البث المباشر',
    namePlaceholder: 'مثال: بث مباشر مع المتابعين',
    detailsLabelAr: 'اسم اللعبة أو الفئة',
    detailsPlaceholder: 'مثال: Just Chatting',
    stateLabelAr: 'ملاحظة البث',
    statePlaceholder: 'مثال: تعالوا الدردشة',
  },
  {
    type: 5,
    titleAr: 'المنافسة (Competing)',
    actionWordAr: 'ينافس في',
    descAr: 'مناسبة للبطولات والتحديات مع صورة البطولة وزر رابط التسجيل أو البث.',
    nameLabelAr: 'اسم البطولة أو التحدي',
    namePlaceholder: 'مثال: بطولة الأبطال 2026',
    detailsLabelAr: 'المرحلة',
    detailsPlaceholder: 'مثال: النهائيات الكبرى',
    stateLabelAr: 'الترتيب / النتيجة',
    statePlaceholder: 'مثال: المركز الأول',
  },
];

function getTypeIcon(type: ActivityType) {
  switch (type) {
    case 0:
      return <Gamepad2 className="h-4 w-4" aria-hidden="true" />;
    case 2:
      return <Headphones className="h-4 w-4" aria-hidden="true" />;
    case 3:
      return <Tv className="h-4 w-4" aria-hidden="true" />;
    case 1:
      return <MonitorPlay className="h-4 w-4" aria-hidden="true" />;
    case 5:
      return <Trophy className="h-4 w-4" aria-hidden="true" />;
  }
}

function getStatusColorClass(status: DiscordOnlineStatus): string {
  switch (status) {
    case 'online':
      return 'bg-emerald-500';
    case 'idle':
      return 'bg-amber-400';
    case 'dnd':
      return 'bg-red-500';
    case 'invisible':
      return 'bg-slate-500';
  }
}

function getStatusLabelAr(status: DiscordOnlineStatus): string {
  switch (status) {
    case 'online':
      return 'متصل (Online)';
    case 'idle':
      return 'بالخارج (Idle)';
    case 'dnd':
      return 'مشغول (Do Not Disturb)';
    case 'invisible':
      return 'مخفي (Invisible)';
  }
}

function mergePresenceActivities(source: ActivityItem[]): ActivityItem[] {
  const order: ActivityType[] = [0, 2, 3, 1, 5];
  return order.map((t) => {
    const found = source.find((a) => a.activityType === t);
    return found ? createDefaultActivityItem(t, found) : createDefaultActivityItem(t);
  });
}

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

export const PresenceStudioView: React.FC<PresenceStudioViewProps> = ({
  accounts,
  selectedAccount,
  presence,
  onSearchGames,
  onSearchMusic,
  onSearchShows,
  onUploadMedia,
  onCheckImages,
  onSetPresence,
  onClearPresence,
  onGoConnect,
}) => {
  const [onlineStatus, setOnlineStatus] = useState<DiscordOnlineStatus>(
    presence.onlineStatus || 'online'
  );
  const [applyToAllAccounts, setApplyToAllAccounts] = useState(
    presence.applyToAllAccounts
  );
  const [activities, setActivities] = useState<ActivityItem[]>(() =>
    mergePresenceActivities(presence.activities)
  );

  const [gameQuery, setGameQuery] = useState('');
  const [gameResults, setGameResults] = useState<DetectableGame[]>([]);

  const [musicQuery, setMusicQuery] = useState('');
  const [musicResults, setMusicResults] = useState<MusicTrackResult[]>([]);
  const [musicSearching, setMusicSearching] = useState(false);

  const [showQuery, setShowQuery] = useState('');
  const [showResults, setShowResults] = useState<MediaShowResult[]>([]);
  const [showSearching, setShowSearching] = useState(false);

  const [uploadingType, setUploadingType] = useState<ActivityType | null>(null);
  const [checkingImages, setCheckingImages] = useState(false);
  const [imageChecks, setImageChecks] = useState<
    Partial<Record<ActivityType, ActivityImageCheckResult>>
  >({});
  const [brokenPreviewUrls, setBrokenPreviewUrls] = useState<Record<string, boolean>>({});

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [assetWarningMsg, setAssetWarningMsg] = useState<string | null>(null);
  const lastSyncedJsonRef = useRef<string>(JSON.stringify(presence));

  useEffect(() => {
    const serialized = JSON.stringify(presence);
    if (serialized === lastSyncedJsonRef.current) return;
    lastSyncedJsonRef.current = serialized;
    setOnlineStatus(presence.onlineStatus || 'online');
    setApplyToAllAccounts(presence.applyToAllAccounts);
    setActivities(mergePresenceActivities(presence.activities));
  }, [presence]);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const list = await onSearchGames(gameQuery);
        if (!cancelled) setGameResults(list);
      } catch {
        // Ignore transient search failures
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [gameQuery, onSearchGames]);

  const updateSlot = (type: ActivityType, patch: Partial<ActivityItem>) => {
    setActivities((prev) =>
      prev.map((item) => (item.activityType === type ? { ...item, ...patch } : item))
    );
    if (patch.imageUrl !== undefined) {
      setImageChecks((prev) => {
        const next = { ...prev };
        delete next[type];
        return next;
      });
    }
  };

  const handleMusicSearch = async () => {
    setMusicSearching(true);
    try {
      const tracks = await onSearchMusic(musicQuery.trim() || 'Fairuz');
      setMusicResults(tracks);
    } finally {
      setMusicSearching(false);
    }
  };

  const handleShowSearch = async () => {
    setShowSearching(true);
    try {
      const shows = await onSearchShows(showQuery.trim() || 'Attack on Titan');
      setShowResults(shows);
    } finally {
      setShowSearching(false);
    }
  };

  const handleUploadSlotImage = async (type: ActivityType, file: File) => {
    setErrorMsg(null);
    setUploadingType(type);
    try {
      const dataUri = await readFileAsDataUri(file);
      const uploadedUrl = await onUploadMedia(dataUri);
      updateSlot(type, { imageUrl: uploadedUrl, enabled: true });
      const results = await onCheckImages([
        {
          ...(activities.find((a) => a.activityType === type) ??
            createDefaultActivityItem(type)),
          imageUrl: uploadedUrl,
        },
      ]);
      if (results[0]) {
        setImageChecks((prev) => ({ ...prev, [type]: results[0] }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر رفع الصورة المخصصة.');
    } finally {
      setUploadingType(null);
    }
  };

  const handleCheckSlotOrAllImages = async (targetType?: ActivityType) => {
    setErrorMsg(null);
    const listToCheck =
      targetType !== undefined
        ? activities.filter((a) => a.activityType === targetType && a.imageUrl.trim())
        : activities.filter((a) => a.imageUrl.trim());

    if (listToCheck.length === 0) {
      setErrorMsg('أضف رابط صورة أو ارفع صورة مخصصة أولاً لإجراء الفحص.');
      return;
    }

    setCheckingImages(true);
    try {
      const results = await onCheckImages(listToCheck);
      setImageChecks((prev) => {
        const next = { ...prev };
        for (const r of results) {
          next[r.activityType] = r;
        }
        return next;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر فحص الصور.');
    } finally {
      setCheckingImages(false);
    }
  };

  const handleSubmitAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedMsg(null);
    setAssetWarningMsg(null);
    const activeCount = activities.filter((a) => a.enabled && a.name.trim()).length;
    if (activeCount === 0) {
      setErrorMsg('فعّل حالة واحدة على الأقل واكتب اسمها قبل الحفظ.');
      return;
    }
    setSaving(true);
    try {
      const res = await onSetPresence({
        onlineStatus,
        applyToAllAccounts,
        activities,
      });
      setSavedMsg(`تم تفعيل وحفظ (${activeCount}) حالات في نفس الوقت بنجاح.`);
      if (res && res.assetWarnings && res.assetWarnings.length > 0) {
        setAssetWarningMsg(
          `تنبيه من ديسكورد: تعذر تحويل صورة (${res.assetWarnings.join('، ')}) عبر وكيل الوسائط — جرّب رابط صورة مباشر أو استخدم زر فحص الصور.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ وتفعيل الحالات.');
    } finally {
      setSaving(false);
    }
  };

  const enabledForPreview = activities.filter((a) => a.enabled && a.name.trim());
  const previewName =
    selectedAccount?.profile?.globalName ||
    selectedAccount?.globalName ||
    selectedAccount?.username ||
    'حسابك في ديسكورد';
  const previewUsername = selectedAccount?.username || 'discord_user';
  const previewAvatar =
    selectedAccount?.profile?.avatarUrl ||
    selectedAccount?.avatarUrl ||
    '/src/assets/images/bot_watcher_avatar_1796928688833.jpg';
  const previewAccent = selectedAccount?.profile?.accentColor || '#5865F2';

  return (
    <div className="space-y-6">
      {/* Global Control Bar */}
      <section className="rounded-xl bg-[#121722] border border-white/8 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#818CF8]" aria-hidden="true" />
              الاستوديو المتكامل للحالات المتعددة (تظهر معاً في نفس الوقت)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              فعّل أكثر من وضعية في آنٍ واحد (لعب + أغنية + مشاهدة + بث + منافسة) مع فحص فوري للصور ورفع صور مخصصة لتظهر في ديسكورد.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={checkingImages}
              onClick={() => void handleCheckSlotOrAllImages()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-50 whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              {checkingImages ? 'جاري فحص الصور...' : 'فحص صور جميع الحالات'}
            </button>
            {accounts.length === 0 && (
              <button
                type="button"
                onClick={onGoConnect}
                className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20 whitespace-nowrap"
              >
                اربط حسابك أولاً لتطبيقها على ديسكورد
              </button>
            )}
            {presence.active &&
              presence.activities.some((a) => a.enabled && a.name.trim()) && (
                <button
                  type="button"
                  onClick={() => void onClearPresence()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 whitespace-nowrap"
                >
                  <Square className="h-3 w-3" aria-hidden="true" />
                  إيقاف جميع الحالات
                </button>
              )}
          </div>
        </div>

        <form
          onSubmit={handleSubmitAll}
          className="pt-3 border-t border-white/8 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <label
                htmlFor="presence-online-status"
                className="text-xs font-medium text-slate-300 whitespace-nowrap"
              >
                حالة التواجد:
              </label>
              <select
                id="presence-online-status"
                value={onlineStatus}
                onChange={(e) => setOnlineStatus(e.target.value as DiscordOnlineStatus)}
                className="rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2 text-xs text-white focus:border-[#5865F2] focus:outline-none"
              >
                <option value="online">متصل (Online)</option>
                <option value="idle">بالخارج (Idle)</option>
                <option value="dnd">مشغول (Do Not Disturb)</option>
                <option value="invisible">مخفي (Invisible)</option>
              </select>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={applyToAllAccounts}
                onChange={(e) => setApplyToAllAccounts(e.target.checked)}
                className="h-4 w-4 accent-[#5865F2] rounded"
              />
              <span>تطبيق على جميع الحسابات ({accounts.length})</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={saving || accounts.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#5865F2] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#4752C4] disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {saving
              ? 'جاري الحفظ والتفعيل...'
              : `حفظ وتفعيل (${enabledForPreview.length}) حالات معاً`}
          </button>
        </form>

        {errorMsg && (
          <p role="alert" className="text-xs text-red-400">
            {errorMsg}
          </p>
        )}
        {savedMsg && <p className="text-xs text-emerald-400 font-medium">{savedMsg}</p>}
        {assetWarningMsg && (
          <p role="status" className="text-xs text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{assetWarningMsg}</span>
          </p>
        )}
      </section>

      {/* Main Workspace Grid: Left/Right Split (Editors + Sticky Live Discord Card Preview) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Editors Column */}
        <div className="xl:col-span-8 space-y-5">
          {SECTION_META.map((meta) => {
            const slot =
              activities.find((a) => a.activityType === meta.type) ??
              createDefaultActivityItem(meta.type);
            const checkResult = imageChecks[meta.type];
            const safeSlotImg = sanitizeHttpUrl(slot.imageUrl || '');
            const slotImgBroken = Boolean(safeSlotImg && brokenPreviewUrls[safeSlotImg]);

            return (
              <section
                key={meta.type}
                data-testid={`activity-section-${meta.type}`}
                className={`rounded-xl bg-[#121722] border transition-colors p-5 space-y-4 ${
                  slot.enabled ? 'border-[#5865F2]/50' : 'border-white/8'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/8">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border shrink-0 ${
                        slot.enabled
                          ? 'bg-[#5865F2]/20 border-[#5865F2]/40 text-[#818CF8]'
                          : 'bg-[#0B0E14] border-white/10 text-slate-400'
                      }`}
                    >
                      {getTypeIcon(meta.type)}
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold text-white truncate">
                        {meta.titleAr}
                      </h3>
                      <p className="text-xs text-slate-400 truncate">{meta.descAr}</p>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      checked={slot.enabled}
                      onChange={(e) =>
                        updateSlot(meta.type, { enabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-[#5865F2] rounded"
                    />
                    <span>{slot.enabled ? 'مفعّلة ضمن الباقة' : 'تفعيل هذه الحالة'}</span>
                  </label>
                </div>

                {/* Specialized Search Bar for Playing (Games), Listening (Music), Watching (Shows & Videos) */}
                {meta.type === 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="play-game-search"
                        className="block text-xs text-slate-300 mb-1.5"
                      >
                        بحث في ألعاب ديسكورد الرسمية
                      </label>
                      <div className="relative">
                        <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                        <input
                          id="play-game-search"
                          type="search"
                          value={gameQuery}
                          onChange={(e) => setGameQuery(e.target.value)}
                          placeholder="اكتب اسم لعبة..."
                          className="w-full rounded-lg bg-[#0B0E14] border border-white/10 py-2 pr-9 pl-3 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="play-game-select"
                        className="block text-xs text-slate-300 mb-1.5"
                      >
                        اختيار سريع ({gameResults.length})
                      </label>
                      <select
                        id="play-game-select"
                        value={slot.applicationId ?? ''}
                        onChange={(e) => {
                          const found = gameResults.find((g) => g.id === e.target.value);
                          if (found) {
                            updateSlot(0, {
                              enabled: true,
                              name: found.name,
                              applicationId: found.id,
                              imageUrl: found.iconUrl || slot.imageUrl,
                              imageText: found.name,
                            });
                          }
                        }}
                        className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2 text-xs text-white focus:border-[#5865F2] focus:outline-none"
                      >
                        <option value="">اختر لعبة...</option>
                        {gameResults.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {meta.type === 2 && (
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <Music className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                        <label htmlFor="music-search-input" className="sr-only">
                          بحث عن أغنية من الإنترنت
                        </label>
                        <input
                          id="music-search-input"
                          type="search"
                          value={musicQuery}
                          onChange={(e) => setMusicQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleMusicSearch();
                            }
                          }}
                          placeholder="ابحث عن أي أغنية أو فنان من الإنترنت (مثال: فيروز، Amr Diab، Weeknd)..."
                          className="w-full rounded-lg bg-[#0B0E14] border border-white/10 py-2 pr-9 pl-3 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={musicSearching}
                        onClick={() => void handleMusicSearch()}
                        className="rounded-lg bg-white/8 border border-white/12 px-4 py-2 text-xs font-medium text-white hover:bg-white/15 whitespace-nowrap shrink-0"
                      >
                        {musicSearching ? 'جاري البحث...' : 'بحث عن الأغنية'}
                      </button>
                    </div>

                    {musicResults.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto p-1">
                        {musicResults.map((track) => (
                          <button
                            key={track.id}
                            type="button"
                            onClick={() =>
                              updateSlot(2, {
                                enabled: true,
                                name: track.title,
                                details: track.artist,
                                stateText: track.album || track.artist,
                                imageUrl: track.coverUrl,
                                imageText: track.album || track.title,
                                button1Label: track.trackViewUrl ? 'استمع للأغنية' : '',
                                button1Url: track.trackViewUrl || '',
                              })
                            }
                            className="flex items-center gap-3 rounded-lg bg-[#0B0E14] border border-white/8 p-2 text-right hover:border-[#5865F2]/60 transition-colors"
                          >
                            <img
                              src={track.coverUrl}
                              alt={track.title}
                              referrerPolicy="no-referrer"
                              className="h-11 w-11 rounded object-cover shrink-0 bg-[#1A202E]"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-white truncate">
                                {track.title}
                              </p>
                              <p className="text-xs text-slate-400 truncate">
                                {track.artist}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {meta.type === 3 && (
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <Tv className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                        <label htmlFor="show-search-input" className="sr-only">
                          بحث عن فيلم أو مسلسل أو فيديو
                        </label>
                        <input
                          id="show-search-input"
                          type="search"
                          value={showQuery}
                          onChange={(e) => setShowQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleShowSearch();
                            }
                          }}
                          placeholder="ابحث عن مسلسل، فيلم، أنمي، أو فيديو لإضافة صورته تلقائياً..."
                          className="w-full rounded-lg bg-[#0B0E14] border border-white/10 py-2 pr-9 pl-3 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={showSearching}
                        onClick={() => void handleShowSearch()}
                        className="rounded-lg bg-white/8 border border-white/12 px-4 py-2 text-xs font-medium text-white hover:bg-white/15 whitespace-nowrap shrink-0"
                      >
                        {showSearching ? 'جاري البحث...' : 'بحث في العروض والفيديوهات'}
                      </button>
                    </div>

                    {showResults.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto p-1">
                        {showResults.map((show) => (
                          <button
                            key={show.id}
                            type="button"
                            onClick={() =>
                              updateSlot(3, {
                                enabled: true,
                                name: show.title,
                                details: show.subtitle,
                                imageUrl: show.imageUrl,
                                imageText: show.title,
                                button1Label: show.url ? 'شاهد الآن' : '',
                                button1Url: show.url || '',
                              })
                            }
                            className="flex items-center gap-3 rounded-lg bg-[#0B0E14] border border-white/8 p-2 text-right hover:border-[#5865F2]/60 transition-colors"
                          >
                            {show.imageUrl ? (
                              <img
                                src={show.imageUrl}
                                alt={show.title}
                                referrerPolicy="no-referrer"
                                className="h-11 w-9 rounded object-cover shrink-0 bg-[#1A202E]"
                              />
                            ) : (
                              <div className="h-11 w-9 rounded bg-[#1A202E] flex items-center justify-center shrink-0">
                                <Tv className="h-4 w-4 text-slate-400" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-white truncate">
                                {show.title}
                              </p>
                              <p className="text-xs text-slate-400 truncate">
                                {show.subtitle}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Core Fields: Name, Details, State */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor={`act-${meta.type}-name`}
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      {meta.nameLabelAr}
                    </label>
                    <input
                      id={`act-${meta.type}-name`}
                      type="text"
                      value={slot.name}
                      onChange={(e) =>
                        updateSlot(meta.type, {
                          name: e.target.value,
                          enabled: e.target.value.trim() ? true : slot.enabled,
                        })
                      }
                      placeholder={meta.namePlaceholder}
                      className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`act-${meta.type}-details`}
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      {meta.detailsLabelAr}
                    </label>
                    <input
                      id={`act-${meta.type}-details`}
                      type="text"
                      value={slot.details}
                      onChange={(e) => updateSlot(meta.type, { details: e.target.value })}
                      placeholder={meta.detailsPlaceholder}
                      className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`act-${meta.type}-state`}
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      {meta.stateLabelAr}
                    </label>
                    <input
                      id={`act-${meta.type}-state`}
                      type="text"
                      value={slot.stateText}
                      onChange={(e) => updateSlot(meta.type, { stateText: e.target.value })}
                      placeholder={meta.statePlaceholder}
                      className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Stream URL for Streaming */}
                {meta.type === 1 && (
                  <div>
                    <label
                      htmlFor="act-1-stream-url"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      رابط البث (Twitch أو YouTube لتظهر الدائرة البنفسجية)
                    </label>
                    <input
                      id="act-1-stream-url"
                      type="url"
                      dir="ltr"
                      value={slot.streamUrl}
                      onChange={(e) => updateSlot(1, { streamUrl: e.target.value })}
                      placeholder="https://twitch.tv/discord"
                      className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none text-left"
                    />
                  </div>
                )}

                {/* Image URL + Custom Upload + Image Check + Optional Application ID */}
                <div className="rounded-lg bg-[#0B0E14] border border-white/8 p-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="h-14 w-14 rounded-lg bg-[#1A202E] border border-white/10 flex items-center justify-center overflow-hidden shrink-0">
                      {safeSlotImg && !slotImgBroken ? (
                        <img
                          src={safeSlotImg}
                          alt={slot.name || meta.titleAr}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenPreviewUrls((prev) => ({
                              ...prev,
                              [safeSlotImg]: true,
                            }))
                          }
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="h-5 w-5 text-slate-500" aria-hidden="true" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <label
                        htmlFor={`act-${meta.type}-image`}
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        صورة النشاط (رابط مباشر https:// أو ارفع صورة مخصصة من جهازك)
                      </label>
                      <input
                        id={`act-${meta.type}-image`}
                        type="url"
                        dir="ltr"
                        value={slot.imageUrl}
                        onChange={(e) => updateSlot(meta.type, { imageUrl: e.target.value })}
                        placeholder="https://..."
                        className="w-full rounded-lg bg-[#121722] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none text-left"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 sm:pt-5">
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-medium text-white cursor-pointer whitespace-nowrap">
                        <Upload className="h-3.5 w-3.5 text-[#818CF8]" aria-hidden="true" />
                        <span>
                          {uploadingType === meta.type ? 'جاري الرفع...' : 'رفع صورة مخصصة'}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="sr-only"
                          disabled={uploadingType === meta.type}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadSlotImage(meta.type, f);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>

                      <button
                        type="button"
                        disabled={checkingImages || !slot.imageUrl.trim()}
                        onClick={() => void handleCheckSlotOrAllImages(meta.type)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#5865F2]/35 bg-[#5865F2]/15 hover:bg-[#5865F2]/25 px-3 py-2 text-xs font-medium text-white disabled:opacity-45 whitespace-nowrap"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                        فحص الصورة
                      </button>
                    </div>
                  </div>

                  {checkResult && (
                    <div
                      className={`rounded-md px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                        checkResult.discordAssetReady || (checkResult.reachable && !selectedAccount)
                          ? 'bg-emerald-500/10 border border-emerald-500/25 text-emerald-300'
                          : 'bg-amber-500/10 border border-amber-500/25 text-amber-200'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        {checkResult.discordAssetReady || (checkResult.reachable && !selectedAccount) ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        {checkResult.message}
                      </span>
                      {checkResult.contentType && (
                        <span className="font-mono-tabular text-[11px] opacity-80 shrink-0" dir="ltr">
                          {checkResult.contentType}
                        </span>
                      )}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor={`act-${meta.type}-appid`}
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      معرّف التطبيق (Application ID — يُملأ تلقائياً للصور والأزرار إذا تركته فارغاً)
                    </label>
                    <input
                      id={`act-${meta.type}-appid`}
                      type="text"
                      dir="ltr"
                      value={slot.applicationId ?? ''}
                      onChange={(e) =>
                        updateSlot(meta.type, { applicationId: e.target.value || null })
                      }
                      placeholder="اختياري — يتم تمرير الصور والأزرار عبر وكيل RPC تلقائياً"
                      className="w-full rounded-lg bg-[#121722] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none text-left font-mono-tabular"
                    />
                  </div>
                </div>

                {/* Clickable Button 1 & Button 2 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label
                      htmlFor={`act-${meta.type}-b1-label`}
                      className="block text-xs text-slate-400 mb-1"
                    >
                      نص الزر الأول
                    </label>
                    <input
                      id={`act-${meta.type}-b1-label`}
                      type="text"
                      value={slot.button1Label}
                      onChange={(e) => updateSlot(meta.type, { button1Label: e.target.value })}
                      placeholder="مثال: انضم الآن"
                      className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`act-${meta.type}-b1-url`}
                      className="block text-xs text-slate-400 mb-1"
                    >
                      رابط الزر الأول
                    </label>
                    <input
                      id={`act-${meta.type}-b1-url`}
                      type="url"
                      dir="ltr"
                      value={slot.button1Url}
                      onChange={(e) => updateSlot(meta.type, { button1Url: e.target.value })}
                      placeholder="https://..."
                      className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none text-left"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`act-${meta.type}-b2-label`}
                      className="block text-xs text-slate-400 mb-1"
                    >
                      نص الزر الثاني (اختياري)
                    </label>
                    <input
                      id={`act-${meta.type}-b2-label`}
                      type="text"
                      value={slot.button2Label}
                      onChange={(e) => updateSlot(meta.type, { button2Label: e.target.value })}
                      placeholder="مثال: القناة"
                      className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`act-${meta.type}-b2-url`}
                      className="block text-xs text-slate-400 mb-1"
                    >
                      رابط الزر الثاني
                    </label>
                    <input
                      id={`act-${meta.type}-b2-url`}
                      type="url"
                      dir="ltr"
                      value={slot.button2Url}
                      onChange={(e) => updateSlot(meta.type, { button2Url: e.target.value })}
                      placeholder="https://..."
                      className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none text-left"
                    />
                  </div>
                </div>
              </section>
            );
          })}
        </div>

        {/* Sticky Live Discord Profile Card Preview */}
        <aside className="xl:col-span-4 xl:sticky xl:top-6 rounded-xl bg-[#111214] border border-white/10 overflow-hidden">
          <div
            className="h-24 w-full relative overflow-hidden"
            style={{
              backgroundColor: previewAccent,
            }}
          >
            {selectedAccount?.profile?.bannerUrl && (
              <img
                src={selectedAccount.profile.bannerUrl}
                alt="غلاف الحساب"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            )}
          </div>

          <div className="px-5 pb-5">
            <div className="relative -mt-10 mb-3 flex items-end justify-between">
              <div className="relative inline-block">
                <img
                  src={previewAvatar}
                  alt={previewName}
                  referrerPolicy="no-referrer"
                  className="h-20 w-20 rounded-full object-cover border-4 border-[#111214] bg-[#1E1F22]"
                />
                <span
                  className={`absolute bottom-1 left-1 h-4 w-4 rounded-full border-2 border-[#111214] ${getStatusColorClass(
                    onlineStatus
                  )}`}
                  title={getStatusLabelAr(onlineStatus)}
                />
              </div>

              <span className="text-xs text-slate-400">
                معاينة بطاقة ديسكورد المباشرة
              </span>
            </div>

            <div className="space-y-1">
              <h3 className="font-display text-base font-bold text-white truncate">
                {previewName}
              </h3>
              <p className="text-xs text-slate-400 truncate" dir="ltr">
                @{previewUsername} · {getStatusLabelAr(onlineStatus)}
              </p>
            </div>

            {/* Stacked Activities List inside Discord Popout */}
            <div className="mt-5 space-y-3 border-t border-white/8 pt-4">
              {enabledForPreview.length === 0 ? (
                <div className="rounded-lg bg-[#1A1C21] border border-white/6 p-4 text-center text-xs text-slate-400">
                  فعّل أي نشاط من القائمة المجاورة لتشاهده هنا مكدّساً على بطاقتك.
                </div>
              ) : (
                enabledForPreview.map((act) => {
                  const meta =
                    SECTION_META.find((m) => m.type === act.activityType) ??
                    SECTION_META[0];
                  const safeImg = sanitizeHttpUrl(act.imageUrl || '');
                  const b1Url = sanitizeHttpUrl(act.button1Url || '');
                  const b2Url = sanitizeHttpUrl(act.button2Url || '');
                  const isBroken = Boolean(safeImg && brokenPreviewUrls[safeImg]);

                  return (
                    <div
                      key={act.activityType}
                      className="rounded-lg bg-[#1A1C21] border border-white/8 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
                        <span className="font-semibold flex items-center gap-1.5">
                          {getTypeIcon(act.activityType)}
                          {meta.actionWordAr}
                        </span>
                        {act.activityType === 1 && (
                          <span className="text-purple-400 font-medium">LIVE</span>
                        )}
                      </div>

                      <div className="flex items-start gap-3">
                        {safeImg && !isBroken ? (
                          <img
                            src={safeImg}
                            alt={act.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenPreviewUrls((prev) => ({
                                ...prev,
                                [safeImg]: true,
                              }))
                            }
                            className="h-14 w-14 rounded-lg object-cover border border-white/10 shrink-0 bg-[#0B0E14]"
                          />
                        ) : (
                          <div className="h-14 w-14 rounded-lg bg-[#0B0E14] border border-white/8 flex items-center justify-center text-slate-500 shrink-0">
                            <ImageIcon className="h-5 w-5" aria-hidden="true" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-xs font-bold text-white truncate">
                            {act.name}
                          </p>
                          {act.details && (
                            <p className="text-xs text-slate-300 truncate">{act.details}</p>
                          )}
                          {act.stateText && (
                            <p className="text-xs text-slate-400 truncate">{act.stateText}</p>
                          )}
                        </div>
                      </div>

                      {(act.button1Label || act.button2Label) && (
                        <div className="space-y-1.5 pt-1">
                          {act.button1Label && b1Url && (
                            <a
                              href={b1Url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition-colors"
                            >
                              <span className="truncate">{act.button1Label}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </a>
                          )}
                          {act.button2Label && b2Url && (
                            <a
                              href={b2Url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition-colors"
                            >
                              <span className="truncate">{act.button2Label}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
