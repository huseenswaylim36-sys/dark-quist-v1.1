export type QuestType =
  | 'PLAY_ON_DESKTOP'
  | 'WATCH_VIDEO'
  | 'WATCH_VIDEO_ON_MOBILE'
  | 'STREAM_ON_DESKTOP'
  | 'PLAY_ACTIVITY'
  | 'ACHIEVEMENT_IN_ACTIVITY'
  | 'ACHIEVEMENT_IN_GAME';

export type QuestStatus = 'available' | 'running' | 'completed';

export type ActivityType = 0 | 1 | 2 | 3 | 5;

export type DiscordOnlineStatus = 'online' | 'idle' | 'dnd' | 'invisible';

export type GatewayStatus = 'disconnected' | 'connecting' | 'ready' | 'error';

export interface DiscordQuest {
  id: string;
  title: string;
  gameTitle: string;
  applicationId: string | null;
  type: QuestType;
  rewardName: string;
  targetSeconds: number;
  progressSeconds: number;
  status: QuestStatus;
  enrolled: boolean;
  completedAt: string | null;
  expiresAt: string;
  coverImage: string;
  gameTileUrl?: string | null;
  rewardIconUrl?: string | null;
  requiresPartnerWatch?: boolean;
  lastError?: string | null;
}

export interface GuildVoiceChannel {
  id: string;
  name: string;
}

export interface DiscordGuildInfo {
  id: string;
  name: string;
  voiceChannels: GuildVoiceChannel[];
}

export interface DetectableGame {
  id: string;
  name: string;
  iconUrl?: string | null;
  coverUrl?: string | null;
}

export type ActivityTimerMode = 'countup_open' | 'countup_limit' | 'countdown';

export interface ActivityItem {
  id: string;
  enabled: boolean;
  activityType: ActivityType;
  name: string;
  details: string;
  stateText: string;
  streamUrl: string;
  imageUrl: string;
  imageText: string;
  button1Label: string;
  button1Url: string;
  button2Label: string;
  button2Url: string;
  applicationId: string | null;
  startedAt: string | null;
  scheduleEnabled: boolean;
  startTime: string; // HH:MM (24h)
  endTime: string;   // HH:MM (24h)
  episodeNumber: string;
  durationMinutes: number | null;
  timerMode: ActivityTimerMode;
  autoStopOnTimerEnd: boolean;
}

export interface ActivityImageCheckResult {
  activityType: ActivityType;
  url: string;
  reachable: boolean;
  contentType: string | null;
  discordAssetReady: boolean;
  resolvedAsset: string | null;
  effectiveAppId: string | null;
  message: string;
}

export type PresenceScheduleMode = 'scheduled' | 'simultaneous';

export interface PresenceConfig {
  active: boolean;
  onlineStatus: DiscordOnlineStatus;
  applyToAllAccounts: boolean;
  scheduleMode: PresenceScheduleMode;
  timezone: string;
  activities: ActivityItem[];
  startedAt: string | null;
}

export interface DiscordBadgeInfo {
  id: string;
  description: string;
  iconUrl: string | null;
  link?: string | null;
}

export interface DiscordAchievementCatalogItem {
  id: string;
  titleAr: string;
  descriptionAr: string;
  iconUrl: string;
  unlocked: boolean;
  category: 'account' | 'nitro' | 'quest' | 'developer' | 'gaming' | 'streaming';
}

export interface DiscordProfileInfo {
  id: string;
  username: string;
  globalName: string;
  bio: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  accentColor: string | null;
  premiumType: number;
  badges: DiscordBadgeInfo[];
  fetchedAt: string;
  profileFetchWarning?: string | null;
}

export interface ProfileBackupSummary {
  id: string;
  accountId: string;
  label: string;
  globalName: string;
  bio: string;
  accentColor: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  canRestoreAvatar: boolean;
  canRestoreBanner: boolean;
  savedAt: string;
}

export interface MusicTrackResult {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  trackViewUrl?: string;
}

export interface MediaShowResult {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  url: string;
}

export type ProfileSearchCategory =
  | 'all'
  | 'luxury'
  | 'gaming'
  | 'anime'
  | 'video'
  | 'discord'
  | 'music';

export interface ProfileIdeaResult {
  id: string;
  title: string;
  subtitle: string;
  avatarUrl: string;
  bannerUrl: string | null;
  sourceUrl: string;
  sourceName?: string;
  category?: 'anime' | 'video' | 'gaming' | 'music' | 'aesthetic' | 'discord';
  isVideoProfile?: boolean;
}

export interface ManagedAccountSummary {
  id: string;
  username: string;
  globalName: string;
  avatarUrl: string | null;
  gatewayStatus: GatewayStatus;
  guilds: DiscordGuildInfo[];
  quests: DiscordQuest[];
  expiredHiddenCount?: number;
  lastQuestsSyncAt: string | null;
  lastQuestsError: string | null;
  rateLimitedUntil?: string | null;
  profile?: DiscordProfileInfo | null;
  profileBackups?: ProfileBackupSummary[];
  voiceConnected: boolean;
  voiceGuildId: string | null;
  voiceChannelId: string | null;
  isStreaming: boolean;
}

export interface VoiceAnchorConfig {
  guildId: string;
  guildName: string;
  channelId: string;
  channelName: string;
  selfMute: boolean;
  selfDeaf: boolean;
  autoReconnect: boolean;
  goLiveEnabled: boolean;
  watcherEnabled: boolean;
  streamQuality: '720p30' | '1080p60';
  watchStreamAccountIds: string[];
}

export interface VoiceSessionState {
  connected: boolean;
  accountInRoom: boolean;
  watcherInRoom: boolean;
  isStreaming: boolean;
  viewerCount: number;
  streamDurationSeconds: number;
  badgeHoursTotal: number;
  badgeTier: number;
  reconnectCount: number;
  lastHeartbeatAt: string | null;
}

export interface AutomationLogEntry {
  id: string;
  timestamp: string;
  source: 'quests' | 'voice' | 'bot' | 'stream' | 'presence' | 'profile';
  message: string;
  level: 'info' | 'success' | 'warning' | 'error';
}

export interface BotConnectionSummary {
  connected: boolean;
  username: string | null;
  gatewayStatus: GatewayStatus;
  guilds: DiscordGuildInfo[];
}

export interface AppEngineState {
  accounts: ManagedAccountSummary[];
  selectedAccountId: string | null;
  bot: BotConnectionSummary;
  voiceConfig: VoiceAnchorConfig;
  voiceSession: VoiceSessionState;
  presence: PresenceConfig;
  safeQuestMode: boolean;
  autoSolveNewQuests: boolean;
  lastAutoQuestScanAt: string | null;
  nextAutoQuestScanAt: string | null;
  logs: AutomationLogEntry[];
}

export interface DiscordOAuthUser {
  id: string;
  username: string;
  globalName: string;
  avatarUrl: string | null;
}

export interface DiscordOAuthStatus {
  connected: boolean;
  configured: boolean;
  user: DiscordOAuthUser | null;
  callbackUrls: string[];
  activeRedirectUri?: string;
}

