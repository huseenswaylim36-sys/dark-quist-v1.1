import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  KeyRound,
  Plug,
  ShieldCheck,
  Trash2,
  Unplug,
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
  ManagedAccountSummary,
  PresenceConfig,
  VoiceAnchorConfig,
} from '../lib/types';

interface ConnectExportViewProps {
  accounts: ManagedAccountSummary[];
  selectedAccountId: string | null;
  bot: BotConnectionSummary;
  voiceConfig: VoiceAnchorConfig;
  presence: PresenceConfig;
  logs: AutomationLogEntry[];
  onAddAccount: (userToken: string) => Promise<void>;
  onSelectAccount: (accountId: string) => Promise<void>;
  onRemoveAccount: (accountId: string) => Promise<void>;
  onConnectBot: (botToken: string) => Promise<void>;
  onDisconnectAll: () => Promise<void>;
}

export const ConnectExportView: React.FC<ConnectExportViewProps> = ({
  accounts,
  selectedAccountId,
  bot,
  voiceConfig,
  presence,
  logs,
  onAddAccount,
  onSelectAccount,
  onRemoveAccount,
  onConnectBot,
  onDisconnectAll,
}) => {
  const [userToken, setUserToken] = useState('');
  const [botToken, setBotToken] = useState('');

  const [userError, setUserError] = useState<string | null>(null);
  const [botError, setBotError] = useState<string | null>(null);

  const [loadingUser, setLoadingUser] = useState(false);
  const [loadingBot, setLoadingBot] = useState(false);

  const [scriptTab, setScriptTab] = useState<'java' | 'bot' | 'quests'>('java');
  const [javaFileIdx, setJavaFileIdx] = useState(0);
  const [copied, setCopied] = useState(false);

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
    const check = validateDiscordTokenFormat(userToken, 'user');
    if (!check.valid) {
      setUserError(check.reason ?? 'توكن الحساب غير صالح.');
      return;
    }
    setLoadingUser(true);
    try {
      await onAddAccount(userToken.trim());
      setUserToken('');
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
      a.download = 'nujuz-java-host.zip';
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

  return (
    <div className="space-y-8">
      <div className="rounded-xl bg-[#121722] border border-white/8 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="font-display text-sm font-bold text-white">
              إدارة الحسابات المتعددة وحماية الجلسة
            </h2>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              يمكنك إضافة أكثر من حساب ديسكورد للعمل معاً في وقت واحد. تبقى جميع التوكنات في ذاكرة الخادم المؤقتة ولا تُكتب على القرص.
            </p>
          </div>
        </div>
        {anyConnected && (
          <button
            type="button"
            onClick={() => void onDisconnectAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 whitespace-nowrap shrink-0"
          >
            <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
            فصل جميع الحسابات
          </button>
        )}
      </div>

      {/* Add User Account + Official Bot Token */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form
          onSubmit={handleAccountSubmit}
          className="rounded-xl bg-[#121722] border border-white/8 p-5 space-y-4 flex flex-col justify-between"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#818CF8]" aria-hidden="true" />
                إضافة حساب ديسكورد (أساسي أو إضافي)
              </h3>
              <span className="text-xs font-medium text-slate-400 whitespace-nowrap shrink-0">
                {accounts.length} مربوط
              </span>
            </div>
            <p className="text-xs text-slate-400">
              أضف حسابك الأساسي أو أي حسابات إضافية لإنجاز مهامها أو تفعيل الحالات أو مشاهدة البث.
            </p>
            <div>
              <label htmlFor="user-token-input" className="block text-xs font-medium text-slate-300 mb-1.5">
                توكن حساب ديسكورد
              </label>
              <input
                id="user-token-input"
                type="password"
                autoComplete="off"
                value={userToken}
                onChange={(e) => setUserToken(e.target.value)}
                placeholder="الصق توكن الحساب هنا..."
                className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
              />
            </div>
            {userError && (
              <p role="alert" className="text-xs text-red-400 font-medium">
                {userError}
              </p>
            )}
          </div>
          <button
            type="submit"
            disabled={loadingUser}
            className="w-full rounded-lg bg-[#5865F2] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#4752C4] disabled:opacity-50"
          >
            {loadingUser ? 'جاري الربط...' : 'إضافة وربط الحساب الآن'}
          </button>
        </form>

        <form
          onSubmit={handleBotSubmit}
          className="rounded-xl bg-[#121722] border border-white/8 p-5 space-y-4 flex flex-col justify-between"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                <Plug className="h-4 w-4 text-[#818CF8]" aria-hidden="true" />
                بوت الثبات الصوتي (Bot)
              </h3>
              <span
                className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                  bot.connected ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {bot.connected ? bot.username : 'اختياري'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              بوت رسمي من بوابة مطوري ديسكورد للثبات الدائم في الروم الصوتي 24/7 ومراقبة السيرفر.
            </p>
            <div>
              <label htmlFor="bot-token-input" className="block text-xs font-medium text-slate-300 mb-1.5">
                توكن البوت (Bot Token)
              </label>
              <input
                id="bot-token-input"
                type="password"
                autoComplete="off"
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
                placeholder="أدخل توكن البوت..."
                className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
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

      {/* Connected Accounts List */}
      {accounts.length > 0 && (
        <section className="rounded-xl bg-[#121722] border border-white/8 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <Users className="h-4 w-4 text-[#818CF8]" aria-hidden="true" />
              الحسابات المتصلة حالياً
            </h3>
            <span className="text-xs text-slate-400 font-mono-tabular">
              {accounts.length} حساب
            </span>
          </div>

          <div className="divide-y divide-white/8">
            {accounts.map((acc) => {
              const isSelected = acc.id === selectedAccountId;
              return (
                <div
                  key={acc.id}
                  className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={
                        acc.avatarUrl ||
                        '/src/assets/images/bot_watcher_avatar_1796928688833.jpg'
                      }
                      alt={acc.username}
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 rounded-lg object-cover border border-white/10 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {acc.globalName || acc.username}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        @{acc.username} · {acc.quests.length} مهمة ·{' '}
                        {acc.gatewayStatus === 'ready' ? 'متصل' : 'جاري المزامنة'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onSelectAccount(acc.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                        isSelected
                          ? 'bg-[#5865F2] text-white'
                          : 'border border-white/12 bg-white/5 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      {isSelected ? 'الحساب النشط' : 'تحديد كنشط'}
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
      <section className="rounded-xl bg-[#121722] border border-white/8 overflow-hidden">
        <div className="p-5 border-b border-white/8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Code2 className="h-4 w-4 text-[#818CF8]" aria-hidden="true" />
              تصدير مشروع الاستضافة الدائمة (Java + لوحة تحكم ويب)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              مشروع Java 17+ كامل بدون مكتبات خارجية مع لوحة تحكم عربية على أي هوست (Pterodactyl / VPS / Docker / Railway) أو سكربتات Node.js.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-lg bg-[#0B0E14] border border-white/8 p-1">
              <button
                type="button"
                onClick={() => setScriptTab('java')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  scriptTab === 'java' ? 'bg-[#5865F2] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                مشروع جافا الكامل (Java)
              </button>
              <button
                type="button"
                onClick={() => setScriptTab('bot')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  scriptTab === 'bot' ? 'bg-[#5865F2] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                بوت Node.js
              </button>
              <button
                type="button"
                onClick={() => setScriptTab('quests')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  scriptTab === 'quests' ? 'bg-[#5865F2] text-white' : 'text-slate-400 hover:text-white'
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
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#5865F2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4752C4] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {scriptTab === 'java' ? 'تحميل مشروع الجافا (.zip)' : 'تحميل الملف'}
            </button>
          </div>
        </div>

        {scriptTab === 'java' && (
          <div className="px-5 py-2.5 bg-[#0F131C] border-b border-white/8 flex flex-wrap items-center gap-2">
            {javaFiles.map((file, idx) => (
              <button
                key={file.path}
                type="button"
                onClick={() => setJavaFileIdx(idx)}
                className={`rounded-md px-2.5 py-1 text-xs font-mono transition-colors ${
                  javaFileIdx === idx
                    ? 'bg-[#5865F2]/25 text-white border border-[#5865F2]/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {file.path}
              </button>
            ))}
          </div>
        )}

        <pre
          dir="ltr"
          className="p-5 bg-[#090C11] text-xs font-mono text-slate-300 overflow-x-auto max-h-80 leading-relaxed text-left"
        >
          <code>{generatedCode}</code>
        </pre>
      </section>

      {/* Live Execution Logs */}
      <section className="rounded-xl bg-[#121722] border border-white/8 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-white">
            سجل العمليات المباشر مع ديسكورد
          </h3>
          <span className="text-xs text-slate-400 font-mono-tabular">
            {logs.length} أحداث
          </span>
        </div>

        <div className="divide-y divide-white/8 max-h-64 overflow-y-auto">
          {logs.map((entry) => {
            const timeLabel = new Date(entry.timestamp).toLocaleTimeString('ar-EG', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });
            const levelColor =
              entry.level === 'success'
                ? 'text-emerald-400'
                : entry.level === 'warning'
                  ? 'text-amber-400'
                  : entry.level === 'error'
                    ? 'text-red-400'
                    : 'text-slate-400';

            return (
              <div
                key={entry.id}
                className="py-2.5 flex items-start justify-between gap-4 text-xs"
              >
                <p className="text-slate-200 leading-relaxed">{entry.message}</p>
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
