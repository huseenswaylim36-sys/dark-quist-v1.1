import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  Check,
  Code2,
  Copy,
  Download,
  FileText,
  Gauge,
  Palette,
  Send,
  Shield,
  Sparkles,
  Split,
  Terminal,
  UserSearch,
  Webhook,
} from 'lucide-react';
import {
  ANSI_BG_COLORS,
  ANSI_FG_COLORS,
  DISCORD_PERMISSIONS_CATALOG,
  DISCORD_SERVER_TEMPLATES,
  DISCORD_SLOWMODE_PRESETS,
  buildAnsiCodeBlock,
  buildBotInviteUrl,
  buildDiscordSyntax,
  computeDiscordPermissionsBitfield,
  decodeDiscordPermissionsBitfield,
  discordColorIntToHex,
  evaluateServerBoostTier,
  hexToDiscordColorInt,
  hexToRgbString,
  inspectDiscordSnowflake,
  resolveAnnouncementVariables,
  splitDiscordMessage,
  type DiscordPermissionCategory,
  type DiscordSyntaxKind,
} from '../../lib/discordTools';
import type { DiscordUserLookupResult, ManagedAccountSummary } from '../../lib/types';

interface DiscordPowerSuiteProps {
  selectedAccount: ManagedAccountSummary | null;
  authorizedFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

type PowerToolTab =
  | 'lookup'
  | 'permissions'
  | 'ansi'
  | 'webhook'
  | 'colors'
  | 'syntax'
  | 'splitter'
  | 'boosts'
  | 'templates'
  | 'slowmode';

const POWER_TOOLS_MENU: Array<{
  id: PowerToolTab;
  label: string;
  badge: string;
  icon: React.ReactNode;
}> = [
  { id: 'lookup', label: 'فحص المستخدم و Snowflake', badge: 'ID', icon: <UserSearch className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'permissions', label: 'حاسبة الصلاحيات ودعوة البوت', badge: 'Bitfield', icon: <Shield className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'ansi', label: 'النصوص الملونة ANSI', badge: 'Colors', icon: <Terminal className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'webhook', label: 'ويبهوك بهوية مخصصة', badge: 'Sender', icon: <Webhook className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'colors', label: 'محول ألوان الرتب', badge: 'Hex/Int', icon: <Palette className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'syntax', label: 'منشئ المنشن والتنسيقات', badge: 'Syntax', icon: <Code2 className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'splitter', label: 'مقسم الرسائل الطويلة', badge: '2000ch', icon: <Split className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'boosts', label: 'حاسبة مستويات البوست', badge: 'Tier 1-3', icon: <Award className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'templates', label: 'قوالب السيرفر الجاهزة', badge: 'Ready', icon: <FileText className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'slowmode', label: 'مخطط التباطؤ والحدود', badge: 'Limits', icon: <Gauge className="h-3.5 w-3.5" aria-hidden="true" /> },
];

export const DiscordPowerSuite: React.FC<DiscordPowerSuiteProps> = ({
  selectedAccount,
  authorizedFetch,
}) => {
  const [activeTool, setActiveTool] = useState<PowerToolTab>('lookup');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  // 1. User Lookup & Snowflake State
  const [lookupIdInput, setLookupIdInput] = useState(selectedAccount?.id ?? '80351110224678912');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupErr, setLookupErr] = useState<string | null>(null);
  const [lookupUser, setLookupUser] = useState<DiscordUserLookupResult | null>(null);
  const snowflakeDetails = useMemo(
    () => inspectDiscordSnowflake(lookupIdInput),
    [lookupIdInput]
  );

