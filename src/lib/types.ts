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
  textChannels?: GuildVoiceChannel[];
}

export interface DetectableGame {
  id: string;
  name: string;
  iconUrl?: string | null;
  coverUrl?: string | null;
}

export type ActivityTimerMode = 'countup_open' | 'countup_limit' | 'countdown';

export interface QueueTrackItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre?: string;
  coverUrl: string;
  trackViewUrl?: string;
  durationSeconds: number;
}

export interface QueueEpisodeItem {
  id: string;
  season: number;
  episode: number;
  title: string;
  durationSeconds: number;
  url?: string;
}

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
  seasonNumber?: string;
  showId?: string | null;
  durationMinutes: number | null;
  durationSeconds?: number | null;
  timerMode: ActivityTimerMode;
  autoStopOnTimerEnd: boolean;
  autoAdvanceQueue?: boolean;
  currentQueueIndex?: number;
  episodesQueue?: QueueEpisodeItem[];
  tracksQueue?: QueueTrackItem[];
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
  keepAlive247?: boolean;
  customStatusText?: string;
  customStatusEmoji?: string;
  lastBroadcastAt?: string | null;
  lastBroadcastSummary?: string | null;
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
  genre?: string;
  durationSeconds?: number;
  coverUrl: string;
  trackViewUrl?: string;
}

