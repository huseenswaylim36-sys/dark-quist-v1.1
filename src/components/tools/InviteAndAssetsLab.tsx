import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Link2,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type {
  BatchInviteItem,
  DiscordInviteInspection,
  GuildAssetsResult,
  ManagedAccountSummary,
} from '../../lib/types';

interface InviteAndAssetsLabProps {
  selectedAccount: ManagedAccountSummary | null;
  authorizedFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

const VERIFICATION_LABELS: Record<number, string> = {
  0: 'بدون قيود',
  1: 'منخفض (بريد موثق)',
  2: 'متوسط (عضوية +5 دقائق)',
  3: 'مرتفع (عضوية +10 دقائق)',
  4: 'أقصى حماية (رقم هاتف موثق)',
};

export const InviteAndAssetsLab: React.FC<InviteAndAssetsLabProps> = ({
  selectedAccount,
  authorizedFetch,
}) => {
  // Invite Inspector State
  const [inviteInput, setInviteInput] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteResult, setInviteResult] = useState<DiscordInviteInspection | null>(null);

  // Guild Assets Browser State
  const [selectedGuildId, setSelectedGuildId] = useState<string>(
    selectedAccount?.guilds[0]?.id ?? ''
  );
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [assetsError, setAssetsError] = useState<string | null>(null);
  const [assetsResult, setAssetsResult] = useState<GuildAssetsResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Batch Invite Checker & ZIP Export State
  const [batchInput, setBatchInput] = useState('');
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchResults, setBatchResults] = useState<BatchInviteItem[]>([]);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleInspectInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    setInviteLoading(true);
    setInviteError(null);
    try {
      const res = await authorizedFetch(
        `/api/tools/invite?code=${encodeURIComponent(inviteInput.trim())}`
      );
      const data = (await res.json()) as {
        inspection?: DiscordInviteInspection;
        error?: string;
      };
      if (!res.ok || !data.inspection) {
        throw new Error(data.error ?? 'تعذر فحص رابط الدعوة.');
      }
      setInviteResult(data.inspection);
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'تعذر فحص رابط الدعوة.');
      setInviteResult(null);
    } finally {
      setInviteLoading(false);
    }
  };

  const handleLoadGuildAssets = async (guildIdTarget?: string) => {
    const gid = guildIdTarget ?? selectedGuildId;
    if (!selectedAccount || !gid) return;
    setAssetsLoading(true);
    setAssetsError(null);
    try {
      const res = await authorizedFetch(
        `/api/tools/guild-assets?guildId=${encodeURIComponent(gid)}&accountId=${encodeURIComponent(selectedAccount.id)}`
      );
      const data = (await res.json()) as { assets?: GuildAssetsResult; error?: string };
      if (!res.ok || !data.assets) {
        throw new Error(data.error ?? 'تعذر جلب أصول السيرفر.');
      }
      setAssetsResult(data.assets);
    } catch (err) {
      setAssetsError(err instanceof Error ? err.message : 'تعذر تحميل الإيموجيات والملصقات.');
    } finally {
      setAssetsLoading(false);
    }
  };

  const handleBatchCheckInvites = async () => {
    const codes = batchInput
      .split(/[\n,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);
    if (codes.length === 0) return;
    setBatchBusy(true);
    try {
      const res = await authorizedFetch('/api/tools/invite-batch', {
        method: 'POST',
        body: JSON.stringify({ codes }),
      });
      const data = (await res.json()) as { results?: BatchInviteItem[] };
      setBatchResults(data.results ?? []);
    } catch {
      setBatchResults([]);
    } finally {
      setBatchBusy(false);
    }
  };

  const handleDownloadAssetsZip = async () => {
    if (!assetsResult) return;
    const items = [
      ...assetsResult.emojis.map((e) => ({
        name: `emoji_${e.name}.${e.animated ? 'gif' : 'png'}`,
        url: e.url,
      })),
      ...assetsResult.stickers.map((s) => ({
        name: `sticker_${s.name}.png`,
        url: s.url,
      })),
    ].slice(0, 60);
    if (items.length === 0) return;

    setZipBusy(true);
    setZipError(null);
    try {
      const res = await authorizedFetch('/api/tools/pack-assets-zip', {
        method: 'POST',
        body: JSON.stringify({ items }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error ?? 'تعذر تجميع ملف ZIP.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `damnit-${assetsResult.guildId}-assets.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setZipError(err instanceof Error ? err.message : 'تعذر تحميل ملف ZIP.');
    } finally {
      setZipBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Discord Invite Inspector */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5">
        <div className="pb-4 border-b border-white/10">
          <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
            <Link2 className="h-4 w-4 text-white" aria-hidden="true" />
            فاحص روابط دعوة السيرفرات (Discord Invite Inspector)
          </h3>
          <p className="mt-1 text-xs text-zinc-400">
            أدخل أي رابط <span dir="ltr" className="font-mono text-zinc-300">discord.gg/...</span> لمعرفة الأعضاء المتصلين، مستوى البوست، البنر، الأيقونة، وصاحب الدعوة قبل الانضمام.
          </p>
        </div>

        <form onSubmit={(e) => void handleInspectInvite(e)} className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[230px]">
            <Search className="h-3.5 w-3.5 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              dir="ltr"
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value)}
              placeholder="discord.gg/valorant أو كود الدعوة فقط"
              className="w-full rounded-lg bg-black border border-white/15 pr-9 pl-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none text-left"
            />
          </div>
          <button
            type="submit"
            disabled={inviteLoading || !inviteInput.trim()}
            className="rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45 shrink-0"
          >
            {inviteLoading ? 'جاري الفحص...' : 'فحص الدعوة'}
          </button>
        </form>

        {inviteError && (
          <p role="alert" className="rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
            {inviteError}
          </p>
        )}

        {inviteResult && (
          <div className="rounded-xl bg-black border border-white/12 overflow-hidden">
            {(inviteResult.guildBannerUrl || inviteResult.guildSplashUrl) && (
              <div className="h-32 w-full bg-zinc-900 overflow-hidden border-b border-white/10">
                <img
                  src={inviteResult.guildBannerUrl || inviteResult.guildSplashUrl || ''}
                  alt={inviteResult.guildName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={inviteResult.guildIconUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                    alt={inviteResult.guildName}
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 rounded-full object-cover border border-white/20 shrink-0"
                  />
                  <div className="min-w-0">
                    <h4 className="font-display text-base font-bold text-white truncate">
                      {inviteResult.guildName}
                    </h4>
                    {inviteResult.description && (
                      <p className="text-xs text-zinc-400 line-clamp-2 mt-0.5">
                        {inviteResult.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] text-zinc-400">
                      {inviteResult.guildId && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(`inv-gid-${inviteResult.guildId}`, inviteResult.guildId!)}
                          className="inline-flex items-center gap-1 font-mono-tabular hover:text-white"
                          dir="ltr"
                        >
                          ID: {inviteResult.guildId}
                          {copiedKey === `inv-gid-${inviteResult.guildId}` ? (
                            <Check className="h-3 w-3 text-white" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      )}
                      {inviteResult.vanityUrlCode && (
                        <span className="font-mono text-zinc-200" dir="ltr">
                          discord.gg/{inviteResult.vanityUrlCode}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {inviteResult.inviterUsername && (
                  <div className="flex items-center gap-2 rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2 text-xs">
                    {inviteResult.inviterAvatarUrl && (
                      <img
                        src={inviteResult.inviterAvatarUrl}
                        alt={inviteResult.inviterUsername}
                        referrerPolicy="no-referrer"
                        className="h-6 w-6 rounded-md object-cover"
                      />
                    )}
                    <div>
                      <span className="text-[10px] text-zinc-500 block">منشئ الدعوة</span>
                      <span className="font-semibold text-zinc-200" dir="ltr">
                        @{inviteResult.inviterUsername}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg bg-[#0A0A0A] border border-white/10 p-3">
                  <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                    <Users className="h-3 w-3" aria-hidden="true" />
                    إجمالي الأعضاء
                  </span>
                  <span className="mt-1 block font-mono-tabular text-sm font-bold text-white">
                    {inviteResult.memberCount?.toLocaleString('en-US') ?? '—'}
                  </span>
                </div>
                <div className="rounded-lg bg-[#0A0A0A] border border-white/10 p-3">
                  <span className="text-[11px] text-zinc-400 block">المتصلون الآن</span>
                  <span className="mt-1 block font-mono-tabular text-sm font-bold text-white">
                    {inviteResult.onlineCount?.toLocaleString('en-US') ?? '—'}
                  </span>
                </div>
                <div className="rounded-lg bg-[#0A0A0A] border border-white/10 p-3">
                  <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    تعزيزات السيرفر (Boosts)
                  </span>
                  <span className="mt-1 block font-mono-tabular text-sm font-bold text-white">
                    {inviteResult.boostCount ?? 0} Boost
                  </span>
                </div>
                <div className="rounded-lg bg-[#0A0A0A] border border-white/10 p-3">
                  <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    التحقق والحماية
                  </span>
                  <span className="mt-1 block text-xs font-semibold text-zinc-200 truncate">
                    {inviteResult.verificationLevel !== null
                      ? VERIFICATION_LABELS[inviteResult.verificationLevel] ?? `مستوى ${inviteResult.verificationLevel}`
                      : 'غير محدد'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Batch Invite Scanner */}
        <div className="pt-4 border-t border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-white">فحص روابط الدعوة الجماعي (حتى 10 روابط دفعة واحدة)</h4>
              <p className="text-[11px] text-zinc-400">ضع كل رابط أو كود في سطر للتحقق من صلاحيته وعدد الأعضاء فوراً.</p>
            </div>
            <button
              type="button"
              disabled={batchBusy || !batchInput.trim()}
              onClick={() => void handleBatchCheckInvites()}
              className="rounded-lg border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-45"
            >
              {batchBusy ? 'جاري الفحص...' : 'فحص القائمة دفعة واحدة'}
            </button>
          </div>

          <textarea
            rows={2}
            dir="ltr"
            value={batchInput}
            onChange={(e) => setBatchInput(e.target.value)}
            placeholder="discord.gg/valorant&#10;discord.gg/minecraft"
            className="w-full rounded-lg bg-black border border-white/12 p-3 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
          />

          {batchResults.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {batchResults.map((item, idx) => (
                <div
                  key={`${item.input}-${idx}`}
                  className="rounded-lg bg-black border border-white/12 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">
                      {item.valid ? item.guildName : item.input}
                    </p>
                    <p className="text-[11px] text-zinc-400 font-mono truncate" dir="ltr">
                      {item.valid
                        ? `${item.code} · ${item.memberCount ?? 0} عضو (${item.onlineCount ?? 0} متصل)`
                        : item.error || 'غير صالح'}
                    </p>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                      item.valid
                        ? 'bg-white text-black'
                        : 'border border-red-500/35 bg-red-500/15 text-red-300'
                    }`}
                  >
                    {item.valid ? 'شغّال' : 'منتهي'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 2. Server Emoji & Sticker Gallery / Exporter */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-white" aria-hidden="true" />
              مستعرض وحافظ إيموجيات وملصقات السيرفر
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              استخرج جميع الإيموجيات المتحركة والثابتة والملصقات من أي سيرفر انت عضو فيه وانسخ أكوادها أو روابطها مباشرة.
            </p>
          </div>

          {selectedAccount && selectedAccount.guilds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="اختر سيرفر لعرض إيموجياته"
                value={selectedGuildId || selectedAccount.guilds[0]?.id || ''}
                onChange={(e) => {
                  setSelectedGuildId(e.target.value);
                  void handleLoadGuildAssets(e.target.value);
                }}
                className="rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none max-w-[240px]"
              >
                {selectedAccount.guilds.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={assetsLoading}
                onClick={() => void handleLoadGuildAssets(selectedGuildId || selectedAccount.guilds[0]?.id)}
                className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
              >
                {assetsLoading ? 'جاري الجلب...' : 'استخراج الأصول'}
              </button>
            </div>
          )}
        </div>

        {!selectedAccount ? (
          <p className="text-xs text-zinc-400 text-center py-6">اربط حساب ديسكورد لاستعراض إيموجيات سيرفراتك.</p>
        ) : (
          <>
            {assetsError && (
              <p role="alert" className="rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                {assetsError}
              </p>
            )}

            {assetsResult ? (
              <div className="space-y-5">
                {zipError && <p role="alert" className="text-xs text-red-400">{zipError}</p>}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <h4 className="text-xs font-bold text-white">
                      الإيموجيات ({assetsResult.emojis.length}) — {assetsResult.guildName}
                    </h4>
                    {(assetsResult.emojis.length > 0 || assetsResult.stickers.length > 0) && (
                      <button
                        type="button"
                        disabled={zipBusy}
                        onClick={() => void handleDownloadAssetsZip()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        {zipBusy ? 'جاري ضغط ZIP...' : 'تحميل الحزمة كاملة (.zip)'}
                      </button>
                    )}
                  </div>
                  {assetsResult.emojis.length === 0 ? (
                    <p className="text-xs text-zinc-400">لا توجد إيموجيات مخصصة في هذا السيرفر.</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 max-h-[360px] overflow-y-auto pl-1">
                      {assetsResult.emojis.map((emoji) => {
                        const tag = `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`;
                        return (
                          <div
                            key={emoji.id}
                            className="rounded-lg bg-black border border-white/10 p-2.5 flex flex-col items-center gap-2 hover:border-white/30 transition-colors"
                          >
                            <img
                              src={emoji.url}
                              alt={emoji.name}
                              referrerPolicy="no-referrer"
                              className="h-10 w-10 object-contain"
                            />
                            <p className="text-[11px] text-zinc-200 truncate w-full text-center" dir="ltr">
                              :{emoji.name}:
                            </p>
                            <div className="flex items-center gap-1.5 w-full">
                              <button
                                type="button"
                                onClick={() => void handleCopy(`em-${emoji.id}`, tag)}
                                className="flex-1 rounded border border-white/12 bg-[#0A0A0A] py-1 text-[10px] text-zinc-300 hover:text-white flex items-center justify-center gap-1"
                              >
                                {copiedKey === `em-${emoji.id}` ? (
                                  <Check className="h-3 w-3 text-white" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                كود
                              </button>
                              <a
                                href={emoji.url}
                                download={`${emoji.name}.${emoji.animated ? 'gif' : 'png'}`}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`تحميل إيموجي ${emoji.name}`}
                                className="rounded border border-white/12 bg-[#0A0A0A] p-1 text-zinc-300 hover:text-white"
                              >
                                <Download className="h-3 w-3" />
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {assetsResult.stickers.length > 0 && (
                  <div className="pt-4 border-t border-white/10">
                    <h4 className="text-xs font-bold text-white mb-3">
                      الملصقات ({assetsResult.stickers.length})
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 max-h-[260px] overflow-y-auto pl-1">
                      {assetsResult.stickers.map((st) => (
                        <div
                          key={st.id}
                          className="rounded-lg bg-black border border-white/10 p-2.5 flex flex-col items-center gap-2"
                        >
                          <img
                            src={st.url}
                            alt={st.name}
                            referrerPolicy="no-referrer"
                            className="h-14 w-14 object-contain"
                          />
                          <p className="text-[11px] text-zinc-200 truncate w-full text-center">
                            {st.name}
                          </p>
                          <a
                            href={st.url}
                            download={`${st.name}.png`}
                            target="_blank"
                            rel="noreferrer"
                            className="w-full rounded border border-white/12 bg-[#0A0A0A] py-1 text-[10px] text-zinc-300 hover:text-white flex items-center justify-center gap-1"
                          >
                            <Download className="h-3 w-3" />
                            تحميل
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-zinc-400 text-center py-6">
                اختر سيرفراً واضغط «استخراج الأصول» لعرض الإيموجيات والملصقات القابلة للنسخ والتحميل.
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
};