  const handleFetchDiscordUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupErr(null);
    setLookupBusy(true);
    try {
      const qs = new URLSearchParams({ userId: lookupIdInput.trim() });
      if (selectedAccount?.id) qs.set('accountId', selectedAccount.id);
      const res = await authorizedFetch(`/api/tools/user-lookup?${qs.toString()}`);
      const data = (await res.json()) as { user?: DiscordUserLookupResult; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error ?? 'تعذر فحص هذا المعرّف.');
      }
      setLookupUser(data.user);
    } catch (err) {
      setLookupErr(err instanceof Error ? err.message : 'تعذر فحص هذا المعرّف.');
      setLookupUser(null);
    } finally {
      setLookupBusy(false);
    }
  };

  // 2. Permissions Bitfield & Bot Invite State
  const [selectedPermKeys, setSelectedPermKeys] = useState<string[]>([
    'VIEW_CHANNEL',
    'SEND_MESSAGES',
    'EMBED_LINKS',
    'READ_MESSAGE_HISTORY',
  ]);
  const [botClientId, setBotClientId] = useState('');
  const [botGuildId, setBotGuildId] = useState('');
  const [includeSlash, setIncludeSlash] = useState(true);
  const [manualBitfield, setManualBitfield] = useState('');
  const bitfieldValue = useMemo(
    () => computeDiscordPermissionsBitfield(selectedPermKeys),
    [selectedPermKeys]
  );
  const botInviteUrl = useMemo(
    () =>
      buildBotInviteUrl({
        clientId: botClientId,
        permissionsBitfield: bitfieldValue,
        guildId: botGuildId,
        includeSlashCommands: includeSlash,
      }),
    [botClientId, bitfieldValue, botGuildId, includeSlash]
  );

  // 3. ANSI Colored Text State
  const [ansiText, setAnsiText] = useState('تنبيه إداري: السيرفر يعمل بكفاءة 24/7 على Damnit');
  const [ansiFg, setAnsiFg] = useState(32);
  const [ansiBg, setAnsiBg] = useState(40);
  const [ansiBold, setAnsiBold] = useState(true);
  const [ansiUnderline, setAnsiUnderline] = useState(false);
  const ansiCodeBlock = useMemo(
    () =>
      buildAnsiCodeBlock({
        text: ansiText,
        fg: ansiFg,
        bg: ansiBg,
        bold: ansiBold,
        underline: ansiUnderline,
      }),
    [ansiText, ansiFg, ansiBg, ansiBold, ansiUnderline]
  );

  // 4. Custom Webhook Sender State
  const [whUrl, setWhUrl] = useState('');
  const [whUsername, setWhUsername] = useState('Damnit Announcer');
  const [whAvatarUrl, setWhAvatarUrl] = useState('');
  const [whContent, setWhContent] = useState('');
  const [whBusy, setWhBusy] = useState(false);
  const [whFeedback, setWhFeedback] = useState<string | null>(null);
  const [whError, setWhError] = useState<string | null>(null);

  const handleSendQuickWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setWhBusy(true);
    setWhFeedback(null);
    setWhError(null);
    try {
      const res = await authorizedFetch('/api/tools/webhook-quick', {
        method: 'POST',
        body: JSON.stringify({
          webhookUrl: whUrl.trim(),
          username: whUsername.trim() || undefined,
          avatarUrl: whAvatarUrl.trim() || undefined,
          content: whContent.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر إرسال الرسالة عبر Webhook.');
      }
      setWhFeedback('تم إرسال الرسالة بالهوية المخصصة بنجاح!');
    } catch (err) {
      setWhError(err instanceof Error ? err.message : 'تعذر إرسال الرسالة.');
    } finally {
      setWhBusy(false);
    }
  };

  // 5. Color Converter State
  const [hexColor, setHexColor] = useState('#FFFFFF');
  const discordColorInt = useMemo(() => hexToDiscordColorInt(hexColor) ?? 16777215, [hexColor]);
  const rgbColor = useMemo(() => hexToRgbString(hexColor) ?? 'rgb(255, 255, 255)', [hexColor]);

  // 6. Syntax Builder State
  const [syntaxKind, setSyntaxKind] = useState<DiscordSyntaxKind>('user');
  const [syntaxPrimary, setSyntaxPrimary] = useState('123456789012345678');
  const [syntaxSecondary, setSyntaxSecondary] = useState('rank');
  const generatedSyntax = useMemo(
    () => buildDiscordSyntax({ kind: syntaxKind, primary: syntaxPrimary, secondary: syntaxSecondary }),
    [syntaxKind, syntaxPrimary, syntaxSecondary]
  );

  // 7. Long Message Splitter State
  const [splitterInput, setSplitterInput] = useState('');
  const [splitterLimit, setSplitterLimit] = useState<2000 | 4000>(2000);
  const splitParts = useMemo(
    () => splitDiscordMessage(splitterInput, splitterLimit),
    [splitterInput, splitterLimit]
  );

  // 8. Boost Tier Calculator State
  const [boostCountInput, setBoostCountInput] = useState(7);
  const boostEval = useMemo(() => evaluateServerBoostTier(boostCountInput), [boostCountInput]);

  // 9. Templates State (with Dynamic Variables + Live Channel Send)
  const [selectedTemplateId, setSelectedTemplateId] = useState(DISCORD_SERVER_TEMPLATES[0].id);
  const [tplUserVar, setTplUserVar] = useState('@Everyone');
  const [tplServerVar, setTplServerVar] = useState(
    selectedAccount?.guilds[0]?.name ?? 'Damnit Community'
  );
  const [tplChannelId, setTplChannelId] = useState('');
  const [tplBusy, setTplBusy] = useState(false);
  const [tplFeedback, setTplFeedback] = useState<string | null>(null);
  const activeTemplate =
    DISCORD_SERVER_TEMPLATES.find((t) => t.id === selectedTemplateId) ??
    DISCORD_SERVER_TEMPLATES[0];
  const resolvedTemplateContent = useMemo(
    () =>
      resolveAnnouncementVariables(activeTemplate.content, {
        user: tplUserVar,
        server: tplServerVar,
      }),
    [activeTemplate.content, tplUserVar, tplServerVar]
  );

  const handleSendTemplateToChannel = async () => {
    if (!selectedAccount || !tplChannelId.trim()) return;
    setTplBusy(true);
    setTplFeedback(null);
    try {
      const res = await authorizedFetch('/api/tools/channel-send-quick', {
        method: 'POST',
        body: JSON.stringify({
          accountId: selectedAccount.id,
          channelId: tplChannelId.trim(),
          content: resolvedTemplateContent,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر إرسال القالب.');
      setTplFeedback('تم نشر القالب مباشرة في القناة بنجاح!');
    } catch (err) {
      setTplFeedback(err instanceof Error ? err.message : 'تعذر نشر القالب.');
    } finally {
      setTplBusy(false);
    }
  };

  // 10. Slowmode Live Updater State
  const [selectedSlowmodeSec, setSelectedSlowmodeSec] = useState(30);
  const [slowmodeChannelId, setSlowmodeChannelId] = useState('');
  const [slowmodeBusy, setSlowmodeBusy] = useState(false);
  const [slowmodeFeedback, setSlowmodeFeedback] = useState<string | null>(null);

  const handleApplyChannelSlowmode = async () => {
    if (!selectedAccount || !slowmodeChannelId.trim()) return;
    setSlowmodeBusy(true);
    setSlowmodeFeedback(null);
    try {
      const res = await authorizedFetch('/api/tools/channel-slowmode', {
        method: 'POST',
        body: JSON.stringify({
          accountId: selectedAccount.id,
          channelId: slowmodeChannelId.trim(),
          seconds: selectedSlowmodeSec,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; seconds?: number; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر تطبيق التباطؤ على القناة.');
      setSlowmodeFeedback(`تم ضبط تباطؤ القناة فعلياً على ${data.seconds ?? selectedSlowmodeSec} ثانية.`);
    } catch (err) {
      setSlowmodeFeedback(err instanceof Error ? err.message : 'تعذر تعديل التباطؤ.');
    } finally {
      setSlowmodeBusy(false);
    }
  };

  const togglePermission = (key: string) => {
    setSelectedPermKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const applyManualBitfield = () => {
    const decoded = decodeDiscordPermissionsBitfield(manualBitfield);
    if (decoded.length > 0 || manualBitfield.trim() === '0') {
      setSelectedPermKeys(decoded);
    }
  };

  const permCategories: Array<{ id: DiscordPermissionCategory; title: string }> = [
    { id: 'general', title: 'إدارة السيرفر' },
    { id: 'text', title: 'النصوص والرسائل' },
    { id: 'voice', title: 'الرومات الصوتية' },
    { id: 'moderation', title: 'الإشراف والعقوبات' },
  ];

  const activeAnsiFgCss =
    ANSI_FG_COLORS.find((c) => c.code === ansiFg)?.previewCss ?? '#ffffff';
  const activeAnsiBgCss =
    ANSI_BG_COLORS.find((c) => c.code === ansiBg)?.previewCss ?? 'transparent';

  return (
    <div className="space-y-6" data-testid="discord-power-suite">
      {/* Tool Selector Navigation */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />
              مجموعة أدوات ديسكورد المتقدمة (10 أدوات احترافية جديدة)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              أدوات فورية لفحص الحسابات، حساب الصلاحيات، تصميم النصوص الملونة، إرسال الويبهوك، وإعداد السيرفر.
            </p>
          </div>
          <span className="text-[11px] font-mono text-zinc-300" dir="ltr">
            10 UTILITIES READY
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 pt-2 border-t border-white/10">
          {POWER_TOOLS_MENU.map((item) => {
            const active = activeTool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`power-tool-tab-${item.id}`}
                onClick={() => setActiveTool(item.id)}
                className={`relative flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-right text-xs font-semibold transition-colors overflow-hidden ${
                  active
                    ? 'text-black'
                    : 'bg-black border border-white/12 text-zinc-300 hover:text-white hover:border-white/28'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="powerSuiteTabBg"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5 min-w-0 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                <span
                  dir="ltr"
                  className={`relative z-10 text-[10px] font-mono shrink-0 ${
                    active ? 'text-zinc-700' : 'text-zinc-500'
                  }`}
                >
                  {item.badge}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Tool Canvas */}
      <AnimatePresence mode="wait">
        <motion.section
          key={activeTool}
          initial={{ opacity: 0, y: 8, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.99 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-xl bg-[#0A0A0A] border border-white/12 p-5 sm:p-6 space-y-5"
        >
          {/* TOOL 1: User ID Lookup & Snowflake Anatomy */}
          {activeTool === 'lookup' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                <div>
                  <h4 className="font-display text-sm font-bold text-white">
                    فاحص معرّف المستخدم (User ID) وتشريح Snowflake
                  </h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    اعرف تاريخ إنشاء أي حساب أو سيرفر أو رسالة فوراً، واجلب الأفاتار والبانر بجودة HD عند ربط حسابك.
                  </p>
                </div>
              </div>

              <form onSubmit={handleFetchDiscordUser} className="flex flex-wrap gap-2.5">
                <input
                  type="text"
                  dir="ltr"
                  value={lookupIdInput}
                  onChange={(e) => setLookupIdInput(e.target.value)}
                  placeholder="أدخل أي Discord Snowflake ID (مثال: 80351110224678912)"
                  className="flex-1 min-w-[220px] rounded-lg bg-black border border-white/15 px-3.5 py-2.5 text-xs font-mono text-white placeholder:text-zinc-500 focus:border-white focus:outline-none text-left"
                />
                <button
                  type="submit"
                  disabled={lookupBusy || !snowflakeDetails}
                  data-testid="lookup-user-btn"
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-50 whitespace-nowrap"
                >
                  <UserSearch className="h-3.5 w-3.5" aria-hidden="true" />
                  {lookupBusy ? 'جاري الفحص...' : 'جلب بيانات المستخدم من ديسكورد'}
                </button>
              </form>

              {snowflakeDetails ? (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="rounded-lg bg-black border border-white/10 p-3">
                    <span className="text-[11px] text-zinc-400 block">تاريخ الإنشاء</span>
                    <span className="text-xs font-bold text-white mt-1 block font-mono-tabular" dir="ltr">
                      {new Date(snowflakeDetails.createdAtIso).toLocaleDateString('en-CA')}
                    </span>
                  </div>
                  <div className="rounded-lg bg-black border border-white/10 p-3">
                    <span className="text-[11px] text-zinc-400 block">العمر</span>
                    <span className="text-xs font-bold text-white mt-1 block font-mono-tabular">
                      {snowflakeDetails.ageDays.toLocaleString('en-US')} يوم
                    </span>
                  </div>
                  <div className="rounded-lg bg-black border border-white/10 p-3">
                    <span className="text-[11px] text-zinc-400 block">Worker ID</span>
                    <span className="text-xs font-bold text-white mt-1 block font-mono-tabular" dir="ltr">
                      #{snowflakeDetails.workerId}
                    </span>
                  </div>
                  <div className="rounded-lg bg-black border border-white/10 p-3">
                    <span className="text-[11px] text-zinc-400 block">Process ID</span>
                    <span className="text-xs font-bold text-white mt-1 block font-mono-tabular" dir="ltr">
                      #{snowflakeDetails.processId}
                    </span>
                  </div>
                  <div className="rounded-lg bg-black border border-white/10 p-3">
                    <span className="text-[11px] text-zinc-400 block">Increment</span>
                    <span className="text-xs font-bold text-white mt-1 block font-mono-tabular" dir="ltr">
                      {snowflakeDetails.increment}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-amber-300">
                  أدخل رقم Snowflake صحيح من 17 إلى 20 خانة لتحليله.
                </p>
              )}

              {lookupErr && (
                <p role="alert" className="text-xs font-medium text-red-400">
                  {lookupErr}
                </p>
              )}

              {lookupUser && (
                <div className="rounded-xl bg-black border border-white/15 overflow-hidden">
                  {lookupUser.bannerUrl ? (
                    <img
                      src={lookupUser.bannerUrl}
                      alt={lookupUser.username}
                      referrerPolicy="no-referrer"
                      className="w-full h-36 object-cover border-b border-white/10"
                    />
                  ) : (
                    <div
                      className="w-full h-20 border-b border-white/10"
                      style={{
                        backgroundColor:
                          lookupUser.bannerColor || lookupUser.accentColorHex || '#18181b',
                      }}
                    />
                  )}
                  <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <img
                        src={lookupUser.avatarUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                        alt={lookupUser.username}
                        referrerPolicy="no-referrer"
                        className="h-16 w-16 rounded-full object-cover border border-white/25 bg-black shrink-0"
                      />
                      <div>
                        <p className="text-sm font-bold text-white">
                          {lookupUser.globalName}
                          {lookupUser.bot && (
                            <span className="mr-2 text-[10px] font-mono text-zinc-300">BOT</span>
                          )}
                        </p>
                        <p className="text-xs text-zinc-400 font-mono" dir="ltr">
                          @{lookupUser.username} · {lookupUser.id}
                        </p>
                        {lookupUser.badges.length > 0 && (
                          <p className="text-[11px] text-zinc-200 mt-1">
                            الشارات: {lookupUser.badges.join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {lookupUser.avatarUrl && (
                        <a
                          href={lookupUser.avatarUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/8 px-3 py-2 text-xs font-semibold text-white hover:bg-white/15"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          الأفاتار HD
                        </a>
                      )}
                      {lookupUser.bannerUrl && (
                        <a
                          href={lookupUser.bannerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/8 px-3 py-2 text-xs font-semibold text-white hover:bg-white/15"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          البانر HD
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TOOL 2: Permissions Bitfield & Bot Invite Generator */}
          {activeTool === 'permissions' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <h4 className="font-display text-sm font-bold text-white">
                    حاسبة صلاحيات ديسكورد (Bitfield) ومولّد روابط دعوة البوت
                  </h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    حدد صلاحيات البوت أو فك شفرة أي رقم Permissions Bitfield وأنشئ رابط OAuth2 جاهزاً.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-black border border-white/25 px-3 py-1.5 text-xs font-mono text-white" dir="ltr">
                    Bitfield: {bitfieldValue}
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyValue('bitfield', bitfieldValue)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-black hover:bg-zinc-200"
                  >
                    {copiedKey === 'bitfield' ? <Check className="h-3.5 w-3.5 text-black" /> : <Copy className="h-3.5 w-3.5" />}
                    نسخ الرقم
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {permCategories.map((cat) => (
                  <div key={cat.id} className="rounded-xl bg-black border border-white/12 p-3.5 space-y-2.5">
                    <p className="text-xs font-bold text-white border-b border-white/10 pb-2">{cat.title}</p>
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {DISCORD_PERMISSIONS_CATALOG.filter((p) => p.category === cat.id).map((perm) => {
                        const checked = selectedPermKeys.includes(perm.key);
                        return (
                          <label
                            key={perm.key}
                            className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer hover:text-white py-0.5"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePermission(perm.key)}
                              className="h-3.5 w-3.5 accent-white shrink-0"
                            />
                            <span className="truncate">{perm.labelAr}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-white/10 items-end">
                <div className="lg:col-span-4 space-y-1.5">
                  <label htmlFor="decode-bitfield" className="block text-xs font-medium text-zinc-300">
                    فك رقم صلاحيات جاهز (Bitfield Decoder)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="decode-bitfield"
                      type="text"
                      dir="ltr"
                      value={manualBitfield}
                      onChange={(e) => setManualBitfield(e.target.value)}
                      placeholder="مثال: 8 أو 2147483647"
                      className="flex-1 rounded-lg bg-black border border-white/15 px-3 py-2 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={applyManualBitfield}
                      className="rounded-lg border border-white/20 bg-white/8 px-3 py-2 text-xs font-semibold text-white hover:bg-white/15"
                    >
                      تطبيق
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-4 space-y-1.5">
                  <label htmlFor="bot-client-id" className="block text-xs font-medium text-zinc-300">
                    Client ID للبوت (لتوليد رابط الدعوة)
                  </label>
                  <input
                    id="bot-client-id"
                    type="text"
                    dir="ltr"
                    value={botClientId}
                    onChange={(e) => setBotClientId(e.target.value)}
                    placeholder="Application / Client ID"
                    className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
                  />
                </div>

                <div className="lg:col-span-4 space-y-1.5">
                  <label htmlFor="bot-guild-id" className="block text-xs font-medium text-zinc-300">
                    تثبيت سيرفر محدد (اختياري)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="bot-guild-id"
                      type="text"
                      dir="ltr"
                      value={botGuildId}
                      onChange={(e) => setBotGuildId(e.target.value)}
                      placeholder="Guild ID"
                      className="flex-1 rounded-lg bg-black border border-white/15 px-3 py-2 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
                    />
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 whitespace-nowrap cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeSlash}
                        onChange={(e) => setIncludeSlash(e.target.checked)}
                        className="accent-white"
                      />
                      Slash
                    </label>
                  </div>
                </div>
              </div>

              {botInviteUrl && (
                <div className="rounded-lg bg-black border border-white/25 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <code dir="ltr" className="text-xs font-mono text-zinc-200 break-all">
                    {botInviteUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyValue('bot-invite', botInviteUrl)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-black hover:bg-zinc-200 shrink-0"
                  >
                    {copiedKey === 'bot-invite' ? <Check className="h-3.5 w-3.5 text-black" /> : <Copy className="h-3.5 w-3.5" />}
                    نسخ رابط الدعوة
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TOOL 3: ANSI Colored Text Studio */}
          {activeTool === 'ansi' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <h4 className="font-display text-sm font-bold text-white">
                    صانع النصوص الملونة في ديسكورد (ANSI Codeblock)
                  </h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    اكتب رسائل ملونة بخلفية وخط عريض تظهر بألوان حقيقية داخل تطبيق ديسكورد الرسمي.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyValue('ansi-block', ansiCodeBlock)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200"
                >
                  {copiedKey === 'ansi-block' ? <Check className="h-3.5 w-3.5 text-black" /> : <Copy className="h-3.5 w-3.5" />}
                  نسخ كود ANSI الجاهز
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 space-y-4">
                  <textarea
                    rows={3}
                    value={ansiText}
                    onChange={(e) => setAnsiText(e.target.value)}
                    placeholder="اكتب النص المراد تلوينه هنا..."
                    className="w-full rounded-lg bg-black border border-white/15 p-3 text-xs text-white focus:border-white focus:outline-none"
                  />

                  <div className="space-y-2">
                    <span className="text-xs font-medium text-zinc-300 block">لون النص</span>
                    <div className="flex flex-wrap gap-2">
                      {ANSI_FG_COLORS.map((fg) => (
                        <button
                          key={fg.code}
                          type="button"
                          onClick={() => setAnsiFg(fg.code)}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs border transition-colors ${
                            ansiFg === fg.code
                              ? 'border-white bg-white/15 text-white font-bold'
                              : 'border-white/12 bg-black text-zinc-300 hover:text-white'
                          }`}
                        >
                          <span
                            className="h-3 w-3 rounded-sm border border-white/25"
                            style={{ backgroundColor: fg.previewCss }}
                          />
                          {fg.labelAr}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-medium text-zinc-300 block">لون الخلفية والتنسيق</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {ANSI_BG_COLORS.map((bg) => (
                        <button
                          key={bg.code}
                          type="button"
                          onClick={() => setAnsiBg(bg.code)}
                          className={`rounded-lg px-2.5 py-1.5 text-xs border transition-colors ${
                            ansiBg === bg.code
                              ? 'border-white bg-white/15 text-white font-bold'
                              : 'border-white/12 bg-black text-zinc-300 hover:text-white'
                          }`}
                        >
                          {bg.labelAr}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setAnsiBold((v) => !v)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs border font-bold ${
                          ansiBold ? 'border-white bg-white text-black' : 'border-white/12 bg-black text-zinc-400'
                        }`}
                      >
                        عريض (Bold)
                      </button>
                      <button
                        type="button"
                        onClick={() => setAnsiUnderline((v) => !v)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs border underline ${
                          ansiUnderline ? 'border-white bg-white text-black font-bold' : 'border-white/12 bg-black text-zinc-400'
                        }`}
                      >
                        تحته خط
                      </button>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 rounded-xl bg-[#111214] border border-white/12 p-4 space-y-3">
                  <p className="text-[11px] font-semibold text-zinc-400">معاينة داخل ديسكورد</p>
                  <div className="rounded-lg bg-[#2b2d31] border border-white/10 p-4 font-mono text-xs min-h-[110px]">
                    <span
                      style={{
                        color: activeAnsiFgCss,
                        backgroundColor: activeAnsiBgCss,
                        fontWeight: ansiBold ? 700 : 400,
                        textDecoration: ansiUnderline ? 'underline' : 'none',
                        padding: ansiBg !== 0 ? '2px 6px' : undefined,
                        borderRadius: '4px',
                      }}
                    >
                      {ansiText || 'معاينة النص الملون'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TOOL 4: Quick Custom Webhook Sender */}
          {activeTool === 'webhook' && (
            <form onSubmit={handleSendQuickWebhook} className="space-y-4">
              <div className="pb-3 border-b border-white/10">
                <h4 className="font-display text-sm font-bold text-white">
                  مرسل Webhook بهوية مخصصة (اسم وأفاتار فوري)
                </h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  أرسل إعلانات أو رسائل سريعة لأي قناة عبر Webhook مع تغيير اسم المرسل وصورته لحظياً.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="qwh-url" className="block text-xs font-medium text-zinc-300 mb-1">
                    رابط Discord Webhook
                  </label>
                  <input
                    id="qwh-url"
                    type="url"
                    dir="ltr"
                    value={whUrl}
                    onChange={(e) => setWhUrl(e.target.value)}
                    placeholder="https://discord.com/api/webhooks/..."
                    className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white text-left focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="qwh-name" className="block text-xs font-medium text-zinc-300 mb-1">
                    الاسم الظاهر للمرسل
                  </label>
                  <input
                    id="qwh-name"
                    type="text"
                    value={whUsername}
                    onChange={(e) => setWhUsername(e.target.value)}
                    placeholder="مثال: إدارة السيرفر"
                    className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="qwh-avatar" className="block text-xs font-medium text-zinc-300 mb-1">
                    رابط الصورة (HTTPS اختياري)
                  </label>
                  <input
                    id="qwh-avatar"
                    type="url"
                    dir="ltr"
                    value={whAvatarUrl}
                    onChange={(e) => setWhAvatarUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white text-left focus:border-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="qwh-msg" className="block text-xs font-medium text-zinc-300 mb-1">
                  محتوى الرسالة
                </label>
                <textarea
                  id="qwh-msg"
                  rows={4}
                  value={whContent}
                  onChange={(e) => setWhContent(e.target.value)}
                  placeholder="اكتب الرسالة هنا..."
                  className="w-full rounded-lg bg-black border border-white/15 p-3 text-xs text-white focus:border-white focus:outline-none"
                />
              </div>

              {whError && <p role="alert" className="text-xs text-red-400">{whError}</p>}
              {whFeedback && <p role="status" className="text-xs text-white font-semibold">{whFeedback}</p>}

              <button
                type="submit"
                disabled={whBusy}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {whBusy ? 'جاري الإرسال...' : 'إرسال عبر Webhook الآن'}
              </button>
            </form>
          )}

          {/* TOOL 5: Role & Accent Color Converter */}
          {activeTool === 'colors' && (
            <div className="space-y-5">
              <div className="pb-3 border-b border-white/10">
                <h4 className="font-display text-sm font-bold text-white">
                  محول ألوان الرتب والبروفايل (Hex ↔ Integer ↔ RGB)
                </h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  عاين لون الرتبة على خلفية ديسكورد الداكنة وانسخ القيمة الرقمية المستخدمة في البوتات والـ API.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                <div className="md:col-span-6 space-y-4">
                  <div className="flex items-center gap-3">
                    <input
                      type="color"
                      aria-label="اختيار لون الرتبة"
                      value={/^#[0-9a-fA-F]{6}$/.test(hexColor) ? hexColor : '#FFFFFF'}
                      onChange={(e) => setHexColor(e.target.value.toUpperCase())}
                      className="h-12 w-14 rounded-lg border border-white/20 bg-black cursor-pointer"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={hexColor}
                      onChange={(e) => setHexColor(e.target.value)}
                      className="flex-1 rounded-lg bg-black border border-white/15 px-3 py-2.5 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => void copyValue('c-hex', discordColorIntToHex(discordColorInt))}
                      className="rounded-lg bg-black border border-white/12 p-3 text-right hover:border-white/30"
                    >
                      <span className="text-[10px] text-zinc-400 block">Hex Code</span>
                      <span className="text-xs font-mono text-white mt-1 block" dir="ltr">
                        {copiedKey === 'c-hex' ? 'تم النسخ!' : discordColorIntToHex(discordColorInt)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyValue('c-int', String(discordColorInt))}
                      className="rounded-lg bg-black border border-white/12 p-3 text-right hover:border-white/30"
                    >
                      <span className="text-[10px] text-zinc-400 block">Discord Decimal</span>
                      <span className="text-xs font-mono text-zinc-200 mt-1 block" dir="ltr">
                        {copiedKey === 'c-int' ? 'تم النسخ!' : discordColorInt}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyValue('c-rgb', rgbColor)}
                      className="rounded-lg bg-black border border-white/12 p-3 text-right hover:border-white/30"
                    >
                      <span className="text-[10px] text-zinc-400 block">RGB</span>
                      <span className="text-xs font-mono text-white mt-1 block" dir="ltr">
                        {copiedKey === 'c-rgb' ? 'تم النسخ!' : rgbColor}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="md:col-span-6 rounded-xl bg-[#313338] border border-white/12 p-5 space-y-3">
                  <span className="text-[11px] text-zinc-300 block">معاينة اسم العضو والرتبة داخل الدردشة</span>
                  <div className="flex items-center gap-3">
                    <img
                      src="/assets/aistudio/damnit_avatar_3_4048e908.gif"
                      alt="معاينة"
                      className="h-10 w-10 rounded-full object-cover"
                    />
                    <div>
                      <p
                        className="text-sm font-bold"
                        style={{ color: discordColorIntToHex(discordColorInt) }}
                      >
                        {selectedAccount?.globalName || 'Member Name'}
                      </p>
                      <p className="text-xs text-zinc-200">
                        مرحباً بالجميع! هذا شكل اللون على ثيم ديسكورد الداكن.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TOOL 6: Mention, Emoji & Syntax Builder */}
          {activeTool === 'syntax' && (
            <div className="space-y-4">
              <div className="pb-3 border-b border-white/10">
                <h4 className="font-display text-sm font-bold text-white">
                  منشئ أكواد المنشن والإيموجي والتنسيقات المخفية
                </h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  ولّد صيغ منشن المستخدم، الرتبة، القناة، أمر السلاش، الإيموجي المتحرك، أو النص المخفي فوراً.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { kind: 'user' as const, label: 'منشن عضو' },
                  { kind: 'role' as const, label: 'منشن رتبة' },
                  { kind: 'channel' as const, label: 'ربط قناة #' },
                  { kind: 'slash' as const, label: 'أمر سلاش /' },
                  { kind: 'emoji' as const, label: 'إيموجي ثابت' },
                  { kind: 'animated_emoji' as const, label: 'إيموجي متحرك' },
                  { kind: 'spoiler' as const, label: 'نص مخفي Spoiler' },
                  { kind: 'subtext' as const, label: 'نص فرعي صغير -#' },
                  { kind: 'blockquote' as const, label: 'اقتباس >' },
                ].map((opt) => (
                  <button
                    key={opt.kind}
                    type="button"
                    onClick={() => setSyntaxKind(opt.kind)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      syntaxKind === opt.kind
                        ? 'bg-white text-black font-bold'
                        : 'bg-black border border-white/12 text-zinc-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="syn-primary" className="block text-xs text-zinc-300 mb-1">
                    {syntaxKind === 'spoiler' || syntaxKind === 'subtext' || syntaxKind === 'blockquote'
                      ? 'النص'
                      : 'المعرّف (ID)'}
                  </label>
                  <input
                    id="syn-primary"
                    type="text"
                    value={syntaxPrimary}
                    onChange={(e) => setSyntaxPrimary(e.target.value)}
                    className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                  />
                </div>
                {(syntaxKind === 'slash' || syntaxKind === 'emoji' || syntaxKind === 'animated_emoji') && (
                  <div>
                    <label htmlFor="syn-secondary" className="block text-xs text-zinc-300 mb-1">
                      {syntaxKind === 'slash' ? 'اسم الأمر (بدون /)' : 'اسم الإيموجي'}
                    </label>
                    <input
                      id="syn-secondary"
                      type="text"
                      dir="ltr"
                      value={syntaxSecondary}
                      onChange={(e) => setSyntaxSecondary(e.target.value)}
                      className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white text-left focus:border-white focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="rounded-lg bg-black border border-white/15 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <code dir="ltr" className="text-xs font-mono text-zinc-200 break-all">
                  {generatedSyntax}
                </code>
                <button
                  type="button"
                  onClick={() => void copyValue('syn-out', generatedSyntax)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-black hover:bg-zinc-200 shrink-0"
                >
                  {copiedKey === 'syn-out' ? <Check className="h-3.5 w-3.5 text-black" /> : <Copy className="h-3.5 w-3.5" />}
                  نسخ الصيغة
                </button>
              </div>
            </div>
          )}

          {/* TOOL 7: Long Message Splitter */}
          {activeTool === 'splitter' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <h4 className="font-display text-sm font-bold text-white">
                    مقسم الرسائل الطويلة الذكي (2000 / 4000 حرف)
                  </h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    يقسم أي قصة أو إعلان طويل لأجزاء متناسقة دون قطع الكلمات لتسهيل إرساله في ديسكورد.
                  </p>
                </div>
                <div className="inline-flex rounded-lg bg-black border border-white/12 p-1">
                  <button
                    type="button"
                    onClick={() => setSplitterLimit(2000)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold ${
                      splitterLimit === 2000 ? 'bg-white text-black' : 'text-zinc-300'
                    }`}
                  >
                    عادي (2000)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitterLimit(4000)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold ${
                      splitterLimit === 4000 ? 'bg-white text-black' : 'text-zinc-300'
                    }`}
                  >
                    Nitro (4000)
                  </button>
                </div>
              </div>

              <textarea
                rows={4}
                value={splitterInput}
                onChange={(e) => setSplitterInput(e.target.value)}
                placeholder="ألصق النص الطويل هنا ليتم تقسيمه تلقائياً..."
                className="w-full rounded-lg bg-black border border-white/15 p-3 text-xs text-white focus:border-white focus:outline-none"
              />

              <div className="space-y-2.5">
                {splitParts.length === 0 ? (
                  <p className="text-xs text-zinc-500">اكتب أو ألصق نصاً لعرض الأجزاء الجاهزة للنسخ.</p>
                ) : (
                  splitParts.map((part, idx) => (
                    <div key={idx} className="rounded-lg bg-black border border-white/12 p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white font-mono-tabular">
                          الجزء {idx + 1} / {splitParts.length} · ({part.length} حرف)
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyValue(`split-${idx}`, part)}
                          className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[11px] font-bold text-black hover:bg-zinc-200"
                        >
                          {copiedKey === `split-${idx}` ? <Check className="h-3 w-3 text-black" /> : <Copy className="h-3 w-3" />}
                          نسخ الجزء
                        </button>
                      </div>
                      <p className="text-xs text-zinc-300 whitespace-pre-wrap line-clamp-3">{part}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TOOL 8: Server Boost Tier Calculator */}
          {activeTool === 'boosts' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <h4 className="font-display text-sm font-bold text-white">
                    حاسبة مستويات البوست ومزايا السيرفر (Level 1 — 3)
                  </h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    احسب عدد الإيموجي، الملصقات، جودة الصوت، وحجم الرفع حسب عدد البوستات في سيرفرك.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor="boost-input" className="text-xs text-zinc-300">عدد البوستات:</label>
                  <input
                    id="boost-input"
                    type="number"
                    min={0}
                    max={100}
                    value={boostCountInput}
                    onChange={(e) => setBoostCountInput(Math.max(0, Number(e.target.value) || 0))}
                    className="w-20 rounded-lg bg-black border border-white/20 px-2.5 py-1.5 text-xs font-mono text-white text-center"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-lg bg-black border border-white/25 p-3.5">
                  <span className="text-[11px] text-zinc-400 block">المستوى الحالي</span>
                  <span className="text-sm font-bold text-white mt-1 block">{boostEval.tierLabelAr}</span>
                </div>
                <div className="rounded-lg bg-black border border-white/12 p-3.5">
                  <span className="text-[11px] text-zinc-400 block">مساحات الإيموجي والملصقات</span>
                  <span className="text-sm font-bold text-white mt-1 block font-mono-tabular">
                    {boostEval.emojiSlots} إيموجي · {boostEval.stickerSlots} ملصق
                  </span>
                </div>
                <div className="rounded-lg bg-black border border-white/12 p-3.5">
                  <span className="text-[11px] text-zinc-400 block">الصوت والرفع</span>
                  <span className="text-sm font-bold text-white mt-1 block font-mono-tabular">
                    {boostEval.audioBitrateKbps} kbps · {boostEval.uploadLimitMb} MB
                  </span>
                </div>
                <div className="rounded-lg bg-black border border-white/12 p-3.5">
                  <span className="text-[11px] text-zinc-400 block">المتبقي للمستوى التالي</span>
                  <span className="text-sm font-bold text-white mt-1 block font-mono-tabular">
                    {boostEval.nextTier
                      ? `${boostEval.boostsNeededForNext} بوست (لـ Level ${boostEval.nextTier})`
                      : 'مكتمل لأعلى مستوى'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TOOL 9: Ready Server Templates + Live Dynamic Variables + Direct Send */}
          {activeTool === 'templates' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <h4 className="font-display text-sm font-bold text-white">
                    مكتبة القوالب والمتغيرات التلقائية + نشر فوري بالقناة
                  </h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    يدعم المتغيرات <code dir="ltr" className="text-zinc-200">{'{user}'}</code> و <code dir="ltr" className="text-zinc-200">{'{server}'}</code> و <code dir="ltr" className="text-zinc-200">{'{date}'}</code> و <code dir="ltr" className="text-zinc-200">{'{time}'}</code> مع إرسال مباشر للقناة.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyValue(`tpl-${activeTemplate.id}`, resolvedTemplateContent)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200"
                >
                  {copiedKey === `tpl-${activeTemplate.id}` ? <Check className="h-3.5 w-3.5 text-black" /> : <Copy className="h-3.5 w-3.5" />}
                  نسخ القالب المنسق
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {DISCORD_SERVER_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplateId(tpl.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      tpl.id === activeTemplate.id
                        ? 'bg-white text-black'
                        : 'bg-black border border-white/12 text-zinc-300 hover:text-white'
                    }`}
                  >
                    {tpl.titleAr}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={tplUserVar}
                  onChange={(e) => setTplUserVar(e.target.value)}
                  placeholder="متغير {user}"
                  aria-label="قيمة متغير user"
                  className="rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                />
                <input
                  type="text"
                  value={tplServerVar}
                  onChange={(e) => setTplServerVar(e.target.value)}
                  placeholder="متغير {server}"
                  aria-label="قيمة متغير server"
                  className="rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={tplChannelId}
                    onChange={(e) => setTplChannelId(e.target.value)}
                    placeholder="Channel ID للنشر"
                    className="flex-1 rounded-lg bg-black border border-white/15 px-3 py-2 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={tplBusy || !selectedAccount || !tplChannelId.trim()}
                    onClick={() => void handleSendTemplateToChannel()}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45 shrink-0"
                  >
                    <Send className="h-3.5 w-3.5" />
                    نشر
                  </button>
                </div>
              </div>

              {tplFeedback && <p className="text-xs font-semibold text-white">{tplFeedback}</p>}

              <pre className="rounded-xl bg-black border border-white/12 p-4 text-xs text-zinc-200 whitespace-pre-wrap leading-relaxed font-sans">
                {resolvedTemplateContent}
              </pre>
            </div>
          )}

          {/* TOOL 10: Live Slowmode Controller & Discord Limits */}
          {activeTool === 'slowmode' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <h4 className="font-display text-sm font-bold text-white">
                    متحكم التباطؤ الحي للقنوات (Live Channel Slowmode)
                  </h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    اختر مدة التباطؤ واضغط تطبيق لتعديل سرعة الإرسال في القناة مباشرة على ديسكورد (يتطلب Manage Channel).
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 rounded-xl bg-black border border-white/12 p-3.5">
                <input
                  type="text"
                  dir="ltr"
                  value={slowmodeChannelId}
                  onChange={(e) => setSlowmodeChannelId(e.target.value)}
                  placeholder="أدخل Channel ID لتطبيق التباطؤ فوراً..."
                  className="flex-1 min-w-[210px] rounded-lg bg-[#0A0A0A] border border-white/15 px-3 py-2 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={slowmodeBusy || !selectedAccount || !slowmodeChannelId.trim()}
                  onClick={() => void handleApplyChannelSlowmode()}
                  className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45 shrink-0"
                >
                  {slowmodeBusy ? 'جاري الضبط...' : `تطبيق ${selectedSlowmodeSec} ثانية على القناة`}
                </button>
              </div>
              {slowmodeFeedback && <p className="text-xs font-semibold text-white">{slowmodeFeedback}</p>}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {DISCORD_SLOWMODE_PRESETS.map((preset) => {
                  const selected = selectedSlowmodeSec === preset.seconds;
                  return (
                    <button
                      key={preset.seconds}
                      type="button"
                      onClick={() => setSelectedSlowmodeSec(preset.seconds)}
                      className={`rounded-lg p-3 text-right border transition-colors ${
                        selected
                          ? 'border-white bg-white/10'
                          : 'border-white/12 bg-black hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{preset.labelAr}</span>
                        <span className="text-[11px] font-mono text-zinc-400" dir="ltr">
                          {preset.seconds}s
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1">{preset.recommendedFor}</p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/10 text-xs">
                <div className="rounded-lg bg-black border border-white/10 p-3">
                  <span className="text-zinc-400 block">حد الرسالة</span>
                  <span className="font-bold text-white font-mono-tabular">2,000 / 4,000 حرف</span>
                </div>
                <div className="rounded-lg bg-black border border-white/10 p-3">
                  <span className="text-zinc-400 block">حقول الإيمبد</span>
                  <span className="font-bold text-white font-mono-tabular">25 حقل · 6,000 حرف</span>
                </div>
                <div className="rounded-lg bg-black border border-white/10 p-3">
                  <span className="text-zinc-400 block">الرتب بالسيرفر</span>
                  <span className="font-bold text-white font-mono-tabular">250 رتبة كحد أقصى</span>
                </div>
                <div className="rounded-lg bg-black border border-white/10 p-3">
                  <span className="text-zinc-400 block">القنوات بالسيرفر</span>
                  <span className="font-bold text-white font-mono-tabular">500 قناة كحد أقصى</span>
                </div>
              </div>
            </div>
          )}
        </motion.section>
      </AnimatePresence>
    </div>
  );
};