export interface MediaShowResult {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  url: string;
  durationMinutes?: number | null;
  episodeCount?: number | null;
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

export interface AccountVoiceConfig {
  accountId: string;
  enabled: boolean;
  guildId: string;
  guildName: string;
  channelId: string;
  channelName: string;
  selfMute: boolean;
  selfDeaf: boolean;
  autoReconnect: boolean;
  goLiveEnabled: boolean;
}

export type AccountRole = 'primary' | 'secondary';

export interface ManagedAccountSummary {
  id: string;
  username: string;
  globalName: string;
  avatarUrl: string | null;
  role?: AccountRole;
  gatewayStatus: GatewayStatus;
  guilds: DiscordGuildInfo[];
  quests: DiscordQuest[];
  expiredHiddenCount?: number;
  lastQuestsSyncAt: string | null;
  lastQuestsError: string | null;
  rateLimitedUntil?: string | null;
  safePacingActive?: boolean;
  profile?: DiscordProfileInfo | null;
  profileBackups?: ProfileBackupSummary[];
  voiceConnected: boolean;
  voiceGuildId: string | null;
  voiceGuildName?: string | null;
  voiceChannelId: string | null;
  voiceChannelName?: string | null;
  voiceSelfMute?: boolean;
  voiceSelfDeaf?: boolean;
  voiceGoLiveEnabled?: boolean;
  voiceStreamDurationSeconds?: number;
  voiceWsConnected?: boolean;
  voiceReconnectCount?: number;
  voicePingMs?: number | null;
  voiceLastCloseCode?: number | null;
  voiceLastError?: string | null;
  isStreaming: boolean;
  gatewayConnectedSince?: string | null;
  gatewayPingMs?: number | null;
  gatewayReconnectCount?: number;
  gatewayLastCloseCode?: number | null;
  lastHeartbeatAckAt?: string | null;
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
  gatewayPingMs?: number | null;
  gatewayReconnectCount?: number;
  gatewayConnectedSince?: string | null;
}

export interface WorkspaceSecuritySummary {
  vaultEncrypted: boolean;
  cipherSuite: string;
  savedAccountsCount: number;
  savedBotToken: boolean;
  lastSavedAt: string | null;
  keepAlive247Active: boolean;
}

export interface StatusRotatorItem {
  id: string;
  emoji: string;
  text: string;
}

export interface StatusRotatorConfig {
  enabled: boolean;
  intervalSeconds: number;
  currentIndex: number;
  lastRotatedAt?: string | null;
  items: StatusRotatorItem[];
}

export interface WebhookAlertConfig {
  webhookUrl: string;
  notifyOnQuestComplete: boolean;
  notifyOnNewQuest: boolean;
  notifyOnVoiceDrop: boolean;
  notifyOnReconnect: boolean;
}

export interface AccountRelationshipSummary {
  id: string;
  type: number; // 1=friend, 2=blocked, 3=incoming, 4=outgoing
  username: string;
  globalName: string;
  avatarUrl: string | null;
}

export interface AccountGuildInspectorEntry {
  id: string;
  name: string;
  iconUrl: string | null;
  owner: boolean;
  voiceChannelsCount: number;
  firstVoiceChannelId?: string | null;
  firstVoiceChannelName?: string | null;
}

export interface NitroBoostSlotInfo {
  id: string;
  guildId: string | null;
  cooldownEndsAt: string | null;
}

export interface ScheduledMessageTask {
  id: string;
  accountId: string;
  guildId: string;
  guildName: string;
  channelId: string;
  channelName: string;
  content: string;
  intervalMinutes: number;
  enabled: boolean;
  lastSentAt: string | null;
  sentCount: number;
  lastError?: string | null;
}

export interface DiscordInviteInspection {
  code: string;
  guildId: string | null;
  guildName: string;
  guildIconUrl: string | null;
  guildBannerUrl: string | null;
  guildSplashUrl: string | null;
  description: string | null;
  memberCount: number | null;
  onlineCount: number | null;
  verificationLevel: number | null;
  boostCount: number | null;
  channelName: string | null;
  channelType: number | null;
  inviterUsername: string | null;
  inviterAvatarUrl: string | null;
  expiresAt: string | null;
  vanityUrlCode: string | null;
}

export interface GuildEmojiAsset {
  id: string;
  name: string;
  animated: boolean;
  url: string;
}

export interface GuildStickerAsset {
  id: string;
  name: string;
  formatType: number;
  url: string;
}

export interface GuildAssetsResult {
  guildId: string;
  guildName: string;
  emojis: GuildEmojiAsset[];
  stickers: GuildStickerAsset[];
}

export interface UptimeRuntimeInfo {
  startedAt: string;
  publicOrigin: string | null;
  lastSelfPingAt: string | null;
}

export interface AccountInspectorDetails {
  id: string;
  username: string;
  globalName: string;
  createdAt: string | null;
  accountAgeDays: number | null;
  mfaEnabled: boolean;
  verified: boolean;
  emailMasked: string | null;
  phoneMasked: string | null;
  locale: string | null;
  premiumType: number;
  hypeSquadHouse: 0 | 1 | 2 | 3;
  boostedSlotsCount: number;
  boostSlots?: NitroBoostSlotInfo[];
  guildsCount: number;
  ownedGuildsCount: number;
  guilds: AccountGuildInspectorEntry[];
  relationships: {
    totalFriends: number;
    pendingIncoming: number;
    pendingOutgoing: number;
    blocked: number;
    list: AccountRelationshipSummary[];
  };
}

export interface DiscordDmChannelSummary {
  id: string;
  type: number;
  name: string;
  recipientUsername: string | null;
  recipientAvatarUrl: string | null;
  lastMessageId: string | null;
}

export interface DiscordDmSelfMessage {
  id: string;
  channelId: string;
  content: string;
  timestamp: string;
  hasAttachments: boolean;
}

export interface EmbedStudioPayload {
  targetMode: 'channel' | 'webhook';
  accountId?: string;
  channelId?: string;
  webhookUrl?: string;
  content?: string;
  title?: string;
  description?: string;
  color?: string;
  footerText?: string;
  thumbnailUrl?: string;
  imageUrl?: string;
}

export interface AppEngineState {
  accounts: ManagedAccountSummary[];
  selectedAccountId: string | null;
  primaryAccountId?: string | null;
  bot: BotConnectionSummary;
  voiceConfig: VoiceAnchorConfig;
  accountVoiceConfigs: Record<string, AccountVoiceConfig>;
  voiceSession: VoiceSessionState;
  presence: PresenceConfig;
  statusRotator?: StatusRotatorConfig;
  alertConfig?: WebhookAlertConfig;
  scheduledMessages?: ScheduledMessageTask[];
  uptimeInfo?: UptimeRuntimeInfo;
  safeQuestMode: boolean;
  autoSolveNewQuests: boolean;
  includeDesktopPlayInAutoSolve?: boolean;
  lastAutoQuestScanAt: string | null;
  nextAutoQuestScanAt: string | null;
  security?: WorkspaceSecuritySummary;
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

export interface DiscordUserLookupResult {
  id: string;
  username: string;
  globalName: string;
  discriminator: string;
  bot: boolean;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bannerColor: string | null;
  accentColorHex: string | null;
  createdAtIso: string | null;
  ageDays: number | null;
  badges: string[];
}

export interface QuickWebhookPayload {
  webhookUrl: string;
  content: string;
  username?: string;
  avatarUrl?: string;
}

export interface GuildRoleSummary {
  id: string;
  name: string;
  colorHex: string;
  position: number;
  permissions: string;
  hoist: boolean;
  mentionable: boolean;
}

export interface GuildDeepInspectorResult {
  id: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  bannerUrl: string | null;
  ownerId: string;
  vanityUrlCode: string | null;
  verificationLevel: number;
  premiumTier: number;
  premiumSubscriptionCount: number;
  approximateMemberCount: number | null;
  approximatePresenceCount: number | null;
  features: string[];
  channelsSummary: {
    total: number;
    text: number;
    voice: number;
    stage: number;
    category: number;
    forum: number;
  };
  textChannels: Array<{ id: string; name: string; rateLimitPerUser: number; topic: string | null }>;
  roles: GuildRoleSummary[];
}

export interface ChannelMessageItem {
  id: string;
  authorId: string;
  authorUsername: string;
  authorAvatarUrl: string | null;
  content: string;
  timestamp: string;
  pinned: boolean;
  attachmentsCount: number;
  embedsCount: number;
}

export interface GuildThreadItem {
  id: string;
  name: string;
  parentId: string | null;
  messageCount: number;
  memberCount: number;
  archived: boolean;
  locked: boolean;
  createdTimestamp: string | null;
}

export interface GuildScheduledEventItem {
  id: string;
  name: string;
  description: string | null;
  scheduledStartTime: string;
  scheduledEndTime: string | null;
  status: number;
  entityType: number;
  userCount: number | null;
  location: string | null;
  imageUrl: string | null;
}

export interface GuildSoundboardItem {
  soundId: string;
  name: string;
  volume: number;
  emojiName: string | null;
  available: boolean;
  audioUrl: string;
}

export interface DiscordConnectionItem {
  id: string;
  type: string;
  name: string;
  verified: boolean;
  visibility: number;
  showActivity: boolean;
}

export interface DiscordMutualsResult {
  userId: string;
  username: string;
  globalName: string;
  avatarUrl: string | null;
  bio: string | null;
  mutualGuilds: Array<{ id: string; name: string; nick: string | null }>;
  mutualFriends: Array<{ id: string; username: string; globalName: string; avatarUrl: string | null }>;
}

export interface WebhookInspectionResult {
  id: string;
  name: string;
  avatarUrl: string | null;
  channelId: string | null;
  guildId: string | null;
  type: number;
}

export interface BatchInviteItem {
  input: string;
  code: string | null;
  valid: boolean;
  guildName: string | null;
  memberCount: number | null;
  onlineCount: number | null;
  boostCount: number | null;
  vanityUrlCode: string | null;
  error?: string;
}




