import React, { useEffect, useState } from 'react';
import {
  Clock,
  Play,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AppEngineState,
  ManagedAccountSummary,
  ScheduledMessageTask,
} from '../../lib/types';

interface ChannelSchedulerPanelProps {
  accounts: ManagedAccountSummary[];
  selectedAccount: ManagedAccountSummary | null;
  tasks: ScheduledMessageTask[];
  authorizedFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onStateUpdate: (state: AppEngineState) => void;
}

const PRESET_TEMPLATES: Array<{ label: string; content: string; intervalMinutes: number }> = [
  { label: 'Disboard Bump (!d bump)', content: '!d bump', intervalMinutes: 120 },
  { label: 'تفاعل نشط في الشات', content: 'مرحباً بالجميع ✨ متواجدين 24/7', intervalMinutes: 180 },
  { label: 'تذكير يومي للسيرفر', content: 'تذكير تلقائي: نتمنى لكم وقتاً ممتعاً في السيرفر!', intervalMinutes: 360 },
];

export const ChannelSchedulerPanel: React.FC<ChannelSchedulerPanelProps> = ({
  accounts,
  selectedAccount,
  tasks,
  authorizedFetch,
  onStateUpdate,
}) => {
  const [drafts, setDrafts] = useState<ScheduledMessageTask[]>(tasks);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [triggeringId, setTriggeringId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) {
      setDrafts(tasks);
    }
  }, [tasks, dirty]);

  const handleAddTask = (preset?: { content: string; intervalMinutes: number }) => {
    if (drafts.length >= 5 || !selectedAccount) return;
    const firstGuild = selectedAccount.guilds[0];
    const firstTextCh = firstGuild?.textChannels?.[0];
    const newTask: ScheduledMessageTask = {
      id: `sched-${Date.now()}`,
      accountId: selectedAccount.id,
      guildId: firstGuild?.id ?? '',
      guildName: firstGuild?.name ?? 'سيرفر',
      channelId: firstTextCh?.id ?? '',
      channelName: firstTextCh?.name ?? 'قناة نصية',
      content: preset?.content ?? '!d bump',
      intervalMinutes: preset?.intervalMinutes ?? 120,
      enabled: true,
      lastSentAt: null,
      sentCount: 0,
      lastError: null,
    };
    setDirty(true);
    setDrafts((prev) => [...prev, newTask]);
  };

  const updateDraft = (id: string, patch: Partial<ScheduledMessageTask>) => {
    setDirty(true);
    setDrafts((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const removeDraft = (id: string) => {
    setDirty(true);
    setDrafts((prev) => prev.filter((t) => t.id !== id));
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await authorizedFetch('/api/scheduler/update', {
        method: 'POST',
        body: JSON.stringify({ tasks: drafts }),
      });
      const data = (await res.json()) as { state?: AppEngineState; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر حفظ المهام المجدولة.');
      }
      if (data.state) onStateUpdate(data.state);
      setDirty(false);
      setFeedback('تم حفظ وتشغيل جدول الإرسال التلقائي 24/7 بنجاح.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر الحفظ.');
    } finally {
      setSaving(false);
    }
  };

  const handleTriggerNow = async (taskId: string) => {
    setTriggeringId(taskId);
    setFeedback(null);
    setErrorMsg(null);
    try {
      if (dirty) {
        const saveRes = await authorizedFetch('/api/scheduler/update', {
          method: 'POST',
          body: JSON.stringify({ tasks: drafts }),
        });
        const saveData = (await saveRes.json()) as { state?: AppEngineState; error?: string };
        if (!saveRes.ok) {
          throw new Error(saveData.error ?? 'يرجى إكمال بيانات القناة والمحتوى أولاً.');
        }
        if (saveData.state) onStateUpdate(saveData.state);
        setDirty(false);
      }

      const res = await authorizedFetch(`/api/scheduler/${encodeURIComponent(taskId)}/trigger`, {
        method: 'POST',
      });
      const data = (await res.json()) as { state?: AppEngineState; error?: string };
      if (data.state) onStateUpdate(data.state);
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر الإرسال للقناة المحددة.');
      }
      setFeedback('تم إرسال الرسالة إلى القناة بنجاح وتحديث العداد!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر الإرسال الفوري.');
    } finally {
      setTriggeringId(null);
    }
  };

  if (!selectedAccount) {
    return (
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-8 text-center">
        <p className="text-xs text-zinc-400">اربط حساب ديسكورد أولاً لتفعيل الإرسال التلقائي للرومات 24/7.</p>
      </section>
    );
  }

  return (
    <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div>
          <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
            <Clock className="h-4 w-4 text-white" aria-hidden="true" />
            مجدول الرسائل التلقائي 24/7 &amp; Bump Bot
          </h3>
          <p className="mt-1 text-xs text-zinc-400">
            جدوِل رسائل دورية أو أوامر رفع السيرفر مثل <span dir="ltr" className="font-mono text-zinc-300">!d bump</span> في أي روم نصي ليعمل السيرفر عنك طوال اليوم.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={drafts.length >= 5}
            onClick={() => handleAddTask()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            إضافة مهمة ({drafts.length}/5)
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? 'جاري الحفظ...' : 'حفظ وتشغيل الجدول'}
          </button>
        </div>
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-zinc-400 flex items-center gap-1">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          قوالب جاهزة:
        </span>
        {PRESET_TEMPLATES.map((preset) => (
          <button
            key={preset.label}
            type="button"
            disabled={drafts.length >= 5}
            onClick={() => handleAddTask({ content: preset.content, intervalMinutes: preset.intervalMinutes })}
            className="rounded-md border border-white/12 bg-black px-2.5 py-1 text-[11px] text-zinc-300 hover:border-white/35 hover:text-white disabled:opacity-40"
          >
            + {preset.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <p role="alert" className="rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
          {errorMsg}
        </p>
      )}
      {feedback && (
        <p className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
          {feedback}
        </p>
      )}

      {drafts.length === 0 ? (
        <div className="rounded-xl bg-black border border-white/10 p-8 text-center space-y-2">
          <p className="text-xs text-zinc-300">لا توجد رسائل مجدولة حالياً.</p>
          <p className="text-[11px] text-zinc-500">
            اضغط «إضافة مهمة» أو اختر أحد القوالب الجاهزة بالأعلى لتشغيل النشر التلقائي كل بضع ساعات.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {drafts.map((task, idx) => {
            const taskAccount = accounts.find((a) => a.id === task.accountId) ?? selectedAccount;
            const guilds = taskAccount?.guilds ?? [];
            const activeGuild = guilds.find((g) => g.id === task.guildId) ?? guilds[0];
            const textChannels = activeGuild?.textChannels ?? [];

            return (
              <div
                key={task.id}
                className="rounded-xl bg-black border border-white/12 p-4 space-y-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                  <div className="flex items-center gap-3">
                    <span className="font-mono-tabular text-xs font-bold text-zinc-400">
                      #{idx + 1}
                    </span>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={task.enabled}
                        onChange={(e) => updateDraft(task.id, { enabled: e.target.checked })}
                        className="h-4 w-4 accent-white"
                      />
                      <span>{task.enabled ? 'مفعّل 24/7' : 'متوقف مؤقتاً'}</span>
                    </label>
                    <span className="rounded border border-white/10 bg-[#0A0A0A] px-2 py-0.5 text-[11px] font-mono-tabular text-zinc-300">
                      أُرسل {task.sentCount} مرة
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={triggeringId === task.id}
                      onClick={() => void handleTriggerNow(task.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-45"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      {triggeringId === task.id ? 'جاري الإرسال...' : 'إرسال الآن'}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeDraft(task.id)}
                      aria-label={`حذف المهمة ${idx + 1}`}
                      className="rounded-md border border-red-500/25 bg-red-500/10 p-1.5 text-red-300 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">الحساب المُرسِل</label>
                    <select
                      value={task.accountId || selectedAccount.id}
                      onChange={(e) => updateDraft(task.id, { accountId: e.target.value })}
                      className="w-full rounded-lg bg-[#0A0A0A] border border-white/12 px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.globalName || acc.username}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">السيرفر</label>
                    <select
                      value={activeGuild?.id ?? task.guildId}
                      onChange={(e) => {
                        const nextG = guilds.find((g) => g.id === e.target.value);
                        const nextCh = nextG?.textChannels?.[0];
                        updateDraft(task.id, {
                          guildId: e.target.value,
                          guildName: nextG?.name ?? 'سيرفر',
                          channelId: nextCh?.id ?? '',
                          channelName: nextCh?.name ?? 'قناة نصية',
                        });
                      }}
                      className="w-full rounded-lg bg-[#0A0A0A] border border-white/12 px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
                    >
                      {guilds.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">القناة النصية</label>
                    {textChannels.length > 0 ? (
                      <select
                        value={task.channelId}
                        onChange={(e) => {
                          const ch = textChannels.find((c) => c.id === e.target.value);
                          updateDraft(task.id, {
                            channelId: e.target.value,
                            channelName: ch?.name ?? 'قناة نصية',
                          });
                        }}
                        className="w-full rounded-lg bg-[#0A0A0A] border border-white/12 px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
                      >
                        <option value="">اختر قناة...</option>
                        {textChannels.map((c) => (
                          <option key={c.id} value={c.id}>
                            # {c.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        dir="ltr"
                        value={task.channelId}
                        onChange={(e) => updateDraft(task.id, { channelId: e.target.value.trim(), channelName: `قناة ${e.target.value.slice(-4)}` })}
                        placeholder="Channel ID (18 digits)"
                        className="w-full rounded-lg bg-[#0A0A0A] border border-white/12 px-2.5 py-2 text-xs text-white font-mono focus:border-white focus:outline-none"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-9">
                    <label className="block text-[11px] text-zinc-400 mb-1">محتوى الرسالة أو الأمر</label>
                    <textarea
                      rows={2}
                      value={task.content}
                      onChange={(e) => updateDraft(task.id, { content: e.target.value })}
                      placeholder="اكتب الرسالة أو الأمر مثل !d bump..."
                      className="w-full rounded-lg bg-[#0A0A0A] border border-white/12 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none resize-none"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[11px] text-zinc-400 mb-1">التكرار التلقائي</label>
                    <select
                      value={task.intervalMinutes}
                      onChange={(e) => updateDraft(task.id, { intervalMinutes: Number(e.target.value) })}
                      className="w-full rounded-lg bg-[#0A0A0A] border border-white/12 px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
                    >
                      <option value={15}>كل 15 دقيقة</option>
                      <option value={30}>كل 30 دقيقة</option>
                      <option value={60}>كل ساعة (60 د)</option>
                      <option value={120}>كل ساعتين (120 د - Disboard)</option>
                      <option value={240}>كل 4 ساعات</option>
                      <option value={720}>كل 12 ساعة</option>
                    </select>
                  </div>
                </div>

                {(task.lastSentAt || task.lastError) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px]">
                    {task.lastSentAt && (
                      <span className="text-zinc-400 font-mono-tabular">
                        آخر إرسال:{' '}
                        {new Date(task.lastSentAt).toLocaleTimeString('ar-EG', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                    {task.lastError && (
                      <span className="text-amber-300">{task.lastError}</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
