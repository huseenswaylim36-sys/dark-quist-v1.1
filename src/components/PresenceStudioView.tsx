import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gamepad2,
  Headphones,
  Image as ImageIcon,
  Layers,
  Link2,
  MonitorPlay,
  Music,
  Play,
  PowerOff,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
  Tv,
  Upload,
} from 'lucide-react';
import {
  advanceActivityQueueIfNeeded,
  computeActivityTimestamps,
  createDefaultActivityItem,
  formatDuration,
  getDefaultActivityButtonLabel,
  getEffectiveDurationSeconds,
  getTimePartsInTimezone,
  isActivityTimerExpired,
  resolveAccountEffectivePresence,
  resolveActiveScheduledActivities,
  sanitizeHttpUrl,
} from '../lib/questEngine';
import type {
  ActivityImageCheckResult,
  ActivityItem,
  ActivityTimerMode,
  ActivityType,
  DetectableGame,
  DiscordOnlineStatus,
  ManagedAccountSummary,
  MediaShowResult,
  MusicTrackResult,
  PresenceConfig,
  PresenceScheduleMode,
  ProfileIdeaResult,
  ProfileSearchCategory,
  QueueEpisodeItem,
  QueueTrackItem,
} from '../lib/types';

interface PresenceStudioViewProps {
  accounts: ManagedAccountSummary[];
  selectedAccount: ManagedAccountSummary | null;
  presence: PresenceConfig;
  accountPresences?: Record<string, PresenceConfig>;
  onSearchGames: (query: string) => Promise<DetectableGame[]>;
  onSearchMusic: (query: string) => Promise<MusicTrackResult[]>;
  onFetchRelatedMusic: (
    artist: string,
    genre?: string,
    excludeId?: string
  ) => Promise<MusicTrackResult[]>;
  onSearchShows: (query: string) => Promise<MediaShowResult[]>;
  onFetchShowEpisodes: (
    showId: string,
    durationMinutes?: number | null,
    episodeCount?: number | null
  ) => Promise<QueueEpisodeItem[]>;
  onSearchProfiles: (query: string, category?: ProfileSearchCategory) => Promise<ProfileIdeaResult[]>;
  onUploadMedia: (dataUri: string) => Promise<string>;
  onCheckImages: (activities: ActivityItem[]) => Promise<ActivityImageCheckResult[]>;
  onSetPresence: (payload: {
    onlineStatus: DiscordOnlineStatus;
    applyToAllAccounts: boolean;
    scheduleMode: PresenceScheduleMode;
    timezone: string;
    keepAlive247?: boolean;
    customStatusText?: string;
    customStatusEmoji?: string;
    activities: ActivityItem[];
  }) => Promise<{ assetWarnings?: string[] } | void>;
  onClearPresence: () => Promise<void>;
  onBroadcastPresence?: () => Promise<void>;
  onGoConnect: () => void;
}

const SECTION_META: Array<{
  type: ActivityType;
  shortAr: string;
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
    shortAr: 'يلعب',
    titleAr: 'وضعية اللعب (Playing)',
    actionWordAr: 'يلعب',
    descAr: 'اختر لعبة من قائمة ديسكورد أو اكتب اسماً مخصصاً مع مؤقت تصاعدي وصورة وأزرار.',
    nameLabelAr: 'اسم اللعبة',
    namePlaceholder: 'مثال: VALORANT أو GTA V',
    detailsLabelAr: 'الطور / التفاصيل',
    detailsPlaceholder: 'مثال: Ranked Match',
    stateLabelAr: 'الحالة الفرعية',
    statePlaceholder: 'مثال: In Party (2 of 5)',
  },
  {
    type: 2,
    shortAr: 'يستمع',
    titleAr: 'الاستماع للأغاني (Listening)',
    actionWordAr: 'يستمع إلى',
    descAr: 'ابحث عن أي أغنية من الإنترنت أو ارفع صورة مخصصة مع عد تصاعدي أو مدة محددة.',
    nameLabelAr: 'اسم الأغنية',
    namePlaceholder: 'مثال: كيفك أنت',
    detailsLabelAr: 'اسم الفنان',
    detailsPlaceholder: 'مثال: فيروز',
    stateLabelAr: 'الألبوم',
    statePlaceholder: 'مثال: ألبوم مختارات',
  },
  {
    type: 3,
    shortAr: 'يشاهد',
    titleAr: 'المشاهدة (Watching)',
    actionWordAr: 'يشاهد',
    descAr: 'ابحث عن مسلسل أو فيلم أو أنمي واكتب رقم الحلقة ووقت البداية.',
    nameLabelAr: 'اسم الفيلم / المسلسل / الفيديو',
    namePlaceholder: 'مثال: Attack on Titan أو Batman',
    detailsLabelAr: 'الموسم أو التفاصيل',
    detailsPlaceholder: 'مثال: الموسم الأخير',
    stateLabelAr: 'وصف إضافي',
    statePlaceholder: 'مثال: جودة 4K',
  },
  {
    type: 1,
    shortAr: 'يبث مباشر',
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
    shortAr: 'ينافس',
    titleAr: 'المنافسة (Competing)',
    actionWordAr: 'ينافس في',
    descAr: 'مناسبة للبطولات والتحديات مع عد تصاعدي وصورة البطولة وأزرار تفاعلية.',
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
      return 'bg-white';
    case 'idle':
      return 'bg-amber-400';
    case 'dnd':
      return 'bg-red-500';
    case 'invisible':
      return 'bg-zinc-500';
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

const TIMEZONE_OPTIONS = [
  { value: 'Asia/Riyadh', label: 'الرياض / مكة (GMT+3)' },
  { value: 'Asia/Dubai', label: 'دبي / أبوظبي (GMT+4)' },
  { value: 'Asia/Kuwait', label: 'الكويت / الدوحة / البحرين (GMT+3)' },
  { value: 'Africa/Cairo', label: 'القاهرة (GMT+2)' },
  { value: 'Asia/Amman', label: 'عمّان / دمشق / بيروت (GMT+3)' },
  { value: 'Africa/Casablanca', label: 'الدار البيضاء / الجزائر / تونس (GMT+1)' },
  { value: 'Europe/London', label: 'لندن (GMT+0)' },
  { value: 'UTC', label: 'التوقيت العالمي (UTC)' },
];

function detectBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Riyadh';
  } catch {
    return 'Asia/Riyadh';
  }
}

const QUICK_MINUTE_CHIPS = [5, 10, 15, 30, 45, 60] as const;

