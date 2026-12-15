import React, { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  Code2,
  Copy,
  Download,
  Globe,
  KeyRound,
  Lock,
  Plug,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Unplug,
  Upload,
  Users,
} from 'lucide-react';
import {
  generateQuestRunnerScript,
  generateWatcherBotScript,
} from '../lib/botScriptGenerator';
import { generateJavaHostFiles } from '../lib/javaHostGenerator';
import { validateDiscordTokenFormat } from '../lib/questEngine';
import { buildZipBlob } from '../lib/zipBuilder';
import type {
  AutomationLogEntry,
  BotConnectionSummary,
  DiscordOnlineStatus,
  ManagedAccountSummary,
  PresenceConfig,
  VoiceAnchorConfig,
  WorkspaceSecuritySummary,
} from '../lib/types';

interface ConnectExportViewProps {
  accounts: ManagedAccountSummary[];
  selectedAccountId: string | null;
  primaryAccountId?: string | null;
  bot: BotConnectionSummary;
  voiceConfig: VoiceAnchorConfig;
  presence: PresenceConfig;
  logs: AutomationLogEntry[];
  security?: WorkspaceSecuritySummary;
  onAddAccount: (userToken: string) => Promise<void>;
  onBulkAddAccounts?: (tokens: string[]) => Promise<{
    addedCount: number;
    failed: Array<{ preview: string; error: string }>;
  }>;
  onSelectAccount: (accountId: string) => Promise<void>;
  onSetPrimaryAccount?: (accountId: string) => Promise<void>;
  onRemoveAccount: (accountId: string) => Promise<void>;
  onConnectBot: (botToken: string) => Promise<void>;
  onDisconnectAll: () => Promise<void>;
  onReconnectAll?: () => Promise<void>;
  onQuickStatus?: (onlineStatus: DiscordOnlineStatus) => Promise<void>;
  onSaveWorkspaceNow?: () => Promise<void>;
  onExportBackup?: (passphrase: string) => Promise<void>;
  onImportBackup?: (passphrase: string, rawText: string) => Promise<string>;
  showLinkGoogle?: boolean;
  googleLoading?: boolean;
  onLinkGoogle?: () => void;
}

