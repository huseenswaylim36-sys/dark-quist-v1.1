import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  CalendarClock,
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  NotebookPen,
  Search,
  Server,
  UserSearch,
  Users,
} from 'lucide-react';
import { inspectDiscordSnowflake, parseDiscordMessageLink } from '../../lib/discordTools';
import type {
  DiscordMutualsResult,
  DiscordUserLookupResult,
  ManagedAccountSummary,
} from '../../lib/types';

interface PeopleMutualsPanelProps {
  selectedAccount: ManagedAccountSummary | null;
  authorizedFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

export const PeopleMutualsPanel: React.FC<PeopleMutualsPanelProps> = ({
  selectedAccount,
  authorizedFetch,
}) => {
  const [targetUserId, setTargetUserId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [userLookup, setUserLookup] = useState<DiscordUserLookupResult | null>(null);
  const [mutuals, setMutuals] = useState<DiscordMutualsResult | null>(null);

  const [noteText, setNoteText] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteMsg, setNoteMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [messageLinkInput, setMessageLinkInput] = useState('');
  const [snowflakeInput, setSnowflakeInput] = useState('');

  const parsedLink = useMemo(() => parseDiscordMessageLink(messageLinkInput), [messageLinkInput]);
  const parsedSnowflake = useMemo(() => inspectDiscordSnowflake(snowflakeInput), [snowflakeInput]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleInspectPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    const uid = targetUserId.trim();
    if (!uid) return;
    setLoading(true);
    setError(null);
    setNoteMsg(null);
    try {
      const accountQuery = selectedAccount ? `&accountId=${encodeURIComponent(selectedAccount.id)}` : '';
      const [lookupRes, mutRes, noteRes] = await Promise.all([
        authorizedFetch(`/api/tools/user-lookup?userId=${encodeURIComponent(uid)}`),
        selectedAccount
          ? authorizedFetch(`/api/tools/user-mutuals?userId=${encodeURIComponent(uid)}${accountQuery}`)
          : Promise.resolve(null),
        selectedAccount
          ? authorizedFetch(`/api/tools/user-note?userId=${encodeURIComponent(uid)}${accountQuery}`)
          : Promise.resolve(null),
      ]);

      const lookupData = (await lookupRes.json()) as {
        user?: DiscordUserLookupResult;
        error?: string;
      };
      if (!lookupRes.ok || !lookupData.user) {
        throw new Error(lookupData.error ?? 'تعذر العثور على هذا المستخدم في ديسكورد.');
      }
      setUserLookup(lookupData.user);

      if (mutRes && mutRes.ok) {
        const mutData = (await mutRes.json()) as { mutuals?: DiscordMutualsResult };
        setMutuals(mutData.mutuals ?? null);
      } else {
        setMutuals(null);
      }

      if (noteRes && noteRes.ok) {
        const noteData = (await noteRes.json()) as { note?: string };
        setNoteText(noteData.note ?? '');
      } else {
        setNoteText('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر فحص بيانات المستخدم.');
      setUserLookup(null);
      setMutuals(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveNote = async () => {
    const uid = userLookup?.id || targetUserId.trim();
    if (!selectedAccount || !uid) return;
    setNoteBusy(true);
    setNoteMsg(null);
    setError(null);
    try {
      const res = await authorizedFetch('/api/tools/user-note', {
        method: 'PUT',
        body: JSON.stringify({
          accountId: selectedAccount.id,
          userId: uid,
          note: noteText,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر حفظ الملاحظة السرية.');
      setNoteMsg('تم حفظ الملاحظة السرية على حسابك في ديسكورد.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل حفظ الملاحظة.');
    } finally {
      setNoteBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. User Profile HD + Mutuals + Private Note */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="surface-card rounded-2xl p-6 space-y-5"
      >
        <div className="pb-4 border-b border-white/10">
          <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
            <UserSearch className="h-4 w-4 text-white" aria-hidden="true" />
            فحص أي مستخدم (الأفاتار HD، الشارات، السيرفرات والأصدقاء المشتركين، والملاحظة السرية)
          </h3>
          <p className="mt-1 text-xs text-zinc-400">
            أدخل معرّف أي حساب ديسكورد (<span dir="ltr" className="font-mono text-zinc-300">User ID</span>) لعرض تاريخ الإنشاء، الأصدقاء والسيرفرات المشتركة معك، وكتابة ملاحظة سرية خاصة بك.
          </p>
        </div>

        <form onSubmit={(e) => void handleInspectPerson(e)} className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="h-3.5 w-3.5 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              dir="ltr"
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              placeholder="مثال: 613425648685547541"
              className="w-full rounded-lg bg-black border border-white/15 pr-9 pl-3 py-2.5 text-xs font-mono text-white placeholder:text-zinc-500 focus:border-white focus:outline-none text-left"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !targetUserId.trim()}
            className="rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45 shrink-0"
          >
            {loading ? 'جاري الفحص...' : 'فحص المستخدم'}
          </button>
        </form>

        {error && (
          <p role="alert" className="rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
            {error}
          </p>
        )}

        {userLookup && (
          <div className="space-y-5">
            <div className="rounded-xl bg-black border border-white/12 overflow-hidden">
              {(userLookup.bannerUrl || userLookup.bannerColor) && (
                <div
                  className="h-28 w-full border-b border-white/10 overflow-hidden"
                  style={!userLookup.bannerUrl && userLookup.bannerColor ? { backgroundColor: userLookup.bannerColor } : undefined}
                >
                  {userLookup.bannerUrl && (
                    <img
                      src={userLookup.bannerUrl}
                      alt={userLookup.globalName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
              )}

              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src={userLookup.avatarUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                      alt={userLookup.username}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-full object-cover border border-white/25 shrink-0"
                    />
                    <div className="min-w-0">
                      <h4 className="font-display text-base font-bold text-white truncate">
                        {userLookup.globalName}
                      </h4>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                        <span dir="ltr">@{userLookup.username}</span>
                        <span>·</span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(`uid-${userLookup.id}`, userLookup.id)}
                          className="inline-flex items-center gap-1 font-mono-tabular hover:text-white"
                          dir="ltr"
                        >
                          {userLookup.id}
                          {copiedId === `uid-${userLookup.id}` ? (
                            <Check className="h-3 w-3 text-white" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                      {userLookup.badges.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {userLookup.badges.map((b) => (
                            <span
                              key={b}
                              className="rounded-md border border-white/15 bg-white/8 px-2 py-0.5 text-[10px] font-semibold text-zinc-200"
                            >
                              {b}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {userLookup.avatarUrl && (
                      <a
                        href={userLookup.avatarUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-zinc-200"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        الأفاتار HD
                      </a>
                    )}
                    {userLookup.bannerUrl && (
                      <a
                        href={userLookup.bannerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/8 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        البنر HD
                      </a>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-lg bg-[#0A0A0A] border border-white/10 p-3">
                    <span className="text-[11px] text-zinc-400 block">تاريخ الإنشاء</span>
                    <span className="mt-1 block font-mono-tabular font-bold text-white">
                      {userLookup.createdAtIso
                        ? new Date(userLookup.createdAtIso).toLocaleDateString('ar-EG', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })
                        : '—'}
                    </span>
                  </div>
                  <div className="rounded-lg bg-[#0A0A0A] border border-white/10 p-3">
                    <span className="text-[11px] text-zinc-400 block">عمر الحساب</span>
                    <span className="mt-1 block font-mono-tabular font-bold text-white">
                      {userLookup.ageDays !== null ? `${userLookup.ageDays.toLocaleString('en-US')} يوم` : '—'}
                    </span>
                  </div>
                  <div className="rounded-lg bg-[#0A0A0A] border border-white/10 p-3">
                    <span className="text-[11px] text-zinc-400 block">سيرفرات مشتركة</span>
                    <span className="mt-1 block font-mono-tabular font-bold text-white">
                      {mutuals ? mutuals.mutualGuilds.length : '—'}
                    </span>
                  </div>
                  <div className="rounded-lg bg-[#0A0A0A] border border-white/10 p-3">
                    <span className="text-[11px] text-zinc-400 block">أصدقاء مشتركين</span>
                    <span className="mt-1 block font-mono-tabular font-bold text-white">
                      {mutuals ? mutuals.mutualFriends.length : '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Mutuals & Private Note Row */}
            {selectedAccount && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl bg-black border border-white/12 p-4 space-y-3">
                  <h4 className="text-xs font-bold text-white flex items-center gap-2">
                    <Server className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                    السيرفرات والأصدقاء المشتركين
                  </h4>

                  {mutuals ? (
                    <div className="space-y-3 max-h-[240px] overflow-y-auto pl-1">
                      {mutuals.mutualGuilds.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[11px] text-zinc-400 block">سيرفرات تجمعكما ({mutuals.mutualGuilds.length})</span>
                          {mutuals.mutualGuilds.map((g) => (
                            <div key={g.id} className="rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2 flex items-center justify-between text-xs">
                              <span className="font-semibold text-white truncate">{g.name}</span>
                              {g.nick && <span className="text-[11px] text-zinc-400 truncate">اللقب: {g.nick}</span>}
                            </div>
                          ))}
                        </div>
                      )}

                      {mutuals.mutualFriends.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                            <Users className="h-3 w-3" aria-hidden="true" />
                            أصدقاء مشتركين ({mutuals.mutualFriends.length})
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {mutuals.mutualFriends.map((f) => (
                              <span
                                key={f.id}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#0A0A0A] px-2.5 py-1 text-[11px] text-zinc-200"
                              >
                                {f.globalName || f.username}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {mutuals.mutualGuilds.length === 0 && mutuals.mutualFriends.length === 0 && (
                        <p className="text-xs text-zinc-400">لا توجد سيرفرات أو أصدقاء مشتركين مع هذا المستخدم.</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-400">
                      لا تتشارك مع هذا المستخدم في سيرفر حالياً لجلب قائمة المشتركين.
                    </p>
                  )}
                </div>

                <div className="rounded-xl bg-black border border-white/12 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-white flex items-center gap-2">
                      <NotebookPen className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                      الملاحظة السرية على ديسكورد (Private Note)
                    </h4>
                    <button
                      type="button"
                      disabled={noteBusy}
                      onClick={() => void handleSaveNote()}
                      className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                    >
                      {noteBusy ? 'جاري الحفظ...' : 'حفظ الملاحظة'}
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    لا يراها أي شخص سواك وتُحفظ مباشرة داخل حسابك في ديسكورد.
                  </p>
                  <textarea
                    rows={4}
                    maxLength={256}
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="اكتب ملاحظتك الخاصة حول هذا المستخدم..."
                    className="w-full rounded-lg bg-[#0A0A0A] border border-white/15 p-3 text-xs text-white focus:border-white focus:outline-none"
                  />
                  {noteMsg && <p className="text-[11px] text-white">{noteMsg}</p>}
                </div>
              </div>
            )}
          </div>
        )}
      </motion.section>

      {/* 2. Message Deep Link & Snowflake Date Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="surface-card rounded-2xl p-5 space-y-3">
          <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
            <Link2 className="h-4 w-4 text-white" aria-hidden="true" />
            فتح رابط رسالة في تطبيق ديسكورد مباشرة
          </h4>
          <p className="text-xs text-zinc-400">
            حوّل أي رابط رسالة إلى رابط تطبيق مباشر (<span dir="ltr" className="font-mono text-zinc-300">discord://</span>) يفتح المحادثة فوراً في تطبيقك.
          </p>
          <input
            type="text"
            dir="ltr"
            value={messageLinkInput}
            onChange={(e) => setMessageLinkInput(e.target.value)}
            placeholder="https://discord.com/channels/@me/..."
            className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
          />
          {parsedLink ? (
            <div className="rounded-lg bg-black border border-white/12 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-zinc-300">
                {parsedLink.isDm ? 'رسالة خاصة (DM)' : `سيرفر: ${parsedLink.guildId}`}
              </span>
              <a
                href={parsedLink.deepLink}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-black hover:bg-zinc-200"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                فتح بالتطبيق
              </a>
            </div>
          ) : messageLinkInput.trim() ? (
            <p className="text-[11px] text-zinc-400">أدخل رابط رسالة ديسكورد صحيح يبدأ بـ https://discord.com/channels/...</p>
          ) : null}
        </section>

        <section className="surface-card rounded-2xl p-5 space-y-3">
          <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-white" aria-hidden="true" />
            كاشف تاريخ أي معرّف ديسكورد (Snowflake ID)
          </h4>
          <p className="text-xs text-zinc-400">
            أدخل أي ID لحساب، رسالة، أو سيرفر لمعرفة تاريخ وتوقيت إنشائه بالثانية.
          </p>
          <input
            type="text"
            dir="ltr"
            value={snowflakeInput}
            onChange={(e) => setSnowflakeInput(e.target.value)}
            placeholder="مثال: 175928847299117063"
            className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
          />
          {parsedSnowflake ? (
            <div className="rounded-lg bg-black border border-white/12 p-3 grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-[10px] text-zinc-500 block">تاريخ الإنشاء</span>
                <span className="font-mono-tabular text-white font-semibold">
                  {new Date(parsedSnowflake.createdAtIso).toLocaleString('ar-EG')}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-zinc-500 block">العمر</span>
                <span className="font-mono-tabular text-white font-semibold">
                  {parsedSnowflake.ageDays.toLocaleString('en-US')} يوم
                </span>
              </div>
            </div>
          ) : snowflakeInput.trim() ? (
            <p className="text-[11px] text-zinc-400">المعرف غير صالح — يجب أن يتكون من أرقام Snowflake فقط.</p>
          ) : null}
        </section>
      </div>
    </div>
  );
};
