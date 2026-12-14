import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Send,
  Sparkles,
  Webhook,
} from 'lucide-react';
import type {
  EmbedStudioPayload,
  ManagedAccountSummary,
} from '../../lib/types';

interface EmbedAndTimestampStudioProps {
  accounts: ManagedAccountSummary[];
  selectedAccount: ManagedAccountSummary | null;
  authorizedFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

type TimestampStyleCode = 'R' | 'F' | 'f' | 't' | 'D' | 'd';

const TIMESTAMP_STYLES: Array<{
  code: TimestampStyleCode;
  label: string;
}> = [
  { code: 'R', label: 'نسبي (منذ / خلال)' },
  { code: 'F', label: 'تاريخ ووقت كامل' },
  { code: 'f', label: 'تاريخ ووقت مختصر' },
  { code: 't', label: 'الوقت فقط' },
  { code: 'D', label: 'التاريخ الكامل' },
  { code: 'd', label: 'التاريخ الرقمي' },
];

const COLOR_SWATCHES = [
  { hex: '#10b981', name: 'زمردي' },
  { hex: '#ffffff', name: 'أبيض' },
  { hex: '#f59e0b', name: 'ذهبي' },
  { hex: '#38bdf8', name: 'سماوي' },
  { hex: '#a855f7', name: 'بنفسجي' },
  { hex: '#ef4444', name: 'أحمر' },
];

function formatDefaultDatetimeLocal(): string {
  const target = new Date(Date.now() + 30 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
}

function formatDiscordTimestampPreview(unixSec: number, style: TimestampStyleCode): string {
  const date = new Date(unixSec * 1000);
  if (Number.isNaN(date.getTime())) return 'تاريخ غير صالح';
  if (style === 'R') {
    const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
    const abs = Math.abs(diffSec);
    if (abs < 60) return diffSec >= 0 ? `خلال ${abs} ثانية` : `منذ ${abs} ثانية`;
    const mins = Math.round(abs / 60);
    if (mins < 60) return diffSec >= 0 ? `خلال ${mins} دقيقة` : `منذ ${mins} دقيقة`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return diffSec >= 0 ? `خلال ${hrs} ساعة` : `منذ ${hrs} ساعة`;
    const days = Math.round(hrs / 24);
    return diffSec >= 0 ? `خلال ${days} يوم` : `منذ ${days} يوم`;
  }
  if (style === 't') {
    return date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  }
  if (style === 'd') {
    return date.toLocaleDateString('ar-EG');
  }
  if (style === 'D') {
    return date.toLocaleDateString('ar-EG', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }
  if (style === 'f') {
    return date.toLocaleString('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return date.toLocaleString('ar-EG', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const EmbedAndTimestampStudio: React.FC<EmbedAndTimestampStudioProps> = ({
  accounts,
  selectedAccount,
  authorizedFetch,
}) => {
  // Dynamic Timestamp Studio State
  const [dateTimeInput, setDateTimeInput] = useState<string>(formatDefaultDatetimeLocal);
  const [tsStyle, setTsStyle] = useState<TimestampStyleCode>('R');
  const [copiedTs, setCopiedTs] = useState(false);

  // Rich Embed Builder State
  const [targetMode, setTargetMode] = useState<'channel' | 'webhook'>('channel');
  const [accountId, setAccountId] = useState<string>(selectedAccount?.id ?? accounts[0]?.id ?? '');
  const activeAccount =
    accounts.find((a) => a.id === accountId) ?? selectedAccount ?? accounts[0] ?? null;

  const guilds = useMemo(() => activeAccount?.guilds ?? [], [activeAccount?.guilds]);
  const [guildId, setGuildId] = useState<string>(guilds[0]?.id ?? '');
  const selectedGuild = guilds.find((g) => g.id === guildId) ?? guilds[0];
  const textChannels = selectedGuild?.textChannels ?? [];

  const [channelId, setChannelId] = useState<string>(textChannels[0]?.id ?? '');
  const [manualChannel, setManualChannel] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('إعلان جاهزية ديميت 24/7');
  const [description, setDescription] = useState('المتابعة التلقائية للمهام والرومات مفعّلة بنجاح.');
  const [color, setColor] = useState('#ffffff');
  const [footerText, setFooterText] = useState('Damnit Embed Studio');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  const [sending, setSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const unixTimestamp = useMemo(() => {
    const parsed = Date.parse(dateTimeInput);
    return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : Math.floor(Date.now() / 1000);
  }, [dateTimeInput]);

  const discordTag = `<t:${unixTimestamp}:${tsStyle}>`;
  const humanPreview = useMemo(
    () => formatDiscordTimestampPreview(unixTimestamp, tsStyle),
    [unixTimestamp, tsStyle]
  );

  const handleCopyTimestamp = async () => {
    try {
      await navigator.clipboard.writeText(discordTag);
      setCopiedTs(true);
      setTimeout(() => setCopiedTs(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleInsertIntoDescription = () => {
    setDescription((prev) => (prev.trim() ? `${prev.trim()}\n${discordTag}` : discordTag));
  };

  const handleSendEmbed = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setSendFeedback(null);
    setSendError(null);

    try {
      const payload: EmbedStudioPayload = {
        targetMode,
        accountId: activeAccount?.id,
        channelId: targetMode === 'channel' ? (channelId || textChannels[0]?.id || '').trim() : undefined,
        webhookUrl: targetMode === 'webhook' ? webhookUrl.trim() : undefined,
        content: content.trim(),
        title: title.trim(),
        description: description.trim(),
        color,
        footerText: footerText.trim(),
        thumbnailUrl: thumbnailUrl.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
      };
      const res = await authorizedFetch('/api/tools/send-embed', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر إرسال الإيمبد.');
      }
      setSendFeedback(
        targetMode === 'webhook'
          ? 'تم إرسال رسالة الإيمبد عبر Discord Webhook بنجاح!'
          : 'تم إرسال رسالة الإيمبد إلى القناة بنجاح!'
      );
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'تعذر إرسال الإيمبد.');
    } finally {
      setSending(false);
    }
  };

  const resolvedChannelId = channelId || textChannels[0]?.id || '';

  return (
    <div className="space-y-6">
      {/* 1. Discord Dynamic Timestamp Generator */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div>
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <Clock className="h-4 w-4 text-white" aria-hidden="true" />
              مولّد التوقيت الديناميكي لديسكورد (&lt;t:UNIX:R&gt;)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              يتكيف تلقائياً مع توقيت جهاز كل عضو في ديسكورد عند لصقه في أي رسالة أو Embed.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleInsertIntoDescription}
              className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
            >
              إدراج داخل وصف الإيمبد
            </button>
            <button
              type="button"
              onClick={() => void handleCopyTimestamp()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-bold text-black hover:bg-zinc-200 whitespace-nowrap"
            >
              {copiedTs ? (
                <>
                  <Check className="h-3.5 w-3.5 text-black" aria-hidden="true" />
                  تم النسخ
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  نسخ الكود
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-4">
            <label htmlFor="ts-datetime-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              التاريخ والوقت المستهدف
            </label>
            <input
              id="ts-datetime-input"
              type="datetime-local"
              value={dateTimeInput}
              onChange={(e) => setDateTimeInput(e.target.value)}
              className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
            />
          </div>

          <div className="lg:col-span-5">
            <span className="block text-xs font-medium text-zinc-300 mb-1.5">صيغة العرض</span>
            <div className="flex flex-wrap gap-1.5">
              {TIMESTAMP_STYLES.map((st) => (
                <button
                  key={st.code}
                  type="button"
                  onClick={() => setTsStyle(st.code)}
                  className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    tsStyle === st.code
                      ? 'bg-white text-black font-semibold'
                      : 'border border-white/12 bg-black text-zinc-300 hover:text-white'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3 rounded-lg bg-black border border-white/12 p-3 space-y-1">
            <span className="block text-[10px] text-zinc-400">الكود والمعاينة:</span>
            <code dir="ltr" className="block text-xs font-mono text-white select-all">
              {discordTag}
            </code>
            <p className="text-xs text-zinc-200 truncate">{humanPreview}</p>
          </div>
        </div>
      </section>

      {/* 2. Rich Embed Studio + Live Discord Preview */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10 mb-5">
          <div>
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />
              استوديو تصميم وإرسال Embed احترافي
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              صمّم رسالة Embed مع معاينة فورية وأرسلها مباشرة لقناة أو عبر Discord Webhook.
            </p>
          </div>

          <div className="inline-flex rounded-lg bg-black border border-white/12 p-1">
            <button
              type="button"
              onClick={() => setTargetMode('channel')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                targetMode === 'channel' ? 'bg-white text-black' : 'text-zinc-300 hover:text-white'
              }`}
            >
              قناة في سيرفر
            </button>
            <button
              type="button"
              onClick={() => setTargetMode('webhook')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                targetMode === 'webhook' ? 'bg-white text-black' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Webhook className="h-3.5 w-3.5" aria-hidden="true" />
              Discord Webhook
            </button>
          </div>
        </div>

        <form onSubmit={handleSendEmbed} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            {targetMode === 'webhook' ? (
              <div>
                <label htmlFor="embed-webhook-url" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  رابط Discord Webhook
                </label>
                <input
                  id="embed-webhook-url"
                  type="url"
                  dir="ltr"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none text-left"
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="embed-acc" className="block text-xs font-medium text-zinc-300 mb-1">
                      الحساب المرسل
                    </label>
                    <select
                      id="embed-acc"
                      value={activeAccount?.id ?? ''}
                      onChange={(e) => setAccountId(e.target.value)}
                      className="w-full rounded-lg bg-black border border-white/15 px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
                    >
                      {accounts.length === 0 ? (
                        <option value="">لا يوجد حساب مربوط</option>
                      ) : (
                        accounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.globalName || acc.username}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  {!manualChannel && guilds.length > 0 && (
                    <div>
                      <label htmlFor="embed-guild" className="block text-xs font-medium text-zinc-300 mb-1">
                        السيرفر
                      </label>
                      <select
                        id="embed-guild"
                        value={selectedGuild?.id ?? ''}
                        onChange={(e) => {
                          const gid = e.target.value;
                          setGuildId(gid);
                          const g = guilds.find((x) => x.id === gid);
                          setChannelId(g?.textChannels?.[0]?.id ?? '');
                        }}
                        className="w-full rounded-lg bg-black border border-white/15 px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
                      >
                        {guilds.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="embed-channel" className="text-xs font-medium text-zinc-300">
                        القناة النصية
                      </label>
                      {textChannels.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setManualChannel((v) => !v)}
                          className="text-[10px] text-zinc-400 hover:text-white underline"
                        >
                          {manualChannel ? 'القائمة' : 'ID يدوي'}
                        </button>
                      )}
                    </div>
                    {manualChannel || textChannels.length === 0 ? (
                      <input
                        id="embed-channel"
                        type="text"
                        dir="ltr"
                        value={channelId}
                        onChange={(e) => setChannelId(e.target.value)}
                        placeholder="Channel ID"
                        className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                      />
                    ) : (
                      <select
                        id="embed-channel"
                        value={resolvedChannelId}
                        onChange={(e) => setChannelId(e.target.value)}
                        className="w-full rounded-lg bg-black border border-white/15 px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
                      >
                        {textChannels.map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            #{ch.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="embed-content" className="block text-xs font-medium text-zinc-300 mb-1">
                  نص الرسالة فوق الإيمبد (اختياري)
                </label>
                <input
                  id="embed-content"
                  type="text"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="مثال: @everyone تحديث جديد"
                  className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="embed-title" className="block text-xs font-medium text-zinc-300 mb-1">
                  عنوان الإيمبد (Title)
                </label>
                <input
                  id="embed-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="عنوان بارز..."
                  className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="embed-desc" className="block text-xs font-medium text-zinc-300 mb-1">
                وصف الإيمبد (يدعم Markdown والتوقيت الديناميكي)
              </label>
              <textarea
                id="embed-desc"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="اكتب التفاصيل هنا..."
                className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-xs font-medium text-zinc-300 mb-1.5">لون الشريط الجانبي</span>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="color"
                    aria-label="اختيار لون الإيمبد"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="h-8 w-10 rounded border border-white/20 bg-black cursor-pointer"
                  />
                  {COLOR_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      title={sw.name}
                      onClick={() => setColor(sw.hex)}
                      className={`h-6 w-6 rounded border transition-transform ${
                        color.toLowerCase() === sw.hex ? 'border-white scale-110' : 'border-white/20'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                      aria-label={sw.name}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="embed-footer" className="block text-xs font-medium text-zinc-300 mb-1">
                  تذييل الإيمبد (Footer)
                </label>
                <input
                  id="embed-footer"
                  type="text"
                  value={footerText}
                  onChange={(e) => setFooterText(e.target.value)}
                  placeholder="توقيع أسفل الإيمبد"
                  className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="embed-thumb" className="block text-xs font-medium text-zinc-300 mb-1">
                  صورة مصغرة (Thumbnail HTTPS)
                </label>
                <input
                  id="embed-thumb"
                  type="url"
                  dir="ltr"
                  value={thumbnailUrl}
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none text-left"
                />
              </div>
              <div>
                <label htmlFor="embed-image" className="block text-xs font-medium text-zinc-300 mb-1">
                  صورة كبيرة (Image HTTPS)
                </label>
                <input
                  id="embed-image"
                  type="url"
                  dir="ltr"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none text-left"
                />
              </div>
            </div>

            {sendError && (
              <p role="alert" className="text-xs font-medium text-red-400">
                {sendError}
              </p>
            )}
            {sendFeedback && (
              <p role="status" className="text-xs font-medium text-white">
                {sendFeedback}
              </p>
            )}

            <button
              type="submit"
              disabled={sending}
              data-testid="send-embed-btn"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {sending ? 'جاري الإرسال...' : 'إرسال الإيمبد الآن'}
            </button>
          </div>

          {/* Live Discord-Style Embed Preview */}
          <div className="lg:col-span-5 rounded-xl bg-black border border-white/12 p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <p className="text-[11px] font-semibold text-zinc-400">معاينة شكل الرسالة في ديسكورد</p>

              {content.trim() && (
                <p className="text-xs text-zinc-100 whitespace-pre-wrap break-words">{content}</p>
              )}

              <div className="rounded-lg bg-[#111214] border border-white/10 p-4 flex items-stretch gap-3">
                <span
                  className="w-[3px] shrink-0 rounded-sm"
                  style={{ backgroundColor: /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#10b981' }}
                  aria-hidden="true"
                />
                <div className="flex-1 min-w-0 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    {title.trim() && (
                      <h4 className="text-sm font-bold text-white break-words">{title}</h4>
                    )}
                    {description.trim() && (
                      <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap break-words">
                        {description}
                      </p>
                    )}
                  </div>
                  {thumbnailUrl.startsWith('https://') && (
                    <img
                      src={thumbnailUrl}
                      alt="معاينة الصورة المصغرة"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="h-14 w-14 rounded-lg object-cover border border-white/15 shrink-0"
                    />
                  )}
                </div>

                {imageUrl.startsWith('https://') && (
                  <img
                    src={imageUrl}
                    alt="معاينة الصورة الرئيسية"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="w-full max-h-44 rounded-lg object-cover border border-white/10"
                  />
                )}

                {footerText.trim() && (
                  <p className="pt-1 border-t border-white/8 text-[11px] text-zinc-400 truncate">
                    {footerText}
                  </p>
                )}
                </div>
              </div>
            </div>

            <p className="text-[11px] text-zinc-500">
              يتم الإرسال عبر طابور الأمان المتسلسل لحماية الحساب من التقييد.
            </p>
          </div>
        </form>
      </section>
    </div>
  );
};
