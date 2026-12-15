import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  KeyRound,
  Link2,
  QrCode,
  Search,
  Send,
  Shield,
  StickyNote,
  Users,
} from 'lucide-react';
import {
  DISCORD_PERMISSIONS_CATALOG,
  computeChannelEffectivePermissions,
  parseDiscordMarkdownBlocks,
  parseDiscordMessageLink,
} from '../../lib/discordTools';
import { generateQrMatrix, qrMatrixToSvg } from '../../lib/qrCode';
import type { DiscordMutualsResult, ManagedAccountSummary } from '../../lib/types';

interface UtilityCalculatorsPanelProps {
  selectedAccount: ManagedAccountSummary | null;
  authorizedFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

type CalcToolTab = 'overwrites' | 'msg_link' | 'qr_code' | 'markdown_live' | 'mutuals_notes';

const TABS: Array<{ id: CalcToolTab; label: string; icon: React.ReactNode }> = [
  { id: 'overwrites', label: 'صلاحيات القناة (Overwrites)', icon: <Shield className="h-3.5 w-3.5" /> },
  { id: 'msg_link', label: 'محلل روابط الرسائل + DeepLink', icon: <Link2 className="h-3.5 w-3.5" /> },
  { id: 'qr_code', label: 'مولّد QR Code الفوري', icon: <QrCode className="h-3.5 w-3.5" /> },
  { id: 'markdown_live', label: 'معاينة Markdown وإرسال مباشر', icon: <Eye className="h-3.5 w-3.5" /> },
  { id: 'mutuals_notes', label: 'المشتركون والملاحظات السرية', icon: <Users className="h-3.5 w-3.5" /> },
];

export const UtilityCalculatorsPanel: React.FC<UtilityCalculatorsPanelProps> = ({
  selectedAccount,
  authorizedFetch,
}) => {
  const [tab, setTab] = useState<CalcToolTab>('overwrites');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyVal = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  // 1. Overwrites Solver State
  const [baseBitfield, setBaseBitfield] = useState('1071698529857');
  const [evAllow, setEvAllow] = useState('0');
  const [evDeny, setEvDeny] = useState('2048');
  const [roleAllow, setRoleAllow] = useState('2048');
  const [roleDeny, setRoleDeny] = useState('0');
  const [memberAllow, setMemberAllow] = useState('0');
  const [memberDeny, setMemberDeny] = useState('0');

  const effectivePerms = useMemo(
    () =>
      computeChannelEffectivePermissions({
        baseRoleBitfields: [baseBitfield],
        everyoneAllow: evAllow,
        everyoneDeny: evDeny,
        roleOverwrites: [{ allow: roleAllow, deny: roleDeny }],
        memberAllow,
        memberDeny,
      }),
    [baseBitfield, evAllow, evDeny, roleAllow, roleDeny, memberAllow, memberDeny]
  );

  // 2. Message Link Analyzer
  const [msgLinkInput, setMsgLinkInput] = useState(
    'https://discord.com/channels/613425648685547541/613425648685547543/1200000000000000000'
  );
  const parsedLink = useMemo(() => parseDiscordMessageLink(msgLinkInput), [msgLinkInput]);

  // 3. QR Code Generator
  const [qrInput, setQrInput] = useState('https://discord.gg/discord-developers');
  const qrMatrix = useMemo(() => generateQrMatrix(qrInput.trim()), [qrInput]);
  const qrSvg = useMemo(() => (qrMatrix ? qrMatrixToSvg(qrMatrix) : null), [qrMatrix]);

  const handleDownloadQrPng = () => {
    if (!qrMatrix) return;
    const scale = 12;
    const quiet = 3;
    const total = (qrMatrix.size + quiet * 2) * scale;
    const canvas = document.createElement('canvas');
    canvas.width = total;
    canvas.height = total;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, total, total);
    ctx.fillStyle = '#000000';
    for (let r = 0; r < qrMatrix.size; r += 1) {
      for (let c = 0; c < qrMatrix.size; c += 1) {
        if (qrMatrix.modules[r][c]) {
          ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
    }
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = 'damnit-qrcode.png';
    a.click();
  };

  // 4. Markdown Live Preview + Quick Send
  const [mdText, setMdText] = useState(
    '# إعلان مهم في السيرفر\n> تجربة تنسيق **Markdown** الكامل مع `كود سريع` و ||نص مخفي||\n\n- النقطة الأولى للترتيب\n- النقطة الثانية للتوضيح\n-# ملاحظة سفلية صغيرة أنيقة'
  );
  const [mdChannelId, setMdChannelId] = useState('');
  const [mdSending, setMdSending] = useState(false);
  const [mdStatus, setMdStatus] = useState<string | null>(null);
  const mdBlocks = useMemo(() => parseDiscordMarkdownBlocks(mdText), [mdText]);

  const handleQuickSendMarkdown = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount || !mdChannelId.trim() || !mdText.trim()) return;
    setMdSending(true);
    setMdStatus(null);
    try {
      const res = await authorizedFetch('/api/tools/channel-send-quick', {
        method: 'POST',
        body: JSON.stringify({
          accountId: selectedAccount.id,
          channelId: mdChannelId.trim(),
          content: mdText.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر الإرسال للقناة.');
      setMdStatus('تم نشر النص المنسق في القناة بنجاح!');
    } catch (err) {
      setMdStatus(err instanceof Error ? err.message : 'تعذر الإرسال.');
    } finally {
      setMdSending(false);
    }
  };

  // 5. Mutuals & Secret Discord Notes
  const [targetUserId, setTargetUserId] = useState('');
  const [mutuals, setMutuals] = useState<DiscordMutualsResult | null>(null);
  const [noteText, setNoteText] = useState('');
  const [mutualsBusy, setMutualsBusy] = useState(false);
  const [noteBusy, setNoteBusy] = useState(false);
  const [mutualsErr, setMutualsErr] = useState<string | null>(null);
  const [noteToast, setNoteToast] = useState<string | null>(null);

  const handleInspectMutualsAndNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount || !targetUserId.trim()) return;
    setMutualsBusy(true);
    setMutualsErr(null);
    setNoteToast(null);
    try {
      const uid = targetUserId.trim();
      const [mutRes, noteRes] = await Promise.all([
        authorizedFetch(
          `/api/tools/user-mutuals?userId=${encodeURIComponent(uid)}&accountId=${encodeURIComponent(selectedAccount.id)}`
        ),
        authorizedFetch(
          `/api/tools/user-note?userId=${encodeURIComponent(uid)}&accountId=${encodeURIComponent(selectedAccount.id)}`
        ),
      ]);
      const mutData = (await mutRes.json()) as { mutuals?: DiscordMutualsResult; error?: string };
      if (!mutRes.ok || !mutData.mutuals) {
        throw new Error(mutData.error ?? 'تعذر فحص السيرفرات والأصدقاء المشتركين.');
      }
      setMutuals(mutData.mutuals);
      if (noteRes.ok) {
        const nd = (await noteRes.json()) as { note?: string };
        setNoteText(nd.note ?? '');
      }
    } catch (err) {
      setMutualsErr(err instanceof Error ? err.message : 'تعذر الفحص.');
      setMutuals(null);
    } finally {
      setMutualsBusy(false);
    }
  };

  const handleSaveNote = async () => {
    if (!selectedAccount || !targetUserId.trim()) return;
    setNoteBusy(true);
    setNoteToast(null);
    try {
      const res = await authorizedFetch('/api/tools/user-note', {
        method: 'PUT',
        body: JSON.stringify({
          accountId: selectedAccount.id,
          userId: targetUserId.trim(),
          note: noteText,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر حفظ الملاحظة.');
      setNoteToast('تم حفظ الملاحظة السرية في حسابك على ديسكورد.');
    } catch (err) {
      setNoteToast(err instanceof Error ? err.message : 'تعذر حفظ الملاحظة.');
    } finally {
      setNoteBusy(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="utility-calculators-panel">
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-white" aria-hidden="true" />
              حاسبات الصلاحيات والروابط، QR، الـ Markdown، والمشتركين
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              أدوات يومية ذكية: حل تعارض صلاحيات القنوات، فك روابط الرسائل، إنشاء QR فوري، وكشف المشتركين والملاحظات.
            </p>
          </div>
          <span className="text-[11px] font-mono text-zinc-400" dir="ltr">
            5 SMART TOOLS
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 pt-2 border-t border-white/10">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-testid={`calc-tool-tab-${t.id}`}
                onClick={() => setTab(t.id)}
                className={`relative rounded-lg px-3 py-2.5 text-right text-xs font-semibold transition-colors overflow-hidden flex items-center gap-2 ${
                  active
                    ? 'text-black'
                    : 'bg-black border border-white/12 text-zinc-300 hover:text-white hover:border-white/30'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="calcToolsTabBg"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5 min-w-0 truncate">
                  {t.icon}
                  <span className="truncate">{t.label}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <AnimatePresence mode="wait">
        <motion.section
          key={tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
          className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5"
        >
          {/* 1. Channel Overwrites Effective Permissions Solver */}
          {tab === 'overwrites' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <h4 className="font-display text-sm font-bold text-white">
                    حاسبة الصلاحيات الفعلية داخل القنوات (Channel Overwrites Solver)
                  </h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    تطبق تراتبية ديسكورد الرسمية: الرتب الأساسية ← استثناء @everyone ← استثناءات الرتب ← استثناء العضو.
                  </p>
                </div>
                <span className="rounded-lg bg-black border border-white/25 px-3 py-1.5 text-xs font-mono text-white" dir="ltr">
                  Effective: {effectivePerms.bitfield}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl bg-black border border-white/12 p-3.5 space-y-2">
                  <label htmlFor="ov-base" className="block text-[11px] font-bold text-white">
                    صلاحيات الرتب بالسيرفر (Base)
                  </label>
                  <input
                    id="ov-base"
                    type="text"
                    dir="ltr"
                    value={baseBitfield}
                    onChange={(e) => setBaseBitfield(e.target.value)}
                    className="w-full rounded-lg bg-[#0A0A0A] border border-white/15 px-3 py-2 text-xs font-mono text-white text-left"
                  />
                </div>
                <div className="rounded-xl bg-black border border-white/12 p-3.5 space-y-2">
                  <span className="block text-[11px] font-bold text-white">@everyone (Allow / Deny)</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      aria-label="everyone allow"
                      value={evAllow}
                      onChange={(e) => setEvAllow(e.target.value)}
                      placeholder="Allow"
                      className="rounded-lg bg-[#0A0A0A] border border-white/15 px-2.5 py-2 text-xs font-mono text-white text-left"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      aria-label="everyone deny"
                      value={evDeny}
                      onChange={(e) => setEvDeny(e.target.value)}
                      placeholder="Deny"
                      className="rounded-lg bg-[#0A0A0A] border border-white/15 px-2.5 py-2 text-xs font-mono text-white text-left"
                    />
                  </div>
                </div>
                <div className="rounded-xl bg-black border border-white/12 p-3.5 space-y-2">
                  <span className="block text-[11px] font-bold text-white">الرتب بالقناة (Allow / Deny)</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      aria-label="role allow"
                      value={roleAllow}
                      onChange={(e) => setRoleAllow(e.target.value)}
                      placeholder="Allow"
                      className="rounded-lg bg-[#0A0A0A] border border-white/15 px-2.5 py-2 text-xs font-mono text-white text-left"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      aria-label="role deny"
                      value={roleDeny}
                      onChange={(e) => setRoleDeny(e.target.value)}
                      placeholder="Deny"
                      className="rounded-lg bg-[#0A0A0A] border border-white/15 px-2.5 py-2 text-xs font-mono text-white text-left"
                    />
                  </div>
                </div>
                <div className="rounded-xl bg-black border border-white/12 p-3.5 space-y-2">
                  <span className="block text-[11px] font-bold text-white">تخصيص العضو (Allow / Deny)</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      aria-label="member allow"
                      value={memberAllow}
                      onChange={(e) => setMemberAllow(e.target.value)}
                      placeholder="Allow"
                      className="rounded-lg bg-[#0A0A0A] border border-white/15 px-2.5 py-2 text-xs font-mono text-white text-left"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      aria-label="member deny"
                      value={memberDeny}
                      onChange={(e) => setMemberDeny(e.target.value)}
                      placeholder="Deny"
                      className="rounded-lg bg-[#0A0A0A] border border-white/15 px-2.5 py-2 text-xs font-mono text-white text-left"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-black border border-white/12 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">
                    النتيجة النهائية ({effectivePerms.allowedKeys.length} صلاحية مفعلة)
                  </span>
                  {effectivePerms.isAdmin && (
                    <span className="rounded border border-white/30 bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white">
                      ADMINISTRATOR OVERRIDE
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                  {DISCORD_PERMISSIONS_CATALOG.map((p) => {
                    const allowed = effectivePerms.allowedKeys.includes(p.key);
                    return (
                      <div
                        key={p.key}
                        className={`rounded-lg border px-2.5 py-2 text-[11px] truncate ${
                          allowed
                            ? 'border-white/30 bg-white/10 text-white font-semibold'
                            : 'border-white/8 bg-[#0A0A0A] text-zinc-500 line-through'
                        }`}
                      >
                        {p.labelAr}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 2. Message Link Parser & Deep-Link Builder */}
          {tab === 'msg_link' && (
            <div className="space-y-4">
              <div className="pb-3 border-b border-white/10">
                <h4 className="font-display text-sm font-bold text-white">
                  محلل روابط رسائل ديسكورد وصانع روابط الفتح المباشر (discord://)
                </h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  الصق أي رابط رسالة ديسكورد لاستخراج معرّفات السيرفر والقناة والرسالة وتاريخ إرسالها مع رابط يفتح تطبيق ديسكورد فوراً.
                </p>
              </div>

              <input
                type="url"
                dir="ltr"
                value={msgLinkInput}
                onChange={(e) => setMsgLinkInput(e.target.value)}
                placeholder="https://discord.com/channels/GUILD_ID/CHANNEL_ID/MESSAGE_ID"
                className="w-full rounded-lg bg-black border border-white/15 px-3.5 py-2.5 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
              />

              {parsedLink ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-lg bg-black border border-white/12 p-3">
                      <span className="text-[11px] text-zinc-400 block">السيرفر</span>
                      <span className="font-mono text-white mt-1 block" dir="ltr">
                        {parsedLink.isDm ? 'DM (@me)' : parsedLink.guildId}
                      </span>
                    </div>
                    <div className="rounded-lg bg-black border border-white/12 p-3">
                      <span className="text-[11px] text-zinc-400 block">القناة (Channel ID)</span>
                      <span className="font-mono text-white mt-1 block" dir="ltr">
                        {parsedLink.channelId}
                      </span>
                    </div>
                    <div className="rounded-lg bg-black border border-white/12 p-3">
                      <span className="text-[11px] text-zinc-400 block">الرسالة (Message ID)</span>
                      <span className="font-mono text-white mt-1 block" dir="ltr">
                        {parsedLink.messageId}
                      </span>
                    </div>
                    <div className="rounded-lg bg-black border border-white/12 p-3">
                      <span className="text-[11px] text-zinc-400 block">تاريخ الإرسال</span>
                      <span className="font-mono text-white mt-1 block" dir="ltr">
                        {parsedLink.createdAtIso
                          ? new Date(parsedLink.createdAtIso).toLocaleString('en-CA')
                          : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-black border border-white/15 p-4 flex flex-wrap items-center justify-between gap-3">
                    <code dir="ltr" className="text-xs font-mono text-zinc-200 break-all">
                      {parsedLink.deepLink}
                    </code>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void copyVal('deep-link', parsedLink.deepLink)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-black hover:bg-zinc-200"
                      >
                        {copiedKey === 'deep-link' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        نسخ Deep-Link
                      </button>
                      <a
                        href={parsedLink.deepLink}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/8 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        فتح بالتطبيق
                      </a>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-amber-300">أدخل رابط رسالة ديسكورد صحيحاً لتحليله.</p>
              )}
            </div>
          )}

          {/* 3. Instant QR Code Generator */}
          {tab === 'qr_code' && (
            <div className="space-y-5">
              <div className="pb-3 border-b border-white/10">
                <h4 className="font-display text-sm font-bold text-white">
                  مولّد باركود QR Code الفوري (دعوات السيرفرات، البوتات، والروابط)
                </h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  حوّل أي رابط دعوة أو حساب أو نص إلى رمز QR عالي الدقة قابل للمسح بالكاميرا والتحميل كـ SVG أو PNG.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-7 space-y-4">
                  <input
                    type="text"
                    dir="ltr"
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    placeholder="https://discord.gg/..."
                    className="w-full rounded-lg bg-black border border-white/15 px-3.5 py-2.5 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
                  />

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!qrMatrix}
                      onClick={handleDownloadQrPng}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                    >
                      <Download className="h-3.5 w-3.5" />
                      تحميل صورة PNG
                    </button>
                    {qrSvg && (
                      <button
                        type="button"
                        onClick={() => void copyVal('qr-svg', qrSvg)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/8 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15"
                      >
                        {copiedKey === 'qr-svg' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        نسخ كود SVG
                      </button>
                    )}
                  </div>
                </div>

                <div className="md:col-span-5 flex justify-center">
                  {qrMatrix ? (
                    <div className="rounded-2xl bg-white p-4 border border-white/30 shadow-2xl">
                      <svg
                        viewBox={`0 0 ${qrMatrix.size + 4} ${qrMatrix.size + 4}`}
                        className="h-44 w-44"
                        role="img"
                        aria-label="رمز QR الناتج"
                      >
                        <rect width={qrMatrix.size + 4} height={qrMatrix.size + 4} fill="#ffffff" />
                        {qrMatrix.modules.map((row, r) =>
                          row.map((on, c) =>
                            on ? (
                              <rect key={`${r}-${c}`} x={c + 2} y={r + 2} width={1} height={1} fill="#000000" />
                            ) : null
                          )
                        )}
                      </svg>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-black border border-white/12 p-6 text-xs text-zinc-400">
                      أدخل نصاً أو رابطاً (حتى 150 حرف) لتوليد الباركود.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 4. Discord Markdown Live Studio + Channel Sender */}
          {tab === 'markdown_live' && (
            <div className="space-y-4">
              <div className="pb-3 border-b border-white/10">
                <h4 className="font-display text-sm font-bold text-white">
                  استوديو المعاينة الحية لـ Markdown ديسكورد + إرسال مباشر للقناة
                </h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  عاين العناوين (#، ##)، النص الفرعي (-#)، الاقتباسات (&gt;)، النص المخفي (||)، والخط العريض تماماً مثل ديسكورد.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <form onSubmit={handleQuickSendMarkdown} className="lg:col-span-6 space-y-3">
                  <textarea
                    rows={7}
                    value={mdText}
                    onChange={(e) => setMdText(e.target.value)}
                    className="w-full rounded-lg bg-black border border-white/15 p-3 text-xs text-white focus:border-white focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={mdChannelId}
                      onChange={(e) => setMdChannelId(e.target.value)}
                      placeholder="Channel ID للإرسال المباشر (اختياري)"
                      className="flex-1 rounded-lg bg-black border border-white/15 px-3 py-2 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={mdSending || !selectedAccount || !mdChannelId.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {mdSending ? 'جاري النشر...' : 'نشر بالقناة'}
                    </button>
                  </div>
                  {mdStatus && <p className="text-xs text-white font-semibold">{mdStatus}</p>}
                </form>

                <div className="lg:col-span-6 rounded-xl bg-[#313338] border border-white/12 p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold text-zinc-300 border-b border-white/10 pb-2 mb-2">
                    معاينة شكل الرسالة داخل ديسكورد
                  </p>
                  {mdBlocks.map((blk, i) => {
                    const inlineNodes = blk.tokens.map((tk, j) => {
                      if (tk.kind === 'bold') return <strong key={j} className="font-bold text-white">{tk.value}</strong>;
                      if (tk.kind === 'italic') return <em key={j} className="italic">{tk.value}</em>;
                      if (tk.kind === 'code')
                        return (
                          <code key={j} className="rounded bg-[#1e1f22] px-1.5 py-0.5 text-[11px] font-mono text-zinc-200">
                            {tk.value}
                          </code>
                        );
                      if (tk.kind === 'spoiler')
                        return (
                          <span key={j} className="rounded bg-[#1e1f22] px-1.5 py-0.5 text-zinc-300 border border-white/10">
                            {tk.value}
                          </span>
                        );
                      return <React.Fragment key={j}>{tk.value}</React.Fragment>;
                    });

                    if (blk.blockType === 'h1') return <h4 key={i} className="text-lg font-extrabold text-white">{inlineNodes}</h4>;
                    if (blk.blockType === 'h2') return <h5 key={i} className="text-base font-bold text-white">{inlineNodes}</h5>;
                    if (blk.blockType === 'h3') return <h6 key={i} className="text-sm font-bold text-white">{inlineNodes}</h6>;
                    if (blk.blockType === 'subtext') return <p key={i} className="text-[11px] text-zinc-400">{inlineNodes}</p>;
                    if (blk.blockType === 'quote')
                      return (
                        <blockquote key={i} className="border-r-4 border-zinc-400 pr-2.5 text-xs text-zinc-200">
                          {inlineNodes}
                        </blockquote>
                      );
                    if (blk.blockType === 'list')
                      return (
                        <p key={i} className="text-xs text-zinc-100 pr-2">
                          • {inlineNodes}
                        </p>
                      );
                    return <p key={i} className="text-xs text-zinc-100 min-h-[14px]">{inlineNodes}</p>;
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 5. Mutual Servers / Friends & Secret User Notes */}
          {tab === 'mutuals_notes' && (
            <div className="space-y-5">
              <div className="pb-3 border-b border-white/10">
                <h4 className="font-display text-sm font-bold text-white">
                  كاشف السيرفرات والأصدقاء المشتركين + مدير الملاحظات السرية (Discord Notes)
                </h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  أدخل User ID لأي شخص تشارك معه بسيرفر لمعرفة السيرفرات والأصدقاء المشتركين وتعديل ملاحظتك الخاصة عليه.
                </p>
              </div>

              {!selectedAccount ? (
                <p className="text-xs text-zinc-400">اربط حساب ديسكورد أولاً لاستخدام هذه الأداة.</p>
              ) : (
                <>
                  <form onSubmit={handleInspectMutualsAndNote} className="flex flex-wrap gap-2.5">
                    <input
                      type="text"
                      dir="ltr"
                      value={targetUserId}
                      onChange={(e) => setTargetUserId(e.target.value)}
                      placeholder="User ID للشخص المستهدف..."
                      className="flex-1 min-w-[220px] rounded-lg bg-black border border-white/15 px-3.5 py-2.5 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={mutualsBusy || !targetUserId.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                    >
                      <Search className="h-3.5 w-3.5" />
                      {mutualsBusy ? 'جاري الفحص...' : 'كشف المشتركين والملاحظة'}
                    </button>
                  </form>

                  {mutualsErr && <p role="alert" className="text-xs text-red-400">{mutualsErr}</p>}

                  {mutuals && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                      <div className="lg:col-span-7 rounded-xl bg-black border border-white/12 p-4 space-y-4">
                        <div className="flex items-center gap-3 pb-3 border-b border-white/10">
                          <img
                            src={mutuals.avatarUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                            alt={mutuals.username}
                            referrerPolicy="no-referrer"
                            className="h-11 w-11 rounded-full object-cover border border-white/25"
                          />
                          <div>
                            <p className="text-sm font-bold text-white">{mutuals.globalName}</p>
                            <p className="text-xs text-zinc-400 font-mono" dir="ltr">@{mutuals.username}</p>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <h5 className="text-xs font-bold text-white">
                            السيرفرات المشتركة ({mutuals.mutualGuilds.length})
                          </h5>
                          <div className="flex flex-wrap gap-2">
                            {mutuals.mutualGuilds.length === 0 ? (
                              <span className="text-xs text-zinc-500">لا توجد سيرفرات مشتركة.</span>
                            ) : (
                              mutuals.mutualGuilds.map((g) => (
                                <span
                                  key={g.id}
                                  className="rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1 text-xs text-zinc-200"
                                >
                                  {g.name} {g.nick ? `(${g.nick})` : ''}
                                </span>
                              ))
                            )}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <h5 className="text-xs font-bold text-white">
                            الأصدقاء المشتركون ({mutuals.mutualFriends.length})
                          </h5>
                          <div className="flex flex-wrap gap-2">
                            {mutuals.mutualFriends.length === 0 ? (
                              <span className="text-xs text-zinc-500">لا يوجد أصدقاء مشتركون.</span>
                            ) : (
                              mutuals.mutualFriends.map((f) => (
                                <span
                                  key={f.id}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1 text-xs text-zinc-200"
                                >
                                  {f.globalName} (@{f.username})
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="lg:col-span-5 rounded-xl bg-black border border-white/12 p-4 space-y-3">
                        <h5 className="text-xs font-bold text-white flex items-center gap-1.5">
                          <StickyNote className="h-3.5 w-3.5" />
                          الملاحظة السرية على ديسكورد (حتى 256 حرف)
                        </h5>
                        <textarea
                          rows={4}
                          maxLength={256}
                          value={noteText}
                          onChange={(e) => setNoteText(e.target.value)}
                          placeholder="اكتب ملاحظتك الخاصة حول هذا الحساب..."
                          className="w-full rounded-lg bg-[#0A0A0A] border border-white/15 p-3 text-xs text-white focus:border-white focus:outline-none"
                        />
                        {noteToast && <p className="text-xs text-white">{noteToast}</p>}
                        <button
                          type="button"
                          disabled={noteBusy}
                          onClick={() => void handleSaveNote()}
                          className="w-full rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                        >
                          {noteBusy ? 'جاري الحفظ...' : 'حفظ الملاحظة في ديسكورد'}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </motion.section>
      </AnimatePresence>
    </div>
  );
};