export const PresenceStudioView: React.FC<PresenceStudioViewProps> = ({
  accounts,
  selectedAccount,
  presence,
  accountPresences,
  onSearchGames,
  onSearchMusic,
  onFetchRelatedMusic,
  onSearchShows,
  onFetchShowEpisodes,
  onSearchProfiles,
  onUploadMedia,
  onCheckImages,
  onSetPresence,
  onClearPresence,
  onBroadcastPresence,
  onGoConnect,
}) => {
  const effectivePresence = useMemo(
    () => resolveAccountEffectivePresence(accountPresences, presence, selectedAccount?.id),
    [accountPresences, presence, selectedAccount?.id]
  );

  const [selectedTab, setSelectedTab] = useState<ActivityType>(() => {
    const activeSlot = effectivePresence.activities.find((a) => a.enabled && a.name.trim());
    return activeSlot?.activityType ?? 0;
  });
  const [onlineStatus, setOnlineStatus] = useState<DiscordOnlineStatus>(
    effectivePresence.onlineStatus || 'online'
  );
  const [applyToAllAccounts, setApplyToAllAccounts] = useState(
    presence.applyToAllAccounts
  );
  const [scheduleMode, setScheduleMode] = useState<PresenceScheduleMode>(
    effectivePresence.scheduleMode ?? 'simultaneous'
  );
  const [timezone, setTimezone] = useState<string>(
    () => effectivePresence.timezone || detectBrowserTimezone()
  );
  const [keepAlive247, setKeepAlive247] = useState<boolean>(
    () => effectivePresence.keepAlive247 !== false
  );
  const [customStatusText, setCustomStatusText] = useState<string>(
    () => effectivePresence.customStatusText ?? ''
  );
  const [customStatusEmoji, setCustomStatusEmoji] = useState<string>(
    () => effectivePresence.customStatusEmoji ?? ''
  );
  const [activities, setActivities] = useState<ActivityItem[]>(() =>
    mergePresenceActivities(effectivePresence.activities)
  );
  const [copySourceId, setCopySourceId] = useState<string>('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [gameQuery, setGameQuery] = useState('');
  const [gameResults, setGameResults] = useState<DetectableGame[]>([]);

  const [musicQuery, setMusicQuery] = useState('');
  const [musicResults, setMusicResults] = useState<MusicTrackResult[]>([]);
  const [musicSearching, setMusicSearching] = useState(false);

  const [showQuery, setShowQuery] = useState('');
  const [showResults, setShowResults] = useState<MediaShowResult[]>([]);
  const [showSearching, setShowSearching] = useState(false);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);

  const [artQuery, setArtQuery] = useState('');
  const [artCategory, setArtCategory] = useState<ProfileSearchCategory>('gaming');
  const [artResults, setArtResults] = useState<ProfileIdeaResult[]>([]);
  const [artSearching, setArtSearching] = useState(false);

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

  const lastSyncedJsonRef = useRef<string>(JSON.stringify(effectivePresence));
  const lastAccountIdRef = useRef<string | null>(selectedAccount?.id ?? null);
  const localDirtyRef = useRef<boolean>(false);

  // Tick every 1 second so Count-Up timers increment smoothly live in UI
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const currentAccId = selectedAccount?.id ?? null;
    const switchedAccount = currentAccId !== lastAccountIdRef.current;
    const serialized = JSON.stringify(effectivePresence);
    if (!switchedAccount && serialized === lastSyncedJsonRef.current) return;

    lastAccountIdRef.current = currentAccId;
    lastSyncedJsonRef.current = serialized;
    if (switchedAccount) {
      localDirtyRef.current = false;
    } else if (localDirtyRef.current) {
      return;
    }

    setOnlineStatus(effectivePresence.onlineStatus || 'online');
    setApplyToAllAccounts(presence.applyToAllAccounts);
    setScheduleMode(effectivePresence.scheduleMode ?? 'simultaneous');
    if (effectivePresence.timezone) setTimezone(effectivePresence.timezone);
    setKeepAlive247(effectivePresence.keepAlive247 !== false);
    setCustomStatusText(effectivePresence.customStatusText ?? '');
    setCustomStatusEmoji(effectivePresence.customStatusEmoji ?? '');
    setActivities(mergePresenceActivities(effectivePresence.activities));
  }, [effectivePresence, presence.applyToAllAccounts, selectedAccount?.id]);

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
    localDirtyRef.current = true;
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

  const applyPresenceNow = async (
    nextActivities: ActivityItem[],
    nextScheduleMode: PresenceScheduleMode = scheduleMode,
    customSuccess?: string
  ) => {
    setErrorMsg(null);
    setSavedMsg(null);
    setAssetWarningMsg(null);
    setSaving(true);
    try {
      const res = await onSetPresence({
        onlineStatus,
        applyToAllAccounts,
        scheduleMode: nextScheduleMode,
        timezone,
        keepAlive247,
        customStatusText: customStatusText.trim(),
        customStatusEmoji: customStatusEmoji.trim(),
        activities: nextActivities,
      });
      localDirtyRef.current = false;
      const enabledCount = nextActivities.filter((a) => a.enabled && a.name.trim()).length;
      const customCombined = [customStatusEmoji.trim(), customStatusText.trim()]
        .filter(Boolean)
        .join(' ');
      if (customSuccess) {
        setSavedMsg(customSuccess);
      } else if (enabledCount === 0 && !customCombined) {
        setSavedMsg(`تم تحديث وضع التواجد (${getStatusLabelAr(onlineStatus)}) وإيقاف الأنشطة.`);
      } else if (enabledCount === 0 && customCombined) {
        setSavedMsg(`تم تفعيل وبث الحالة الشخصية «${customCombined}» 24/7.`);
      } else {
        setSavedMsg(
          nextScheduleMode === 'simultaneous'
            ? `تم التفعيل والبث — تعمل (${enabledCount}) حالات متفاعلة معاً بعدّ تصاعدي حي.`
            : `تم حفظ وتفعيل وبث الجدول الزمني (${enabledCount} حالات).`
        );
      }
      if (res && res.assetWarnings && res.assetWarnings.length > 0) {
        setAssetWarningMsg(
          `تنبيه صور من ديسكورد: (${res.assetWarnings.join('، ')}) — جرّب رابط صورة آخر أو اضغط فحص الصورة.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ وتفعيل الحالات.');
    } finally {
      setSaving(false);
    }
  };

  const handleMusicSearch = async () => {
    setMusicSearching(true);
    setErrorMsg(null);
    try {
      const tracks = await onSearchMusic(musicQuery.trim() || 'Fairuz');
      setMusicResults(tracks);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر البحث عن الأغاني حالياً.');
    } finally {
      setMusicSearching(false);
    }
  };

  const handleShowSearch = async () => {
    setShowSearching(true);
    setErrorMsg(null);
    try {
      const shows = await onSearchShows(showQuery.trim() || 'Attack on Titan');
      setShowResults(shows);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر البحث عن الأعمال والأنمي حالياً.');
    } finally {
      setShowSearching(false);
    }
  };

  const toQueueTrack = (t: MusicTrackResult): QueueTrackItem => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    album: t.album,
    genre: t.genre,
    coverUrl: t.coverUrl,
    trackViewUrl: t.trackViewUrl,
    durationSeconds: Math.max(15, Math.round(t.durationSeconds || 180)),
  });

  const handleSelectMusicTrack = async (track: MusicTrackResult) => {
    const durSec = Math.max(15, Math.round(track.durationSeconds || 180));
    const initialList: QueueTrackItem[] = [
      toQueueTrack(track),
      ...musicResults.filter((m) => m.id !== track.id).slice(0, 14).map(toQueueTrack),
    ];
    updateSlot(2, {
      enabled: true,
      name: track.title,
      details: track.artist,
      stateText: track.album || track.genre || track.artist,
      imageUrl: track.coverUrl,
      imageText: track.album || track.title,
      button1Label: track.trackViewUrl ? 'استمع للأغنية' : '',
      button1Url: track.trackViewUrl || '',
      durationSeconds: durSec,
      durationMinutes: Math.max(1, Math.round(durSec / 60)),
      timerMode: 'countdown',
      autoAdvanceQueue: true,
      currentQueueIndex: 0,
      tracksQueue: initialList,
      startedAt: new Date().toISOString(),
    });

    try {
      const related = await onFetchRelatedMusic(track.artist, track.genre, track.id);
      if (related.length > 0) {
        const seen = new Set(initialList.map((t) => t.id));
        const merged = [
          ...initialList,
          ...related.filter((r) => !seen.has(r.id)).map(toQueueTrack),
        ].slice(0, 20);
        updateSlot(2, { tracksQueue: merged });
      }
    } catch {
      // Initial queue already set
    }
  };

  const handleSelectMediaShow = async (show: MediaShowResult) => {
    const baseDurMin = Math.max(1, Math.round(show.durationMinutes || 24));
    const baseDurSec = baseDurMin * 60;
    updateSlot(3, {
      enabled: true,
      showId: show.id,
      name: show.title,
      details: show.subtitle,
      imageUrl: show.imageUrl,
      imageText: show.title,
      button1Label: show.url ? 'شاهد الآن' : '',
      button1Url: show.url || '',
      seasonNumber: '1',
      episodeNumber: 'الحلقة 1',
      durationMinutes: baseDurMin,
      durationSeconds: baseDurSec,
      timerMode: 'countdown',
      autoAdvanceQueue: true,
      currentQueueIndex: 0,
      episodesQueue: [],
      startedAt: new Date().toISOString(),
    });

    setLoadingEpisodes(true);
    try {
      const eps = await onFetchShowEpisodes(show.id, show.durationMinutes, show.episodeCount);
      if (eps.length > 0) {
        const firstEp = eps[0];
        const firstDur = Math.max(60, Math.round(firstEp.durationSeconds || baseDurSec));
        updateSlot(3, {
          episodesQueue: eps,
          currentQueueIndex: 0,
          seasonNumber: String(firstEp.season),
          episodeNumber: `الحلقة ${firstEp.episode}`,
          details: firstEp.title
            ? `الموسم ${firstEp.season} · ${firstEp.title}`.slice(0, 128)
            : `الموسم ${firstEp.season}`,
          durationSeconds: firstDur,
          durationMinutes: Math.max(1, Math.round(firstDur / 60)),
          button1Url: firstEp.url || show.url || '',
        });
      }
    } catch {
      // Base show preset already applied cleanly
    } finally {
      setLoadingEpisodes(false);
    }
  };

  const handleArtSearch = async (catOverride?: ProfileSearchCategory) => {
    const targetCat = catOverride ?? artCategory;
    if (catOverride) setArtCategory(catOverride);
    setArtSearching(true);
    setErrorMsg(null);
    try {
      const defaultQuery =
        targetCat === 'luxury'
          ? 'luxury dark neon'
          : targetCat === 'anime'
            ? 'anime aesthetic'
            : targetCat === 'discord'
              ? 'esports neon'
              : 'gaming cyberpunk';
      const items = await onSearchProfiles(artQuery.trim() || defaultQuery, targetCat);
      setArtResults(items.filter((i) => Boolean(i.avatarUrl) && i.category !== 'music').slice(0, 12));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر البحث عن الصور حالياً.');
    } finally {
      setArtSearching(false);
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

  const handleStartSingleSlotFromZero = async (type: ActivityType) => {
    const slot = activities.find((a) => a.activityType === type);
    if (!slot || !slot.name.trim()) {
      setErrorMsg('اكتب اسم النشاط أو اختره أولاً قبل التفعيل.');
      return;
    }
    const nowIso = new Date().toISOString();
    const updated = activities.map((a) =>
      a.activityType === type
        ? {
            ...a,
            enabled: true,
            startedAt: nowIso,
          }
        : a
    );
    localDirtyRef.current = false;
    setActivities(updated);
    if (accounts.length === 0) {
      setSavedMsg(`تعمل معاينة «${slot.name}» من 00:00 — اربط حسابك لإظهارها على ديسكورد.`);
      return;
    }
    await applyPresenceNow(
      updated,
      scheduleMode,
      `تم تفعيل «${slot.name}» والبدء بالعد من الدقيقة 00:00 بنجاح.`
    );
  };

  const handleCancelSingleSlot = async (type: ActivityType) => {
    const updated = activities.map((a) =>
      a.activityType === type
        ? {
            ...a,
            enabled: false,
            startedAt: null,
          }
        : a
    );
    localDirtyRef.current = false;
    setActivities(updated);

    const anyRemaining = updated.some((a) => a.enabled && a.name.trim());
    if (accounts.length === 0) {
      setSavedMsg('تم إيقاف الحالة وإلغاء مؤقتها.');
      return;
    }
    if (!anyRemaining) {
      setSaving(true);
      try {
        await onClearPresence();
        setSavedMsg('تم إلغاء المؤقت وإيقاف الحالة عن ديسكورد فوراً.');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'تعذر إيقاف الحالة.');
      } finally {
        setSaving(false);
      }
      return;
    }
    await applyPresenceNow(updated, scheduleMode, 'تم إلغاء مؤقت هذه الحالة وإزالتها من العرض.');
  };

  const handleClearEverythingNow = async () => {
    setErrorMsg(null);
    setSavedMsg(null);
    setAssetWarningMsg(null);
    const cleared = activities.map((a) => ({
      ...a,
      enabled: false,
      startedAt: null,
    }));
    localDirtyRef.current = false;
    setActivities(cleared);
    if (accounts.length === 0) {
      setSavedMsg('تم إيقاف وتصفير جميع الحالات.');
      return;
    }
    setSaving(true);
    try {
      await onClearPresence();
      setSavedMsg('تم فصل وإلغاء جميع الحالات والمؤقتات من ديسكورد فوراً.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إيقاف الحالات.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitAll = async (e: React.FormEvent) => {
    e.preventDefault();
    // Ensure newly enabled items without a startedAt start cleanly at minute 0
    const nowIso = new Date().toISOString();
    const stamped = activities.map((a) =>
      a.enabled && a.name.trim() && !a.startedAt ? { ...a, startedAt: nowIso } : a
    );
    setActivities(stamped);
    await applyPresenceNow(stamped, scheduleMode);
  };

  const handleApplyQuickPreset = (preset: {
    type: ActivityType;
    name: string;
    details: string;
    stateText: string;
    customEmoji: string;
    customText: string;
  }) => {
    const nowIso = new Date().toISOString();
    localDirtyRef.current = true;
    setSelectedTab(preset.type);
    setCustomStatusEmoji(preset.customEmoji);
    setCustomStatusText(preset.customText);
    setActivities((prev) =>
      prev.map((a) =>
        a.activityType === preset.type
          ? {
              ...a,
              enabled: true,
              name: preset.name,
              details: preset.details,
              stateText: preset.stateText,
              startedAt: nowIso,
            }
          : a
      )
    );
  };

  const handleBroadcastNow = async () => {
    if (!onBroadcastPresence) return;
    setErrorMsg(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      await onBroadcastPresence();
      setSavedMsg('تمت إعادة بث الحالة والنشاط مباشرة إلى خوادم ديسكورد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إعادة البث.');
    } finally {
      setSaving(false);
    }
  };

  const enabledSlots = useMemo(
    () =>
      activities.filter(
        (a) =>
          Boolean(a.enabled && a.name.trim()) &&
          !isActivityTimerExpired(a, nowMs)
      ),
    [activities, nowMs]
  );

  const otherAccounts = useMemo(
    () => accounts.filter((a) => a.id !== selectedAccount?.id),
    [accounts, selectedAccount?.id]
  );
  const resolvedCopySourceId =
    otherAccounts.some((a) => a.id === copySourceId)
      ? copySourceId
      : otherAccounts[0]?.id ?? '';

  const handleCopyFromAccount = () => {
    if (!resolvedCopySourceId) return;
    const sourceAcc = accounts.find((a) => a.id === resolvedCopySourceId);
    const sourcePresence = resolveAccountEffectivePresence(
      accountPresences,
      presence,
      resolvedCopySourceId
    );
    localDirtyRef.current = true;
    setOnlineStatus(sourcePresence.onlineStatus || 'online');
    setScheduleMode(sourcePresence.scheduleMode ?? 'simultaneous');
    if (sourcePresence.timezone) setTimezone(sourcePresence.timezone);
    setKeepAlive247(sourcePresence.keepAlive247 !== false);
    setCustomStatusText(sourcePresence.customStatusText ?? '');
    setCustomStatusEmoji(sourcePresence.customStatusEmoji ?? '');
    setActivities(mergePresenceActivities(sourcePresence.activities));
    setErrorMsg(null);
    setSavedMsg(
      `تم نسخ حالة ونشاط «${sourceAcc?.globalName || sourceAcc?.username || 'الحساب'}» — اضغط حفظ وبث لتطبيقها على الحساب الحالي.`
    );
  };

  const previewActivities = useMemo(() => {
    return resolveActiveScheduledActivities(
      {
        ...effectivePresence,
        active: true,
        onlineStatus,
        applyToAllAccounts,
        scheduleMode,
        timezone,
        activities,
      },
      nowMs
    );
  }, [effectivePresence, onlineStatus, applyToAllAccounts, scheduleMode, timezone, activities, nowMs]);

  const activeNowTypeSet = useMemo(
    () => new Set(previewActivities.map((a) => a.activityType)),
    [previewActivities]
  );

  const currentLocalTime = useMemo(
    () => getTimePartsInTimezone(nowMs, timezone).hhmm,
    [nowMs, timezone]
  );

  const selectedMeta =
    SECTION_META.find((m) => m.type === selectedTab) ?? SECTION_META[0];
  const selectedSlot =
    activities.find((a) => a.activityType === selectedTab) ??
    createDefaultActivityItem(selectedTab);
  const selectedCheckResult = imageChecks[selectedTab];
  const safeSelectedImg = sanitizeHttpUrl(selectedSlot.imageUrl || '');
  const selectedImgBroken = Boolean(safeSelectedImg && brokenPreviewUrls[safeSelectedImg]);

  const previewName =
    selectedAccount?.profile?.globalName ||
    selectedAccount?.globalName ||
    selectedAccount?.username ||
    'حسابك في ديسكورد';
  const previewUsername = selectedAccount?.username || 'discord_user';
  const previewAvatar =
    selectedAccount?.profile?.avatarUrl ||
    selectedAccount?.avatarUrl ||
    '/assets/aistudio/damnit_avatar_3_4048e908.gif';
  const previewAccent = selectedAccount?.profile?.accentColor || '#18181B';

  const hasAnyActiveOrStarted =
    presence.active ||
    enabledSlots.length > 0 ||
    activities.some((a) => Boolean(a.enabled || a.startedAt));

  return (
    <div className="space-y-6">
      {/* Top Bar: Selectable Activity Options + Simultaneous/Scheduled + Global Emergency Stop */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Timer className="h-4 w-4 text-white" aria-hidden="true" />
                خيارات الحالات والمؤقت التصاعدي المباشر
              </h2>
              <span
                data-testid="presence-storage-target"
                className="rounded-md border border-white/20 bg-white/8 px-2.5 py-0.5 text-[11px] font-medium text-white"
              >
                {applyToAllAccounts
                  ? 'مطبق ومخزن لكل الحسابات'
                  : selectedAccount
                    ? `مخزن لحساب: ${selectedAccount.globalName || selectedAccount.username}`
                    : 'معاينة محلية'}
              </span>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              تُحفظ الحالة والنشاط لكل حساب على حدة (أو للجميع معاً) مع عدّ تصاعدي أو جدول زمني وإيقاف بضغطة زر.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={checkingImages}
              onClick={() => void handleCheckSlotOrAllImages()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50 whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-white" aria-hidden="true" />
              {checkingImages ? 'جاري الفحص...' : 'فحص صور الحالات'}
            </button>

            {hasAnyActiveOrStarted && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleClearEverythingNow()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/15 px-3.5 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/25 disabled:opacity-50 whitespace-nowrap"
              >
                <PowerOff className="h-3.5 w-3.5" aria-hidden="true" />
                إلغاء وفصل جميع المؤقتات
              </button>
            )}

            {otherAccounts.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-black px-2 py-1">
                <select
                  aria-label="نسخ الحالة والنشاط من حساب آخر"
                  value={resolvedCopySourceId}
                  onChange={(e) => setCopySourceId(e.target.value)}
                  className="bg-transparent text-[11px] text-white focus:outline-none max-w-[140px]"
                >
                  {otherAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id} className="bg-black text-white">
                      {acc.globalName || acc.username}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleCopyFromAccount}
                  data-testid="copy-presence-from-account-btn"
                  className="rounded bg-white/12 hover:bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap"
                >
                  نسخ حالة ونشاط
                </button>
              </div>
            )}

            {accounts.length === 0 && (
              <button
                type="button"
                onClick={onGoConnect}
                className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20 whitespace-nowrap"
              >
                اربط حسابك لتطبيقها على ديسكورد
              </button>
            )}
          </div>
        </div>

        {/* 5 Clickable Option Cards (Only chosen option expands below!) */}
        <div
          role="tablist"
          aria-label="اختيار نوع الحالة"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5"
        >
          {SECTION_META.map((meta) => {
            const slot =
              activities.find((a) => a.activityType === meta.type) ??
              createDefaultActivityItem(meta.type);
            const isSelected = selectedTab === meta.type;
            const isEnabled = Boolean(slot.enabled && slot.name.trim());
            const isLive = activeNowTypeSet.has(meta.type);
            const startMs = slot.startedAt ? Date.parse(slot.startedAt) : null;
            const elapsedSecs =
              isEnabled && startMs && Number.isFinite(startMs)
                ? Math.max(0, Math.floor((nowMs - startMs) / 1000))
                : 0;

            return (
              <button
                key={meta.type}
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-testid={`activity-tab-${meta.type}`}
                onClick={() => setSelectedTab(meta.type)}
                className={`rounded-xl border p-3 text-right transition-all flex flex-col justify-between gap-2 ${
                  isSelected
                    ? 'bg-white/20 border-white text-white shadow-sm'
                    : isEnabled
                      ? 'bg-white/10 border-white/35 text-zinc-100 hover:border-white/60'
                      : 'bg-black border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border shrink-0 ${
                      isSelected
                        ? 'bg-white border-white text-black'
                        : isEnabled
                          ? 'bg-white/20 border-white/40 text-white'
                          : 'bg-[#0A0A0A] border-white/10 text-zinc-400'
                    }`}
                  >
                    {getTypeIcon(meta.type)}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      isLive
                        ? 'bg-white text-black border border-white'
                        : isEnabled
                          ? 'bg-white/25 text-zinc-200'
                          : 'bg-white/5 text-zinc-400'
                    }`}
                  >
                    {isLive ? 'تعمل الآن' : isEnabled ? 'مفعّلة' : 'اختر'}
                  </span>
                </div>

                <div className="min-w-0 w-full">
                  <p className="text-xs font-bold truncate">{meta.shortAr}</p>
                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                    {slot.name.trim()
                      ? isEnabled
                        ? `${slot.name} · ${formatDuration(elapsedSecs)}`
                        : slot.name
                      : 'اضغط للتخصيص'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Global Interaction Mode, Status & Apply All */}
        <form
          onSubmit={handleSubmitAll}
          className="pt-3 border-t border-white/12 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="tablist"
              aria-label="نمط تفاعل الحالات"
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-black border border-white/10"
            >
              <button
                type="button"
                role="tab"
                aria-selected={scheduleMode === 'simultaneous'}
                onClick={() => {
                  localDirtyRef.current = true;
                  setScheduleMode('simultaneous');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  scheduleMode === 'simultaneous'
                    ? 'bg-white text-black'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                تفاعل الحالات معاً ({enabledSlots.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scheduleMode === 'scheduled'}
                onClick={() => {
                  localDirtyRef.current = true;
                  setScheduleMode('scheduled');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  scheduleMode === 'scheduled'
                    ? 'bg-white text-black'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                حالة واحدة حسب الوقت
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="presence-online-status"
                className="text-xs font-medium text-zinc-300 whitespace-nowrap"
              >
                الحالة:
              </label>
              <select
                id="presence-online-status"
                value={onlineStatus}
                onChange={(e) => {
                  localDirtyRef.current = true;
                  setOnlineStatus(e.target.value as DiscordOnlineStatus);
                }}
                className="rounded-lg bg-black border border-white/10 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
              >
                <option value="online">متصل (Online)</option>
                <option value="idle">بالخارج (Idle)</option>
                <option value="dnd">مشغول (Do Not Disturb)</option>
                <option value="invisible">مخفي (Invisible)</option>
              </select>
            </div>

            {scheduleMode === 'scheduled' && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="presence-timezone"
                  className="text-xs font-medium text-zinc-300 whitespace-nowrap"
                >
                  التوقيت:
                </label>
                <select
                  id="presence-timezone"
                  value={
                    TIMEZONE_OPTIONS.some((t) => t.value === timezone)
                      ? timezone
                      : 'custom'
                  }
                  onChange={(e) => {
                    if (e.target.value !== 'custom') {
                      localDirtyRef.current = true;
                      setTimezone(e.target.value);
                    }
                  }}
                  className="rounded-lg bg-black border border-white/10 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                >
                  {TIMEZONE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  {!TIMEZONE_OPTIONS.some((t) => t.value === timezone) && (
                    <option value="custom">{timezone}</option>
                  )}
                </select>
              </div>
            )}

            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={applyToAllAccounts}
                onChange={(e) => {
                  localDirtyRef.current = true;
                  setApplyToAllAccounts(e.target.checked);
                }}
                className="h-4 w-4 accent-white rounded"
              />
              <span>كل الحسابات ({accounts.length})</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={keepAlive247}
                onChange={(e) => {
                  localDirtyRef.current = true;
                  setKeepAlive247(e.target.checked);
                }}
                className="h-4 w-4 accent-white rounded"
              />
              <span>ثبات متصل 24/7 بلا فصل</span>
            </label>
          </div>

          <div className="w-full flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/8">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
              <label
                htmlFor="presence-custom-status-text"
                className="text-xs font-medium text-zinc-300 whitespace-nowrap"
              >
                حالة نصية قصيرة (Custom Status):
              </label>
              <input
                id="presence-custom-status-emoji"
                type="text"
                maxLength={12}
                value={customStatusEmoji}
                onChange={(e) => {
                  localDirtyRef.current = true;
                  setCustomStatusEmoji(e.target.value);
                }}
                placeholder="🔥"
                aria-label="إيموجي الحالة الشخصية"
                className="w-14 text-center rounded-lg bg-black border border-white/10 px-2 py-1.5 text-xs text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
              />
              <input
                id="presence-custom-status-text"
                type="text"
                maxLength={128}
                value={customStatusText}
                onChange={(e) => {
                  localDirtyRef.current = true;
                  setCustomStatusText(e.target.value);
                }}
                placeholder="مثال: متصل 24/7 · Damnit"
                className="flex-1 min-w-[180px] rounded-lg bg-black border border-white/10 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={saving || accounts.length === 0}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {saving
                ? 'جاري الحفظ والبث...'
                : enabledSlots.length > 0
                  ? `حفظ وبث الحالات (${enabledSlots.length})`
                  : 'حفظ وبث الحالة لديسكورد'}
            </button>
          </div>

          <div className="w-full flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] text-zinc-400 ml-1">قوالب سريعة:</span>
            {[
              {
                label: 'قيمر محترف',
                type: 0 as ActivityType,
                name: 'VALORANT',
                details: 'Competitive Ranked',
                stateText: 'In Lobby (1 of 5)',
                customEmoji: '🎮',
                customText: 'متفرغ للعب · Damnit',
              },
              {
                label: 'تركيز وبرمجة',
                type: 0 as ActivityType,
                name: 'Visual Studio Code',
                details: 'Building Next Project',
                stateText: 'TypeScript Workspace',
                customEmoji: '💻',
                customText: 'مشغول بالتطوير 24/7',
              },
              {
                label: 'استماع هادئ',
                type: 2 as ActivityType,
                name: 'كيفك أنت',
                details: 'فيروز',
                stateText: 'مختارات مسائية',
                customEmoji: '🎧',
                customText: 'في عالم الموسيقى',
              },
              {
                label: 'مشاهدة أنمي',
                type: 3 as ActivityType,
                name: 'Attack on Titan',
                details: 'الموسم الأخير',
                stateText: 'جودة 4K',
                customEmoji: '📺',
                customText: 'وقت المشاهدة',
              },
              {
                label: 'بث مباشر 24/7',
                type: 1 as ActivityType,
                name: 'بث مباشر على ديميت',
                details: 'Just Chatting',
                stateText: 'تعالوا الدردشة',
                customEmoji: '🔴',
                customText: 'مباشر الآن 24/7',
              },
              {
                label: 'منافسة بطولة',
                type: 5 as ActivityType,
                name: 'Valorant Premier Cup',
                details: 'Grand Finals',
                stateText: 'Top Seed · Live',
                customEmoji: '🏆',
                customText: 'في وضع البطولات',
              },
              {
                label: 'ستريم لو-فاي 24/7',
                type: 2 as ActivityType,
                name: 'Lofi Midnight Radio',
                details: 'Chill Beats Studio',
                stateText: 'Focus 24/7',
                customEmoji: '🌙',
                customText: 'مزاج ليلي هادئ',
              },
              {
                label: 'وضع التركيز والصمت',
                type: 0 as ActivityType,
                name: 'Deep Focus Session',
                details: 'Private Workspace',
                stateText: 'DND Active',
                customEmoji: '🖤',
                customText: 'تركيز عالٍ الآن',
              },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleApplyQuickPreset(preset)}
                className="rounded-md border border-white/12 bg-black px-2.5 py-1 text-[11px] text-zinc-300 hover:border-white/40 hover:text-white transition-colors"
              >
                {preset.customEmoji} {preset.label}
              </button>
            ))}
          </div>
        </form>

        {errorMsg && (
          <p role="alert" className="text-xs text-red-400 font-medium">
            {errorMsg}
          </p>
        )}
        {savedMsg && <p className="text-xs text-white font-medium">{savedMsg}</p>}
        {assetWarningMsg && (
          <p role="status" className="text-xs text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{assetWarningMsg}</span>
          </p>
        )}
      </section>

      {/* Main Split: Selected Activity Panel + Live Discord Card Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Selected Activity Editor ONLY (clean & focused) */}
        <section
          data-testid={`activity-section-${selectedMeta.type}`}
          className="xl:col-span-8 rounded-xl bg-[#0A0A0A] border border-white/40 p-5 space-y-5"
        >
          {/* Panel Header with Toggle + Immediate Start/Cancel */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/12">
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/20 border border-white/40 text-white shrink-0">
                {getTypeIcon(selectedMeta.type)}
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-white truncate">
                  {selectedMeta.titleAr}
                </h3>
                <p className="text-xs text-zinc-400 truncate">{selectedMeta.descAr}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleStartSingleSlotFromZero(selectedMeta.type)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-black whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {selectedSlot.enabled ? 'تصفير والبدء من 00:00' : 'تفعيل والبدء من 00:00'}
              </button>

              {(selectedSlot.enabled || selectedSlot.startedAt || presence.active) && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleCancelSingleSlot(selectedMeta.type)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/12 hover:bg-red-500/25 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-red-200 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  إلغاء المؤقت وإيقاف الحالة
                </button>
              )}
            </div>
          </div>

          {/* Count-Up / Bounded Timer Configuration (Unified across all 5 modes!) */}
          <div className="rounded-xl bg-black border border-white/10 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-2">
                <Timer className="h-4 w-4 text-white" aria-hidden="true" />
                نظام الوقت والعدّ لهذه الحالة
              </span>

              <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedSlot.enabled}
                  onChange={(e) =>
                    updateSlot(selectedMeta.type, {
                      enabled: e.target.checked,
                      startedAt: e.target.checked
                        ? selectedSlot.startedAt || new Date().toISOString()
                        : null,
                    })
                  }
                  className="h-4 w-4 accent-white rounded"
                />
                <span>تضمين ضمن الحالات المفعّلة</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  {
                    id: 'countup_open',
                    title: 'عد تصاعدي مفتوح ∞',
                    desc: 'يعد من دقيقة 0 ويستمر حتى تفصله يدوياً',
                  },
                  {
                    id: 'countup_limit',
                    title: 'عد تصاعدي محدد (من 0 إلى X)',
                    desc: 'يعد من 0 إلى الدقيقة المختارة ثم يتوقف',
                  },
                  {
                    id: 'countdown',
                    title: 'عد تنازلي / شريط تقدم',
                    desc: 'يعرض الوقت المتبقي حتى نهاية المدة',
                  },
                ] as Array<{ id: ActivityTimerMode; title: string; desc: string }>
              ).map((m) => {
                const active = (selectedSlot.timerMode ?? 'countup_open') === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={`timer-mode-${m.id}`}
                    onClick={() =>
                      updateSlot(selectedMeta.type, {
                        timerMode: m.id,
                        durationMinutes:
                          m.id === 'countup_open'
                            ? null
                            : selectedSlot.durationMinutes || 10,
                      })
                    }
                    className={`rounded-lg border p-2.5 text-right transition-colors ${
                      active
                        ? 'bg-white/20 border-white text-white'
                        : 'bg-[#0A0A0A] border-white/10 text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    <p className="text-xs font-semibold">{m.title}</p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">{m.desc}</p>
                  </button>
                );
              })}
            </div>

            {(selectedSlot.timerMode === 'countup_limit' ||
              selectedSlot.timerMode === 'countdown') && (
              <div className="flex flex-wrap items-end gap-3 pt-1">
                <div className="w-40">
                  <label
                    htmlFor={`act-${selectedMeta.type}-duration`}
                    className="block text-xs text-zinc-300 mb-1"
                  >
                    {selectedSlot.timerMode === 'countup_limit'
                      ? 'العد التصاعدي من 0 إلى (دقيقة):'
                      : 'المدة الإجمالية (بالدقائق):'}
                  </label>
                  <input
                    id={`act-${selectedMeta.type}-duration`}
                    type="number"
                    min={1}
                    max={720}
                    dir="ltr"
                    value={selectedSlot.durationMinutes ?? 10}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(720, Number(e.target.value) || 10));
                      updateSlot(selectedMeta.type, { durationMinutes: val });
                    }}
                    className="w-full rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-1.5 text-xs text-white focus:border-white focus:outline-none text-left font-mono-tabular"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {QUICK_MINUTE_CHIPS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() =>
                        updateSlot(selectedMeta.type, { durationMinutes: mins })
                      }
                      className={`rounded-md border px-2.5 py-1.5 text-xs font-mono-tabular transition-colors ${
                        selectedSlot.durationMinutes === mins
                          ? 'bg-white border-white text-black'
                          : 'bg-[#0A0A0A] border-white/10 text-zinc-300 hover:text-white'
                      }`}
                    >
                      {mins} د
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedSlot.autoStopOnTimerEnd !== false}
                    onChange={(e) =>
                      updateSlot(selectedMeta.type, { autoStopOnTimerEnd: e.target.checked })
                    }
                    className="h-3.5 w-3.5 accent-white rounded"
                  />
                  <span>إيقاف تلقائي عند الوصول للدقيقة المحددة</span>
                </label>
              </div>
            )}

            {/* Watching Episode/Season + Queue Auto-Advance + Scheduled Clock Window */}
            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-white/12">
              {selectedMeta.type === 3 && (
                <>
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="act-3-season"
                      className="text-xs text-zinc-300 whitespace-nowrap"
                    >
                      الموسم:
                    </label>
                    <input
                      id="act-3-season"
                      type="text"
                      value={selectedSlot.seasonNumber ?? ''}
                      onChange={(e) => updateSlot(3, { seasonNumber: e.target.value })}
                      placeholder="1"
                      className="w-16 rounded-lg bg-[#0A0A0A] border border-white/10 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none text-center font-mono-tabular"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="act-3-episode"
                      className="text-xs text-zinc-300 whitespace-nowrap"
                    >
                      رقم الحلقة:
                    </label>
                    <input
                      id="act-3-episode"
                      type="text"
                      value={selectedSlot.episodeNumber}
                      onChange={(e) => updateSlot(3, { episodeNumber: e.target.value })}
                      placeholder="مثال: الحلقة 12"
                      className="w-32 rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                    />
                  </div>
                  {Array.isArray(selectedSlot.episodesQueue) && selectedSlot.episodesQueue.length > 0 && (
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="act-3-episode-pick"
                        className="text-xs text-zinc-300 whitespace-nowrap"
                      >
                        اختيار حلقة ({selectedSlot.episodesQueue.length}):
                      </label>
                      <select
                        id="act-3-episode-pick"
                        value={selectedSlot.currentQueueIndex ?? 0}
                        onChange={(e) => {
                          const idx = Math.max(0, Number(e.target.value) || 0);
                          const ep = selectedSlot.episodesQueue?.[idx];
                          if (!ep) return;
                          const durSec = Math.max(60, Math.round(ep.durationSeconds || 1440));
                          updateSlot(3, {
                            currentQueueIndex: idx,
                            seasonNumber: String(ep.season),
                            episodeNumber: `الحلقة ${ep.episode}`,
                            details: ep.title
                              ? `الموسم ${ep.season} · ${ep.title}`.slice(0, 128)
                              : `الموسم ${ep.season}`,
                            durationSeconds: durSec,
                            durationMinutes: Math.max(1, Math.round(durSec / 60)),
                            button1Url: ep.url || selectedSlot.button1Url,
                            startedAt: new Date().toISOString(),
                          });
                        }}
                        className="max-w-56 rounded-lg bg-[#0A0A0A] border border-white/10 px-2.5 py-1.5 text-xs text-white focus:border-white focus:outline-none"
                      >
                        {selectedSlot.episodesQueue.map((ep, idx) => (
                          <option key={ep.id} value={idx}>
                            م{ep.season} ح{ep.episode} · {ep.title} ({Math.round(ep.durationSeconds / 60)} د)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedSlot.autoAdvanceQueue)}
                      onChange={(e) => updateSlot(3, { autoAdvanceQueue: e.target.checked })}
                      className="h-3.5 w-3.5 accent-white rounded"
                    />
                    <span>انتقال تلقائي للحلقة التالية بعد نهاية مدتها</span>
                  </label>
                </>
              )}
              {selectedMeta.type === 2 && (
                <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedSlot.autoAdvanceQueue)}
                    onChange={(e) => updateSlot(2, { autoAdvanceQueue: e.target.checked })}
                    className="h-3.5 w-3.5 accent-white rounded"
                  />
                  <span>انتقال تلقائي للأغنية التالية بنفس الفئة ({selectedSlot.tracksQueue?.length ?? 0})</span>
                </label>
              )}

              <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedSlot.scheduleEnabled}
                  onChange={(e) =>
                    updateSlot(selectedMeta.type, { scheduleEnabled: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-white rounded"
                />
                <span>تقييد بساعات محددة من اليوم (من – إلى)</span>
              </label>

              {selectedSlot.scheduleEnabled && (
                <div className="flex items-center gap-2">
                  <input
                    aria-label="من الساعة"
                    type="time"
                    dir="ltr"
                    value={selectedSlot.startTime}
                    onChange={(e) =>
                      updateSlot(selectedMeta.type, { startTime: e.target.value })
                    }
                    className="rounded-lg bg-[#0A0A0A] border border-white/10 px-2.5 py-1 text-xs text-white font-mono-tabular"
                  />
                  <span className="text-xs text-zinc-400">إلى</span>
                  <input
                    aria-label="إلى الساعة"
                    type="time"
                    dir="ltr"
                    value={selectedSlot.endTime}
                    onChange={(e) =>
                      updateSlot(selectedMeta.type, { endTime: e.target.value })
                    }
                    className="rounded-lg bg-[#0A0A0A] border border-white/10 px-2.5 py-1 text-xs text-white font-mono-tabular"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Quick Live Search per Selected Mode */}
          {selectedMeta.type === 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="play-game-search"
                  className="block text-xs text-zinc-300 mb-1.5"
                >
                  بحث في ألعاب ديسكورد الرسمية
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                  <input
                    id="play-game-search"
                    type="search"
                    value={gameQuery}
                    onChange={(e) => setGameQuery(e.target.value)}
                    placeholder="اكتب اسم لعبة..."
                    className="w-full rounded-lg bg-black border border-white/10 py-2 pr-9 pl-3 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="play-game-select"
                  className="block text-xs text-zinc-300 mb-1.5"
                >
                  اختيار سريع ({gameResults.length})
                </label>
                <select
                  id="play-game-select"
                  value={selectedSlot.applicationId ?? ''}
                  onChange={(e) => {
                    const found = gameResults.find((g) => g.id === e.target.value);
                    if (found) {
                      updateSlot(0, {
                        enabled: true,
                        name: found.name,
                        applicationId: found.id,
                        imageUrl: found.iconUrl || selectedSlot.imageUrl,
                        imageText: found.name,
                        startedAt: selectedSlot.startedAt || new Date().toISOString(),
                      });
                    }
                  }}
                  className="w-full rounded-lg bg-black border border-white/10 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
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

          {selectedMeta.type === 2 && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Music className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                  <input
                    aria-label="بحث عن أغنية من الإنترنت"
                    type="search"
                    value={musicQuery}
                    onChange={(e) => setMusicQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleMusicSearch();
                      }
                    }}
                    placeholder="ابحث عن أي أغنية أو فنان من الإنترنت (فيروز، Weeknd، عمرو دياب)..."
                    className="w-full rounded-lg bg-black border border-white/10 py-2 pr-9 pl-3 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-52 overflow-y-auto p-1">
                  {musicResults.map((track) => (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => void handleSelectMusicTrack(track)}
                      className="flex items-center gap-3 rounded-lg bg-black border border-white/12 p-2 text-right hover:border-white/60 transition-colors"
                    >
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 rounded object-cover shrink-0 bg-[#141414]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-white truncate">
                          {track.title}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          {track.artist} · {formatDuration(track.durationSeconds || 180)}
                          {track.genre ? ` · ${track.genre}` : ''}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {Array.isArray(selectedSlot.tracksQueue) && selectedSlot.tracksQueue.length > 1 && (
                <div className="rounded-lg bg-black border border-white/10 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-zinc-300">
                    <span className="font-semibold">
                      قائمة التشغيل التلقائية ({selectedSlot.tracksQueue.length} أغنية)
                    </span>
                    <span className="text-zinc-500">تتبدل تلقائياً عند انتهاء مدة كل أغنية</span>
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {selectedSlot.tracksQueue.map((tr, idx) => {
                      const isCurrent = (selectedSlot.currentQueueIndex ?? 0) === idx;
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() =>
                            updateSlot(2, {
                              currentQueueIndex: idx,
                              name: tr.title,
                              details: tr.artist,
                              stateText: tr.album || tr.genre || tr.artist,
                              imageUrl: tr.coverUrl,
                              imageText: tr.album || tr.title,
                              button1Url: tr.trackViewUrl || selectedSlot.button1Url,
                              durationSeconds: tr.durationSeconds,
                              durationMinutes: Math.max(1, Math.round(tr.durationSeconds / 60)),
                              startedAt: new Date().toISOString(),
                            })
                          }
                          className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] shrink-0 transition-colors ${
                            isCurrent
                              ? 'bg-white/15 border-white/40 text-white'
                              : 'bg-[#0A0A0A] border-white/10 text-zinc-300 hover:border-white/30'
                          }`}
                        >
                          <img
                            src={tr.coverUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="h-5 w-5 rounded object-cover"
                          />
                          <span className="max-w-28 truncate">{tr.title}</span>
                          <span className="font-mono-tabular text-zinc-400">
                            {formatDuration(tr.durationSeconds)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {selectedMeta.type === 3 && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Tv className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                  <input
                    aria-label="بحث عن فيلم أو مسلسل أو أنمي"
                    type="search"
                    value={showQuery}
                    onChange={(e) => setShowQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleShowSearch();
                      }
                    }}
                    placeholder="ابحث عن مسلسل أو فيلم أو أنمي لإضافة صورته..."
                    className="w-full rounded-lg bg-black border border-white/10 py-2 pr-9 pl-3 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={showSearching}
                  onClick={() => void handleShowSearch()}
                  className="rounded-lg bg-white/8 border border-white/12 px-4 py-2 text-xs font-medium text-white hover:bg-white/15 whitespace-nowrap shrink-0"
                >
                  {showSearching ? 'جاري البحث...' : 'بحث في العروض والأفلام'}
                </button>
              </div>

              {loadingEpisodes && (
                <p className="text-[11px] text-zinc-400">جاري جلب الحلقات ومدة كل حلقة...</p>
              )}

              {showResults.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-52 overflow-y-auto p-1">
                  {showResults.map((show) => (
                    <button
                      key={show.id}
                      type="button"
                      onClick={() => void handleSelectMediaShow(show)}
                      className="flex items-center gap-3 rounded-lg bg-black border border-white/12 p-2 text-right hover:border-white/60 transition-colors"
                    >
                      {show.imageUrl ? (
                        <img
                          src={show.imageUrl}
                          alt={show.title}
                          referrerPolicy="no-referrer"
                          className="h-11 w-9 rounded object-cover shrink-0 bg-[#141414]"
                        />
                      ) : (
                        <div className="h-11 w-9 rounded bg-[#141414] flex items-center justify-center shrink-0">
                          <Tv className="h-4 w-4 text-zinc-400" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-white truncate">
                          {show.title}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          {show.subtitle}
                          {show.durationMinutes ? ` · ${show.durationMinutes} د` : ''}
                          {show.episodeCount ? ` · ${show.episodeCount} حلقة` : ''}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Core Text Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor={`act-${selectedMeta.type}-name`}
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                {selectedMeta.nameLabelAr}
              </label>
              <input
                id={`act-${selectedMeta.type}-name`}
                type="text"
                value={selectedSlot.name}
                onChange={(e) =>
                  updateSlot(selectedMeta.type, {
                    name: e.target.value,
                    enabled: e.target.value.trim() ? true : selectedSlot.enabled,
                  })
                }
                placeholder={selectedMeta.namePlaceholder}
                className="w-full rounded-lg bg-black border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor={`act-${selectedMeta.type}-details`}
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                {selectedMeta.detailsLabelAr}
              </label>
              <input
                id={`act-${selectedMeta.type}-details`}
                type="text"
                value={selectedSlot.details}
                onChange={(e) => updateSlot(selectedMeta.type, { details: e.target.value })}
                placeholder={selectedMeta.detailsPlaceholder}
                className="w-full rounded-lg bg-black border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor={`act-${selectedMeta.type}-state`}
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                {selectedMeta.stateLabelAr}
              </label>
              <input
                id={`act-${selectedMeta.type}-state`}
                type="text"
                value={selectedSlot.stateText}
                onChange={(e) => updateSlot(selectedMeta.type, { stateText: e.target.value })}
                placeholder={selectedMeta.statePlaceholder}
                className="w-full rounded-lg bg-black border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
              />
            </div>
          </div>

          {selectedMeta.type === 1 && (
            <div>
              <label
                htmlFor="act-1-stream-url"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                رابط البث (Twitch أو YouTube لتظهر الدائرة البنفسجية)
              </label>
              <input
                id="act-1-stream-url"
                type="url"
                dir="ltr"
                value={selectedSlot.streamUrl}
                onChange={(e) => updateSlot(1, { streamUrl: e.target.value })}
                placeholder="https://twitch.tv/discord"
                className="w-full rounded-lg bg-black border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none text-left"
              />
            </div>
          )}

          {/* Custom Image & Verification */}
          <div className="rounded-lg bg-black border border-white/12 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="h-14 w-14 rounded-lg bg-[#141414] border border-white/10 flex items-center justify-center overflow-hidden shrink-0">
                {safeSelectedImg && !selectedImgBroken ? (
                  <img
                    src={safeSelectedImg}
                    alt={selectedSlot.name || selectedMeta.titleAr}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenPreviewUrls((prev) => ({
                        ...prev,
                        [safeSelectedImg]: true,
                      }))
                    }
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ImageIcon className="h-5 w-5 text-zinc-500" aria-hidden="true" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <label
                  htmlFor={`act-${selectedMeta.type}-image`}
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  صورة النشاط (رابط مباشر https:// أو ارفع صورة من جهازك)
                </label>
                <input
                  id={`act-${selectedMeta.type}-image`}
                  type="url"
                  dir="ltr"
                  value={selectedSlot.imageUrl}
                  onChange={(e) => updateSlot(selectedMeta.type, { imageUrl: e.target.value })}
                  placeholder="https://..."
                  className="w-full rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none text-left"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 sm:pt-5">
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-medium text-white cursor-pointer whitespace-nowrap">
                  <Upload className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                  <span>
                    {uploadingType === selectedMeta.type ? 'جاري الرفع...' : 'رفع صورة'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="sr-only"
                    disabled={uploadingType === selectedMeta.type}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadSlotImage(selectedMeta.type, f);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>

                <button
                  type="button"
                  disabled={checkingImages || !selectedSlot.imageUrl.trim()}
                  onClick={() => void handleCheckSlotOrAllImages(selectedMeta.type)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/35 bg-white/15 hover:bg-white/25 px-3 py-2 text-xs font-medium text-white disabled:opacity-45 whitespace-nowrap"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                  فحص الصورة
                </button>
              </div>
            </div>

            {selectedCheckResult && (
              <div
                className={`rounded-md px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                  selectedCheckResult.discordAssetReady ||
                  (selectedCheckResult.reachable && !selectedAccount)
                    ? 'bg-white/10 border border-white/30 text-white'
                    : 'bg-amber-500/10 border border-amber-500/25 text-amber-200'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {selectedCheckResult.discordAssetReady ||
                  (selectedCheckResult.reachable && !selectedAccount) ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  {selectedCheckResult.message}
                </span>
              </div>
            )}

            {/* Quick Image Search Gallery for Non-Music Activities */}
            {selectedMeta.type !== 2 && (
              <div className="pt-2.5 border-t border-white/12 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                    بحث سريع عن صورة جاهزة لهذه الحالة (بدون أغاني):
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'gaming', label: 'ألعاب' },
                        { id: 'luxury', label: 'فخمة' },
                        { id: 'anime', label: 'أنمي' },
                        { id: 'discord', label: 'ديسكورد' },
                      ] as Array<{ id: ProfileSearchCategory; label: string }>
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => void handleArtSearch(cat.id)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          artCategory === cat.id && artResults.length > 0
                            ? 'bg-white text-black'
                            : 'bg-[#0A0A0A] border border-white/10 text-zinc-300 hover:text-white'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    aria-label="بحث عن صورة للنشاط"
                    type="search"
                    value={artQuery}
                    onChange={(e) => setArtQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleArtSearch();
                      }
                    }}
                    placeholder="اكتب اسم لعبة، أنمي، ستريم أو ستايل للبحث عن صورتها..."
                    className="flex-1 rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={artSearching}
                    onClick={() => void handleArtSearch()}
                    className="rounded-lg bg-white/8 border border-white/12 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/15 whitespace-nowrap shrink-0"
                  >
                    {artSearching ? 'جاري الجلب...' : 'جلب صور'}
                  </button>
                </div>

                {artResults.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-36 overflow-y-auto pt-1">
                    {artResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() =>
                          updateSlot(selectedMeta.type, {
                            imageUrl: item.avatarUrl,
                            imageText: item.title.slice(0, 64),
                            enabled: selectedSlot.name.trim() ? true : selectedSlot.enabled,
                          })
                        }
                        title={item.title}
                        className={`group relative rounded-lg overflow-hidden border transition-all h-16 bg-[#0A0A0A] ${
                          selectedSlot.imageUrl === item.avatarUrl
                            ? 'border-white ring-2 ring-white/40'
                            : 'border-white/10 hover:border-white/30'
                        }`}
                      >
                        <img
                          src={item.avatarUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Clickable Discord Buttons (All Activity Types) */}
          <div className="rounded-lg bg-black border border-white/12 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                أزرار الروابط القابلة للضغط (متاحة في جميع الحالات)
              </span>
              <span className="text-[11px] text-zinc-400">
                ضع أي رابط وسيظهر كزر قابل للضغط حتى لو تركت نص الزر فارغاً
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-zinc-400 ml-1">تسمية سريعة للزر الأول:</span>
              {['انضم الآن', 'شاهد البث', 'شاهد الآن', 'رابط البطولة', 'حسابي / سيرفري'].map((lbl) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => updateSlot(selectedMeta.type, { button1Label: lbl })}
                  className={`rounded-md px-2 py-1 text-[11px] transition-colors ${
                    selectedSlot.button1Label === lbl
                      ? 'bg-white text-black'
                      : 'bg-[#0A0A0A] border border-white/10 text-zinc-300 hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label
                  htmlFor={`act-${selectedMeta.type}-b1-label`}
                  className="block text-xs text-zinc-400 mb-1"
                >
                  نص الزر الأول
                </label>
                <input
                  id={`act-${selectedMeta.type}-b1-label`}
                  type="text"
                  value={selectedSlot.button1Label}
                  onChange={(e) => updateSlot(selectedMeta.type, { button1Label: e.target.value })}
                  placeholder={getDefaultActivityButtonLabel(selectedMeta.type, 1)}
                  className="w-full rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor={`act-${selectedMeta.type}-b1-url`}
                  className="block text-xs text-zinc-400 mb-1"
                >
                  رابط الزر الأول (URL)
                </label>
                <input
                  id={`act-${selectedMeta.type}-b1-url`}
                  type="url"
                  dir="ltr"
                  value={selectedSlot.button1Url}
                  onChange={(e) => updateSlot(selectedMeta.type, { button1Url: e.target.value })}
                  placeholder="https://..."
                  className="w-full rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none text-left"
                />
              </div>
              <div>
                <label
                  htmlFor={`act-${selectedMeta.type}-b2-label`}
                  className="block text-xs text-zinc-400 mb-1"
                >
                  نص الزر الثاني (اختياري)
                </label>
                <input
                  id={`act-${selectedMeta.type}-b2-label`}
                  type="text"
                  value={selectedSlot.button2Label}
                  onChange={(e) => updateSlot(selectedMeta.type, { button2Label: e.target.value })}
                  placeholder={getDefaultActivityButtonLabel(selectedMeta.type, 2)}
                  className="w-full rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor={`act-${selectedMeta.type}-b2-url`}
                  className="block text-xs text-zinc-400 mb-1"
                >
                  رابط الزر الثاني (URL)
                </label>
                <input
                  id={`act-${selectedMeta.type}-b2-url`}
                  type="url"
                  dir="ltr"
                  value={selectedSlot.button2Url}
                  onChange={(e) => updateSlot(selectedMeta.type, { button2Url: e.target.value })}
                  placeholder="https://..."
                  className="w-full rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none text-left"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Sticky Live Discord Profile Card Preview */}
        <aside className="xl:col-span-4 xl:sticky xl:top-6 rounded-xl bg-[#0A0A0A] border border-white/15 overflow-hidden">
          <div
            className="h-24 w-full relative overflow-hidden"
            style={{ backgroundColor: previewAccent }}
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
                  className="h-20 w-20 rounded-full object-cover border-4 border-[#0A0A0A] bg-black"
                />
                <span
                  className={`absolute bottom-1 left-1 h-4 w-4 rounded-full border-2 border-[#0A0A0A] ${getStatusColorClass(
                    onlineStatus
                  )}`}
                  title={getStatusLabelAr(onlineStatus)}
                />
              </div>

              <span className="text-xs text-zinc-400">
                البطاقة الحية ({currentLocalTime})
              </span>
            </div>

            <div className="space-y-1">
              <h3 className="font-display text-base font-bold text-white truncate">
                {previewName}
              </h3>
              <p className="text-xs text-zinc-400 truncate" dir="ltr">
                @{previewUsername} · {getStatusLabelAr(onlineStatus)}
              </p>
            </div>

            {(customStatusText.trim() || customStatusEmoji.trim()) && (
              <div className="mt-3 rounded-lg bg-black border border-white/15 px-3 py-2 flex items-center gap-2 text-xs text-zinc-100">
                {customStatusEmoji.trim() && (
                  <span className="text-sm shrink-0">{customStatusEmoji.trim()}</span>
                )}
                <span className="truncate">
                  {customStatusText.trim() || 'حالة مخصصة بالرمز التعبيري'}
                </span>
              </div>
            )}

            <div className="mt-3 rounded-lg bg-black/70 border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
              <div className="min-w-0">
                <span className="text-zinc-400 block truncate">
                  {presence.lastBroadcastAt
                    ? `آخر بث: ${new Date(presence.lastBroadcastAt).toLocaleTimeString('ar-EG', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}`
                    : 'جاهز للبث عبر بوابة ديسكورد'}
                </span>
                {presence.lastBroadcastSummary && (
                  <span className="text-white truncate block">
                    {presence.lastBroadcastSummary}
                  </span>
                )}
              </div>
              {onBroadcastPresence && accounts.length > 0 && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleBroadcastNow()}
                  className="rounded-md bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[11px] font-medium text-white whitespace-nowrap shrink-0"
                >
                  إعادة بث الآن
                </button>
              )}
            </div>

            <div className="mt-4 space-y-3 border-t border-white/12 pt-4">
              {previewActivities.length === 0 ? (
                <div className="rounded-lg bg-black border border-white/10 p-4 text-center space-y-1.5 text-xs text-zinc-400">
                  <p>
                    {customStatusText.trim() || customStatusEmoji.trim()
                      ? 'الحالة الشخصية النصية نشطة بمفردها.'
                      : 'لا توجد أنشطة إضافية مفعّلة حالياً.'}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    اختر أي نشاط بالأعلى أو اضغط «حفظ وبث الحالة لديسكورد».
                  </p>
                </div>
              ) : (
                previewActivities.map((rawAct) => {
                  const act = advanceActivityQueueIfNeeded(rawAct, nowMs).item;
                  const meta =
                    SECTION_META.find((m) => m.type === act.activityType) ??
                    SECTION_META[0];
                  const safeImg = sanitizeHttpUrl(act.imageUrl || '');
                  const b1Url = sanitizeHttpUrl(act.button1Url || '');
                  const b2Url = sanitizeHttpUrl(act.button2Url || '');
                  const isBroken = Boolean(safeImg && brokenPreviewUrls[safeImg]);
                  const episode = (act.episodeNumber || '').trim();
                  const rawDetails = act.details.trim();
                  const mergedDetails =
                    act.activityType === 3 && episode
                      ? rawDetails && !rawDetails.includes(episode)
                        ? `${episode} · ${rawDetails}`
                        : rawDetails || episode
                      : rawDetails;

                  const ts = computeActivityTimestamps(act, nowMs, timezone);
                  const mode = act.timerMode ?? 'countup_open';
                  const elapsedSecs = Math.max(0, Math.floor((nowMs - ts.start) / 1000));
                  const limitSecs = getEffectiveDurationSeconds(act) ?? 0;
                  const boundedPct =
                    limitSecs > 0
                      ? Math.min(100, Math.round((elapsedSecs / limitSecs) * 100))
                      : 0;

                  return (
                    <div
                      key={act.activityType}
                      className="rounded-lg bg-black border border-white/12 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-zinc-300">
                        <span className="font-semibold flex items-center gap-1.5">
                          {getTypeIcon(act.activityType)}
                          {meta.actionWordAr}
                        </span>
                        <div className="flex items-center gap-2">
                          {act.activityType === 1 && (
                            <span className="text-purple-400 font-medium">LIVE</span>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleCancelSingleSlot(act.activityType)}
                            className="text-[11px] text-red-300 hover:text-red-200 underline"
                          >
                            إيقاف
                          </button>
                        </div>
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
                            className="h-14 w-14 rounded-lg object-cover border border-white/10 shrink-0 bg-black"
                          />
                        ) : (
                          <div className="h-14 w-14 rounded-lg bg-black border border-white/12 flex items-center justify-center text-zinc-500 shrink-0">
                            <ImageIcon className="h-5 w-5" aria-hidden="true" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-xs font-bold text-white truncate">
                            {act.name}
                          </p>
                          {mergedDetails && (
                            <p className="text-xs text-zinc-300 truncate">{mergedDetails}</p>
                          )}
                          {act.stateText && (
                            <p className="text-xs text-zinc-400 truncate">{act.stateText}</p>
                          )}

                          {/* Live Count-Up Clock Display */}
                          {mode === 'countup_open' && (
                            <p
                              className="text-[11px] font-mono-tabular text-white pt-0.5"
                              dir="ltr"
                            >
                              {formatDuration(elapsedSecs)} elapsed
                            </p>
                          )}
                        </div>
                      </div>

                      {(mode === 'countup_limit' || mode === 'countdown') && limitSecs > 0 && (
                        <div className="space-y-1 pt-0.5">
                          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-white transition-all duration-500"
                              style={{ width: `${boundedPct}%` }}
                            />
                          </div>
                          <div
                            className="flex items-center justify-between text-[11px] font-mono-tabular text-zinc-400"
                            dir="ltr"
                          >
                            <span>
                              {mode === 'countup_limit'
                                ? `${formatDuration(elapsedSecs)} / ${formatDuration(limitSecs)}`
                                : formatDuration(elapsedSecs)}
                            </span>
                            <span>
                              {mode === 'countup_limit'
                                ? 'عد تصاعدي'
                                : `متبقي ${formatDuration(Math.max(0, limitSecs - elapsedSecs))}`}
                            </span>
                          </div>
                        </div>
                      )}

                      {(b1Url || b2Url) && (
                        <div className="space-y-1.5 pt-1">
                          {b1Url && (
                            <a
                              href={b1Url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition-colors"
                            >
                              <span className="truncate">
                                {act.button1Label.trim() ||
                                  getDefaultActivityButtonLabel(act.activityType, 1)}
                              </span>
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </a>
                          )}
                          {b2Url && (
                            <a
                              href={b2Url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition-colors"
                            >
                              <span className="truncate">
                                {act.button2Label.trim() ||
                                  getDefaultActivityButtonLabel(act.activityType, 2)}
                              </span>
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
