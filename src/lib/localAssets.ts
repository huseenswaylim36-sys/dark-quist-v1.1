import streamingBadgeEmblem from '../assets/images/streaming_badge_emblem_1796928688834.jpg';
import questTacticalArena from '../assets/images/quest_tactical_arena_1796928690834.jpg';
import questCosmicOdyssey from '../assets/images/quest_cosmic_odyssey_1796928689648.jpg';
import questFantasyRealms from '../assets/images/quest_fantasy_realms_1796928689412.jpg';
import botWatcherAvatar from '../assets/images/bot_watcher_avatar_1796928688833.jpg';
import profileCinemaAvatar from '../assets/images/profile_cinema_avatar_1796937458250.jpg';
import profileCinemaBanner from '../assets/images/profile_cinema_banner_1796937459228.jpg';
import profileRoninAvatar from '../assets/images/profile_ronin_avatar_1796937457061.jpg';
import profileRoninBanner from '../assets/images/profile_ronin_banner_1796937457292.jpg';
import profileRoyalAvatar from '../assets/images/profile_royal_avatar_1796937458798.jpg';
import profileRoyalBanner from '../assets/images/profile_royal_banner_1796937458194.jpg';

const LOCAL_IMAGE_MAP: Record<string, string> = {
  '/src/assets/images/streaming_badge_emblem_1796928688834.jpg': streamingBadgeEmblem,
  '/src/assets/images/quest_tactical_arena_1796928690834.jpg': questTacticalArena,
  '/src/assets/images/quest_cosmic_odyssey_1796928689648.jpg': questCosmicOdyssey,
  '/src/assets/images/quest_fantasy_realms_1796928689412.jpg': questFantasyRealms,
  '/src/assets/images/bot_watcher_avatar_1796928688833.jpg': botWatcherAvatar,
  '/src/assets/images/profile_cinema_avatar_1796937458250.jpg': profileCinemaAvatar,
  '/src/assets/images/profile_cinema_banner_1796937459228.jpg': profileCinemaBanner,
  '/src/assets/images/profile_ronin_avatar_1796937457061.jpg': profileRoninAvatar,
  '/src/assets/images/profile_ronin_banner_1796937457292.jpg': profileRoninBanner,
  '/src/assets/images/profile_royal_avatar_1796937458798.jpg': profileRoyalAvatar,
  '/src/assets/images/profile_royal_banner_1796937458194.jpg': profileRoyalBanner,
};

export const FALLBACK_QUEST_COVER = questTacticalArena;
export const STREAMING_BADGE_EMBLEM = streamingBadgeEmblem;

export function resolveLocalAssetUrl(url: string | null | undefined): string {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return '';
  return LOCAL_IMAGE_MAP[trimmed] ?? trimmed;
}

export function getPresetFallbackAvatar(category?: string): string {
  if (category === 'luxury') return profileRoyalAvatar;
  if (category === 'video' || category === 'music') return profileCinemaAvatar;
  return profileRoninAvatar;
}

export function getPresetFallbackBanner(category?: string): string {
  if (category === 'luxury') return profileRoyalBanner;
  if (category === 'video' || category === 'music') return profileCinemaBanner;
  return profileRoninBanner;
}