export const ConnectExportView: React.FC<ConnectExportViewProps> = ({
  accounts,
  selectedAccountId,
  primaryAccountId,
  bot,
  voiceConfig,
  presence,
  logs,
  security,
  onAddAccount,
  onBulkAddAccounts,
  onSelectAccount,
  onSetPrimaryAccount,
  onRemoveAccount,
  onConnectBot,
  onDisconnectAll,
  onReconnectAll,
  onQuickStatus,
  onSaveWorkspaceNow,
  onExportBackup,
  onImportBackup,
  showLinkGoogle,
  googleLoading = false,
  onLinkGoogle,
}) => {
  const [userToken, setUserToken] = useState('');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkTokensText, setBulkTokensText] = useState('');
  const [botToken, setBotToken] = useState('');

  const [userError, setUserError] = useState<string | null>(null);
  const [userSuccess, setUserSuccess] = useState<string | null>(null);
  const [botError, setBotError] = useState<string | null>(null);

  const [loadingUser, setLoadingUser] = useState(false);
  const [loadingBot, setLoadingBot] = useState(false);
  const [savingVault, setSavingVault] = useState(false);
  const [reconnectingAll, setReconnectingAll] = useState(false);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [vaultBanner, setVaultBanner] = useState<string | null>(null);

  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [copiedPingUrl, setCopiedPingUrl] = useState(false);

  const [scriptTab, setScriptTab] = useState<'java' | 'bot' | 'quests'>('java');
  const [javaFileIdx, setJavaFileIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  const keepAlivePingUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/uptime/ping` : '/api/uptime/ping';

  const selectedQuests = useMemo(() => {
    const active = accounts.find((a) => a.id === selectedAccountId) ?? accounts[0];
    return active?.quests ?? [];
  }, [accounts, selectedAccountId]);

  const javaFiles = useMemo(
    () => generateJavaHostFiles(voiceConfig, presence),
    [voiceConfig, presence]
  );

  const generatedCode = useMemo(() => {
    if (scriptTab === 'java') {
      return javaFiles[javaFileIdx]?.content ?? javaFiles[0].content;
    }
    if (scriptTab === 'bot') {
      return generateWatcherBotScript(voiceConfig);
    }
    return generateQuestRunnerScript(selectedQuests.map((q) => q.id));
  }, [scriptTab, javaFiles, javaFileIdx, voiceConfig, selectedQuests]);

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError(null);
    setUserSuccess(null);

    if (bulkMode && onBulkAddAccounts) {
      const lines = bulkTokensText
        .split(/[\n,]+/)
        .map((s) => s.trim().replace(/^"(.*)"$/, '$1'))
        .filter(Boolean);
      if (lines.length === 0) {
        setUserError('أدخل توكناً واحداً على الأقل (كل توكن في سطر).');
        return;
      }
      setLoadingUser(true);
      try {
        const res = await onBulkAddAccounts(lines);
        setBulkTokensText('');
        setUserSuccess(
          `تم ربط ${res.addedCount} حساب بنجاح${
            res.failed.length > 0 ? ` · تعذر ربط ${res.failed.length}` : '.'
          }`
        );
      } catch (err) {
        setUserError(err instanceof Error ? err.message : 'تعذر ربط الحسابات.');
      } finally {
        setLoadingUser(false);
      }
      return;
    }

    const check = validateDiscordTokenFormat(userToken, 'user');
    if (!check.valid) {
      setUserError(check.reason ?? 'توكن الحساب غير صالح.');
      return;
    }
    setLoadingUser(true);
    try {
      await onAddAccount(userToken.trim());
      setUserToken('');
      setUserSuccess('تم ربط الحساب وتشفيره وحفظه للأبد بنجاح.');
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'تعذر ربط الحساب.');
    } finally {
      setLoadingUser(false);
    }
  };

  const handleBotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBotError(null);
    const check = validateDiscordTokenFormat(botToken, 'bot');
    if (!check.valid) {
      setBotError(check.reason ?? 'توكن البوت غير صالح.');
      return;
    }
    setLoadingBot(true);
    try {
      await onConnectBot(botToken.trim());
      setBotToken('');
    } catch (err) {
      setBotError(err instanceof Error ? err.message : 'تعذر ربط البوت.');
    } finally {
      setLoadingBot(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownload = () => {
    if (scriptTab === 'java') {
      const zipBlob = buildZipBlob(javaFiles);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'damnit-java-host.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return;
    }
    const filename =
      scriptTab === 'bot' ? 'discord-sentinel-bot.mjs' : 'quest-auto-runner.mjs';
    const blob = new Blob([generatedCode], { type: 'text/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const anyConnected = accounts.length > 0 || bot.connected;

  const handleSaveVault = async () => {
    if (!onSaveWorkspaceNow) return;
    setSavingVault(true);
    setVaultBanner(null);
    try {
      await onSaveWorkspaceNow();
      setVaultBanner('تم تأكيد حفظ جميع التوكنات والإعدادات داخل الخزنة المشفرة للأبد.');
    } catch (err) {
      setVaultBanner(err instanceof Error ? err.message : 'تعذر تأكيد الحفظ.');
    } finally {
      setSavingVault(false);
    }
  };

  const handleReconnectAllClick = async () => {
    if (!onReconnectAll) return;
    setReconnectingAll(true);
    setVaultBanner(null);
    try {
      await onReconnectAll();
      setVaultBanner('تم تحديث وتثبيت اتصال 24/7 لجميع الحسابات والبوت.');
    } catch (err) {
      setVaultBanner(err instanceof Error ? err.message : 'تعذر إعادة الاتصال.');
    } finally {
      setReconnectingAll(false);
    }
  };

  const handleCopyPingUrl = async () => {
    try {
      await navigator.clipboard.writeText(keepAlivePingUrl);
      setCopiedPingUrl(true);
      setTimeout(() => setCopiedPingUrl(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleExportVaultFile = async () => {
    if (!onExportBackup) return;
    setBackupError(null);
    setBackupMsg(null);
    setBackupBusy(true);
    try {
      await onExportBackup(backupPassphrase);
      setBackupMsg('تم تنزيل ملف النسخة الاحتياطية المشفرة (.damnit) بنجاح.');
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'تعذر تصدير النسخة الاحتياطية.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportVaultFile = async (file: File) => {
    if (!onImportBackup) return;
    setBackupError(null);
    setBackupMsg(null);
    setBackupBusy(true);
    try {
      const text = await file.text();
      const summary = await onImportBackup(backupPassphrase, text);
      setBackupMsg(summary);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'تعذر استيراد النسخة الاحتياطية.');
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="surface-card rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-white shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-bold text-white">
                  خزنة الأمان والمزامنة السحابية (جوجل + ديسكورد) 24/7
                </h2>
                <span className="text-[11px] font-mono text-zinc-200">
                  · {security?.cipherSuite || 'AES-256-GCM'}
                </span>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                توكناتك وإعداداتك وتقدمك تُشفَّر وتُحفظ سحابياً عند الدخول بجوجل وديسكورد معاً لتُستعاد فوراً من أي متصفح أو جهاز.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onSaveWorkspaceNow && (
              <button
                type="button"
                disabled={savingVault}
                onClick={() => void handleSaveVault()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {savingVault ? 'جاري الحفظ...' : 'حفظ فوري للأبد'}
              </button>
            )}
            {anyConnected && onReconnectAll && (
              <button
                type="button"
                disabled={reconnectingAll}
                onClick={() => void handleReconnectAllClick()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${reconnectingAll ? 'animate-spin' : ''}`} aria-hidden="true" />
                تثبيت اتصال 24/7
              </button>
            )}
            {anyConnected && (
              <button
                type="button"
                onClick={() => void onDisconnectAll()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 whitespace-nowrap"
              >
                <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
                فصل وحذف الكل
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-white/10 text-xs">
          <div className="rounded-lg bg-black border border-white/10 px-3 py-2">
            <span className="text-[11px] text-zinc-400 block">التوكنات المحفوظة</span>
            <span className="font-mono-tabular font-semibold text-white">
              {security?.savedAccountsCount ?? accounts.length} حساب
            </span>
          </div>
          <div className="rounded-lg bg-black border border-white/10 px-3 py-2">
            <span className="text-[11px] text-zinc-400 block">حماية الخزنة</span>
            <span className="font-semibold text-white">مشفّر ومعزول</span>
          </div>
          <div className="rounded-lg bg-black border border-white/10 px-3 py-2">
            <span className="text-[11px] text-zinc-400 block">وضع الثبات الدائم</span>
            <span className="font-semibold text-white">
              {presence.keepAlive247 !== false ? 'نشط 24/7' : 'اعتيادي'}
            </span>
          </div>
          <div className="rounded-lg bg-black border border-white/10 px-3 py-2">
            <span className="text-[11px] text-zinc-400 block">آخر حفظ سحابي/مشفر</span>
            <span className="font-mono-tabular text-zinc-200 truncate block">
              {security?.lastSavedAt
                ? new Date(security.lastSavedAt).toLocaleTimeString('ar-EG', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'تلقائي'}
            </span>
          </div>
        </div>

        {vaultBanner && (
          <p className="text-xs text-white font-medium">{vaultBanner}</p>
        )}

        {/* 24/7 Keep-Alive Endpoint + Portable Encrypted .damnit Vault */}
        <div className="pt-3 border-t border-white/10 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg bg-black border border-white/10 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                رابط الثبات الدائم 24/7 (Keep-Alive Ping)
              </span>
              <button
                type="button"
                onClick={() => void handleCopyPingUrl()}
                className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-white hover:bg-white/10"
              >
                {copiedPingUrl ? (
                  <>
                    <Check className="h-3 w-3 text-white" aria-hidden="true" />
                    تم النسخ
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    نسخ الرابط
                  </>
                )}
              </button>
            </div>
            <p
              dir="ltr"
              className="rounded bg-[#0A0A0A] border border-white/10 px-2.5 py-1.5 text-[11px] font-mono text-zinc-300 truncate text-left"
            >
              {keepAlivePingUrl}
            </p>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              أضف هذا الرابط في <span dir="ltr">UptimeRobot</span> أو <span dir="ltr">cron-job.org</span> مجاناً كل 5 دقائق لمنع خمول السيرفر السحابي وإبقاء حساباتك متصلة 24/7 حتى بعد إغلاق المتصفح.
            </p>
          </div>

          <div className="rounded-lg bg-black border border-white/10 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                نسخة احتياطية مشفرة محمولة (.damnit)
              </span>
              {showLinkGoogle && onLinkGoogle && (
                <button
                  type="button"
                  disabled={googleLoading}
                  onClick={onLinkGoogle}
                  className="rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20 disabled:opacity-50"
                >
                  {googleLoading ? 'جاري الربط...' : 'ربط جوجل للمزامنة'}
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                autoComplete="off"
                value={backupPassphrase}
                onChange={(e) => setBackupPassphrase(e.target.value)}
                placeholder="كلمة مرور حماية الملف (4+ أحرف)"
                className="flex-1 min-w-[170px] rounded-md bg-[#0A0A0A] border border-white/12 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
              />
              {onExportBackup && (
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() => void handleExportVaultFile()}
                  className="inline-flex items-center gap-1 rounded-md bg-white px-3 py-1.5 text-[11px] font-semibold text-black hover:bg-zinc-200 disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  تصدير
                </button>
              )}
              {onImportBackup && (
                <label className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-white/10 cursor-pointer whitespace-nowrap">
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  استيراد
                  <input
                    type="file"
                    accept=".damnit,.json"
                    className="sr-only"
                    disabled={backupBusy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleImportVaultFile(f);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
              )}
            </div>
            {backupMsg && <p className="text-[11px] text-white">{backupMsg}</p>}
            {backupError && <p className="text-[11px] text-red-400">{backupError}</p>}
          </div>
        </div>
      </div>

      {/* Add User Account + Official Bot Token */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form
          onSubmit={handleAccountSubmit}
          className="rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-4 flex flex-col justify-between"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-white" aria-hidden="true" />
                إضافة حساب ديسكورد (أساسي أو إضافي)
              </h3>
              <div className="flex items-center gap-2">
                {onBulkAddAccounts && (
                  <button
                    type="button"
                    onClick={() => {
                      setBulkMode((v) => !v);
                      setUserError(null);
                      setUserSuccess(null);
                    }}
                    className="rounded border border-white/15 bg-black px-2 py-0.5 text-[11px] text-zinc-300 hover:text-white"
                  >
                    {bulkMode ? 'حساب واحد' : 'إضافة جماعية'}
                  </button>
                )}
                <span className="text-xs font-medium text-zinc-400 whitespace-nowrap shrink-0">
                  {accounts.length} مربوط
                </span>
              </div>
            </div>
            <p className="text-xs text-zinc-400">
              أول حساب يصبح أساسياً تلقائياً؛ وتُضاف الحسابات اللاحقة كحسابات فرعية للمهام والرومات بالتوازي.
            </p>
            <div>
              <label htmlFor="user-token-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
                {bulkMode ? 'قائمة توكنات ديسكورد (كل توكن في سطر)' : 'توكن حساب ديسكورد'}
              </label>
              {bulkMode ? (
                <textarea
                  id="user-token-input"
                  rows={3}
                  value={bulkTokensText}
                  onChange={(e) => setBulkTokensText(e.target.value)}
                  placeholder="الصق حتى 10 توكنات هنا (كل توكن في سطر منفصل)..."
                  className="w-full rounded-lg bg-black border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                />
              ) : (
                <input
                  id="user-token-input"
                  type="password"
                  autoComplete="off"
                  value={userToken}
                  onChange={(e) => setUserToken(e.target.value)}
                  placeholder="الصق توكن الحساب هنا..."
                  className="w-full rounded-lg bg-black border border-white/10 px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                />
              )}
            </div>
            {userError && (
              <p role="alert" className="text-xs text-red-400 font-medium">
                {userError}
              </p>
            )}
            {userSuccess && (
              <p className="text-xs text-white font-medium">{userSuccess}</p>
            )}
          </div>
          <button
            type="submit"
            disabled={loadingUser}
            className="w-full rounded-lg bg-white px-4 py-2.5 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50"
          >
            {loadingUser
              ? 'جاري الربط والتشفير...'
              : bulkMode
                ? 'ربط جميع التوكنات الآن'
                : 'إضافة وربط الحساب الآن'}
          </button>
        </form>

        <form
          onSubmit={handleBotSubmit}
          className="rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-4 flex flex-col justify-between"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                <Plug className="h-4 w-4 text-white" aria-hidden="true" />
                بوت الثبات الصوتي (Bot)
              </h3>
              <span
                className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                  bot.connected ? 'text-white' : 'text-zinc-400'
                }`}
              >
                {bot.connected ? bot.username : 'اختياري'}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              بوت رسمي من بوابة مطوري ديسكورد للثبات الدائم في الروم الصوتي 24/7 ومراقبة السيرفر.
            </p>
            <div>
              <label htmlFor="bot-token-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
                توكن البوت (Bot Token)
              </label>
              <input
                id="bot-token-input"
                type="password"
                autoComplete="off"
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
                placeholder="أدخل توكن البوت..."
                className="w-full rounded-lg bg-black border border-white/10 px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
              />
            </div>
            {botError && (
              <p role="alert" className="text-xs text-red-400 font-medium">
                {botError}
              </p>
            )}
          </div>
          <button
            type="submit"
            disabled={loadingBot}
            className="w-full rounded-lg border border-white/12 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50"
          >
            {loadingBot ? 'جاري التفعيل...' : 'تفعيل البوت في الخادم'}
          </button>
        </form>
      </div>

      {/* Connected Accounts List + Live 24/7 Gateway Health */}
      {accounts.length > 0 && (
        <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                <Users className="h-4 w-4 text-white" aria-hidden="true" />
                الحسابات المتصلة 24/7 حالياً
              </h3>
              <span className="text-xs text-zinc-400 font-mono-tabular">
                ({accounts.length} حساب)
              </span>
            </div>

            {onQuickStatus && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'online', label: 'متصل' },
                    { id: 'idle', label: 'بالخارج' },
                    { id: 'dnd', label: 'مشغول' },
                    { id: 'invisible', label: 'مخفي' },
                  ] as Array<{ id: DiscordOnlineStatus; label: string }>
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => void onQuickStatus(st.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      presence.onlineStatus === st.id
                        ? 'bg-white text-black'
                        : 'border border-white/12 bg-black text-zinc-300 hover:text-white'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="divide-y divide-white/12">
            {accounts.map((acc) => {
              const isSelected = acc.id === selectedAccountId;
              const isPrimary =
                acc.id === primaryAccountId ||
                acc.role === 'primary' ||
                (!primaryAccountId && accounts[0]?.id === acc.id);
              return (
                <div
                  key={acc.id}
                  className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={
                        acc.avatarUrl ||
                        '/assets/aistudio/damnit_avatar_3_4048e908.gif'
                      }
                      alt={acc.username}
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 rounded-full object-cover border border-white/15 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate flex flex-wrap items-center gap-2">
                        <span>{acc.globalName || acc.username}</span>
                        <span
                          className={`text-[11px] font-semibold ${
                            isPrimary ? 'text-white' : 'text-zinc-400'
                          }`}
                        >
                          · {isPrimary ? 'حساب أساسي (القيادة والحالة)' : 'حساب فرعي (مهام وصوت)'}
                        </span>
                      </p>
                      <p className="text-xs text-zinc-400 truncate flex flex-wrap items-center gap-1.5">
                        <span dir="ltr">@{acc.username}</span>
                        <span>· {acc.quests.length} مهمة</span>
                        <span
                          className={
                            acc.gatewayStatus === 'ready'
                              ? 'text-white font-medium inline-flex items-center gap-1'
                              : acc.gatewayStatus === 'error'
                                ? 'text-red-400'
                                : 'text-amber-300'
                          }
                        >
                          <Activity className="h-3 w-3 inline" aria-hidden="true" />
                          {acc.gatewayStatus === 'ready'
                            ? `أونلاين 24/7${acc.voiceConnected ? ' + فويس AFK' : ''}${typeof acc.gatewayPingMs === 'number' ? ` · ${acc.gatewayPingMs}ms` : ''}`
                            : acc.gatewayStatus === 'error'
                              ? 'يتطلب تجديد التوكن'
                              : 'جاري المزامنة'}
                        </span>
                        {(acc.safePacingActive || acc.rateLimitedUntil) && (
                          <span className={acc.rateLimitedUntil ? 'text-amber-300' : 'text-zinc-200'}>
                            · {acc.rateLimitedUntil ? 'تبريد حماية نشط' : 'درع الليميت نشط'}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isPrimary && onSetPrimaryAccount && (
                      <button
                        type="button"
                        disabled={promotingId === acc.id}
                        onClick={async () => {
                          setPromotingId(acc.id);
                          try {
                            await onSetPrimaryAccount(acc.id);
                          } finally {
                            setPromotingId(null);
                          }
                        }}
                        className="rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50 whitespace-nowrap"
                      >
                        {promotingId === acc.id ? 'جاري الترقية...' : 'تعيين كأساسي'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void onSelectAccount(acc.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                        isSelected
                          ? 'bg-white text-black'
                          : 'border border-white/12 bg-white/5 text-zinc-200 hover:bg-white/10'
                      }`}
                    >
                      {isSelected ? 'الحساب النشط' : 'عرض باللوحة'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onRemoveAccount(acc.id)}
                      aria-label={`فصل ${acc.username}`}
                      className="rounded-lg border border-red-500/25 bg-red-500/10 p-2 text-red-300 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Standalone Java & Node.js Exporter */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 overflow-hidden">
        <div className="p-5 border-b border-white/12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Code2 className="h-4 w-4 text-white" aria-hidden="true" />
              تصدير مشروع الاستضافة الدائمة (Java + لوحة تحكم ويب)
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              مشروع Java 17+ كامل بدون مكتبات خارجية مع لوحة تحكم عربية على أي هوست (Pterodactyl / VPS / Docker / Railway) أو سكربتات Node.js.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-lg bg-black border border-white/12 p-1">
              <button
                type="button"
                onClick={() => setScriptTab('java')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  scriptTab === 'java' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                مشروع جافا الكامل (Java)
              </button>
              <button
                type="button"
                onClick={() => setScriptTab('bot')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  scriptTab === 'bot' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                بوت Node.js
              </button>
              <button
                type="button"
                onClick={() => setScriptTab('quests')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  scriptTab === 'quests' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                مهام Node.js
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                  تم النسخ
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  نسخ الملف
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-zinc-200 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {scriptTab === 'java' ? 'تحميل مشروع الجافا (.zip)' : 'تحميل الملف'}
            </button>
          </div>
        </div>

        {scriptTab === 'java' && (
          <div className="px-5 py-2.5 bg-[#080808] border-b border-white/12 flex flex-wrap items-center gap-2">
            {javaFiles.map((file, idx) => (
              <button
                key={file.path}
                type="button"
                onClick={() => setJavaFileIdx(idx)}
                className={`rounded-md px-2.5 py-1 text-xs font-mono transition-colors ${
                  javaFileIdx === idx
                    ? 'bg-white/25 text-white border border-white/50'
                    : 'text-zinc-400 hover:text-white border border-transparent'
                }`}
              >
                {file.path}
              </button>
            ))}
          </div>
        )}

        <pre
          dir="ltr"
          className="p-5 bg-[#050505] text-xs font-mono text-zinc-300 overflow-x-auto max-h-80 leading-relaxed text-left"
        >
          <code>{generatedCode}</code>
        </pre>
      </section>

      {/* Live Execution Logs */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-white">
            سجل العمليات المباشر مع ديسكورد
          </h3>
          <span className="text-xs text-zinc-400 font-mono-tabular">
            {logs.length} أحداث
          </span>
        </div>

        <div className="divide-y divide-white/12 max-h-64 overflow-y-auto">
          {logs.map((entry) => {
            const timeLabel = new Date(entry.timestamp).toLocaleTimeString('ar-EG', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });
            const levelColor =
              entry.level === 'success'
                ? 'text-white'
                : entry.level === 'warning'
                  ? 'text-amber-400'
                  : entry.level === 'error'
                    ? 'text-red-400'
                    : 'text-zinc-400';

            return (
              <div
                key={entry.id}
                className="py-2.5 flex items-start justify-between gap-4 text-xs"
              >
                <p className="text-zinc-200 leading-relaxed">{entry.message}</p>
                <span className={`font-mono-tabular whitespace-nowrap shrink-0 ${levelColor}`}>
                  {timeLabel}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
