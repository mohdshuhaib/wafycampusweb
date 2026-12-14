'use client';

import { useState, useMemo } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Search,
  Save,
  X,
  CalendarCog,
  FileDown,
} from 'lucide-react';
import { exportUsthadDetailsPdf } from '@/lib/timetable/report-pdf-export';
import {
  ALL_DAYS,
  DAY_NAMES,
  PERIOD_NUMBERS,
  getSlotKeys,
} from '@/lib/timetable/constants';
import { DayCode, TimetableConfig, Usthad } from '@/lib/timetable/types';
import {
  deleteUsthad,
  saveTimetableConfig,
  upsertUsthad,
} from '../actions';
import { useToast } from '@/components/ui/toast-provider';

type Props = {
  config: TimetableConfig;
  usthads: Usthad[];
  onConfigChange: (c: TimetableConfig) => void;
  onUsthadsChange: (u: Usthad[]) => void;
};

export default function UsthadTab({
  config,
  usthads,
  onConfigChange,
  onUsthadsChange,
}: Props) {
  const toast = useToast();
  const showToast = (msg: string, type: 'success' | 'error') =>
    type === 'success' ? toast.success(msg) : toast.error(msg);
  const [search, setSearch] = useState('');
  const [leaveDay, setLeaveDay] = useState<DayCode>(config.leave_day);
  const [savingConfig, setSavingConfig] = useState(false);

  const [editing, setEditing] = useState<Partial<Usthad> | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);

  const daysOrder = useMemo(
    () =>
      config.days_order?.length
        ? config.days_order
        : ALL_DAYS.filter((d) => d !== leaveDay),
    [config.days_order, leaveDay]
  );

  const slotKeys = useMemo(() => getSlotKeys(daysOrder), [daysOrder]);

  const filteredUsthads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return usthads;
    return usthads.filter(
      (u) =>
        u.code.toLowerCase().includes(q) || u.name.toLowerCase().includes(q)
    );
  }, [usthads, search]);

  const handleSaveLeaveDay = async (newLeave: DayCode) => {
    setLeaveDay(newLeave);
    const newDaysOrder = ALL_DAYS.filter((d) => d !== newLeave);
    setSavingConfig(true);
    const res = await saveTimetableConfig(newLeave, newDaysOrder);
    setSavingConfig(false);
    if (res.success) {
      onConfigChange({
        ...config,
        leave_day: newLeave,
        days_order: newDaysOrder,
      });
      showToast(`Leave day updated to ${DAY_NAMES[newLeave]}`, 'success');
    } else {
      showToast(res.error || 'Failed to update leave day', 'error');
    }
  };

  const openAdd = () => {
    const defaultAvail: Record<string, boolean> = {};
    for (const k of slotKeys) defaultAvail[k] = false;
    setIsNew(true);
    setEditing({
      code: '',
      name: '',
      max_per_day: null,
      availability: defaultAvail,
    });
  };

  const openEdit = (u: Usthad) => {
    setIsNew(false);
    setEditing({
      ...u,
      availability: { ...u.availability },
    });
  };

  const handleSaveUsthad = async () => {
    if (!editing) return;
    if (!editing.code?.trim() || !editing.name?.trim()) {
      showToast('Usthad code and name are required', 'error');
      return;
    }
    setSaving(true);
    const res = await upsertUsthad({
      id: editing.id,
      code: editing.code.trim().toUpperCase(),
      name: editing.name.trim(),
      max_per_day:
        editing.max_per_day !== null &&
        editing.max_per_day !== undefined &&
        String(editing.max_per_day) !== ''
          ? Number(editing.max_per_day)
          : null,
      availability: editing.availability || {},
    });
    setSaving(false);

    if (res.success && res.data) {
      if (isNew) {
        onUsthadsChange(
          [...usthads, res.data].sort((a, b) => a.code.localeCompare(b.code))
        );
      } else {
        onUsthadsChange(
          usthads.map((u) => (u.id === res.data!.id ? res.data! : u))
        );
      }
      setEditing(null);
      showToast(
        isNew ? 'Usthad added successfully' : 'Usthad updated successfully',
        'success'
      );
    } else {
      showToast(res.error || 'Failed to save Usthad', 'error');
    }
  };

  const handleDelete = async (u: Usthad) => {
    if (!confirm(`Delete Usthad ${u.code} (${u.name})?`)) return;
    const res = await deleteUsthad(u.id);
    if (res.success) {
      onUsthadsChange(usthads.filter((x) => x.id !== u.id));
      showToast('Usthad deleted', 'success');
    } else {
      showToast(res.error || 'Failed to delete Usthad', 'error');
    }
  };

  const setDayAll = (day: DayCode, val: boolean) => {
    if (!editing) return;
    const next = { ...(editing.availability || {}) };
    for (const p of PERIOD_NUMBERS) {
      next[`${day}-${p}`] = val;
    }
    setEditing({ ...editing, availability: next });
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Leave Day Config + Search + Add */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 bg-card border border-border rounded-lg p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <CalendarCog className="w-4 h-4 text-primary" />
            <span>Weekly Leave Day:</span>
          </div>
          <select
            value={leaveDay}
            disabled={savingConfig}
            onChange={(e) => handleSaveLeaveDay(e.target.value as DayCode)}
            className="px-2.5 py-1.5 rounded-md border border-border bg-background text-xs font-semibold"
          >
            {ALL_DAYS.map((d) => (
              <option key={d} value={d}>
                {DAY_NAMES[d]} ({d})
              </option>
            ))}
          </select>
          <span className="text-[11px] text-muted-foreground">
            Active Days: {daysOrder.join(', ')} (48 periods/week)
          </span>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-64">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code or name..."
              className="w-full pl-8 pr-3 py-1.5 rounded-md border border-border bg-background text-xs"
            />
          </div>
          <button
            onClick={() => exportUsthadDetailsPdf({ usthads, daysOrder })}
            disabled={usthads.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-secondary hover:bg-secondary/80 text-secondary-foreground border border-border rounded-md text-xs font-semibold whitespace-nowrap disabled:opacity-50"
            title="Export Landscape PDF of all Usthads and 48 periods"
          >
            <FileDown className="w-4 h-4" /> Export PDF
          </button>
          <button
            onClick={openAdd}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-primary hover:brightness-95 text-primary-foreground rounded-md text-xs font-semibold whitespace-nowrap shadow-xs"
          >
            <Plus className="w-4 h-4" /> Add Usthad
          </button>
        </div>
      </div>

      {/* Desktop Table View */}
      <div className="hidden md:block bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-x-auto max-h-[65vh]">
          <table className="w-full border-collapse text-[11px]">
            <thead className="sticky top-0 z-20 bg-muted">
              <tr>
                <th className="sticky left-0 z-30 bg-muted border border-border px-2 py-2 text-left font-bold min-w-[64px]">
                  Code
                </th>
                <th className="sticky left-[64px] z-30 bg-muted border border-border px-2 py-2 text-left font-bold min-w-[210px]">
                  Name
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold whitespace-nowrap">
                  MAX
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold whitespace-nowrap">
                  Actions
                </th>
                {slotKeys.map((sk) => (
                  <th
                    key={sk}
                    className="border border-border px-1.5 py-2 text-center font-semibold whitespace-nowrap"
                  >
                    {sk}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredUsthads.map((u) => (
                <tr key={u.id} className="hover:bg-muted/20">
                  <td className="sticky left-0 z-10 bg-card border border-border px-2 py-1.5 font-bold text-primary">
                    {u.code}
                  </td>
                  <td className="sticky left-[64px] z-10 bg-card border border-border px-2 py-1.5 font-medium whitespace-nowrap">
                    {u.name}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center font-semibold">
                    {u.max_per_day ?? '—'}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center whitespace-nowrap">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        onClick={() => openEdit(u)}
                        className="p-1 rounded hover:bg-accent text-foreground"
                        title="Edit"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(u)}
                        className="p-1 rounded hover:bg-destructive/10 text-destructive"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                  {slotKeys.map((sk) => {
                    const isYes = Boolean(u.availability?.[sk]);
                    return (
                      <td
                        key={sk}
                        className={`border border-border px-1 py-1 text-center font-bold ${
                          isYes
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/10 text-rose-600/70 dark:text-rose-400/70'
                        }`}
                      >
                        {isYes ? 'YES' : 'NO'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Card View */}
      <div className="md:hidden space-y-3">
        {filteredUsthads.map((u) => {
          const yesCount = slotKeys.filter((k) => u.availability?.[k]).length;
          return (
            <div
              key={u.id}
              className="bg-card border border-border rounded-lg p-3.5 space-y-2.5 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-bold text-xs">
                      {u.code}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Max/day: {u.max_per_day ?? 'Unlimited'}
                    </span>
                  </div>
                  <h4 className="font-semibold text-sm mt-1">{u.name}</h4>
                  <p className="text-xs text-muted-foreground">
                    Available: {yesCount} / {slotKeys.length} periods
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEdit(u)}
                    className="p-1.5 rounded border border-border hover:bg-accent"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(u)}
                    className="p-1.5 rounded border border-border hover:bg-destructive/10 text-destructive"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-6 gap-1 text-[10px]">
                {daysOrder.map((d) => {
                  const dayYes = PERIOD_NUMBERS.filter(
                    (p) => u.availability?.[`${d}-${p}`]
                  ).length;
                  return (
                    <div
                      key={d}
                      className={`p-1 rounded text-center border ${
                        dayYes > 0
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/20 text-rose-600/70'
                      }`}
                    >
                      <div className="font-bold">{d}</div>
                      <div>{dayYes}/8</div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditing(null)}
        >
          <div
            className="bg-card text-card-foreground border border-border rounded-xl shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
              <h3 className="font-bold text-base">
                {isNew ? 'Add New Usthad' : `Edit Usthad: ${editing.code}`}
              </h3>
              <button
                onClick={() => setEditing(null)}
                className="p-1 rounded hover:bg-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Unique Code *
                  </label>
                  <input
                    type="text"
                    value={editing.code || ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        code: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="e.g. MN"
                    className="w-full px-3 py-1.5 rounded-md border border-border bg-background text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    value={editing.name || ''}
                    onChange={(e) =>
                      setEditing({ ...editing, name: e.target.value })
                    }
                    placeholder="USTHAD ..."
                    className="w-full px-3 py-1.5 rounded-md border border-border bg-background text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Max Periods / Day (blank = unlimited)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={editing.max_per_day ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        max_per_day:
                          e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="Unlimited"
                    className="w-full px-3 py-1.5 rounded-md border border-border bg-background text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Period Availability (YES / NO)
                </h4>
                <div className="overflow-x-auto border border-border rounded-lg">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-muted">
                        <th className="border border-border px-2 py-1.5 text-left">
                          Day
                        </th>
                        {PERIOD_NUMBERS.map((p) => (
                          <th
                            key={p}
                            className="border border-border px-2 py-1.5 text-center"
                          >
                            P{p}
                          </th>
                        ))}
                        <th className="border border-border px-2 py-1.5 text-center">
                          Quick
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {daysOrder.map((d) => (
                        <tr key={d}>
                          <td className="border border-border px-2 py-1.5 font-bold">
                            {d}
                          </td>
                          {PERIOD_NUMBERS.map((p) => {
                            const sk = `${d}-${p}`;
                            const isYes = Boolean(editing.availability?.[sk]);
                            return (
                              <td
                                key={sk}
                                className="border border-border p-1 text-center"
                              >
                                <select
                                  value={isYes ? 'YES' : 'NO'}
                                  onChange={(e) =>
                                    setEditing({
                                      ...editing,
                                      availability: {
                                        ...(editing.availability || {}),
                                        [sk]: e.target.value === 'YES',
                                      },
                                    })
                                  }
                                  className={`px-1.5 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                                    isYes
                                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                                      : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                                  }`}
                                >
                                  <option value="YES">YES</option>
                                  <option value="NO">NO</option>
                                </select>
                              </td>
                            );
                          })}
                          <td className="border border-border px-1.5 py-1 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setDayAll(d, true)}
                              className="px-1.5 py-0.5 text-[10px] rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 mr-1"
                            >
                              All
                            </button>
                            <button
                              type="button"
                              onClick={() => setDayAll(d, false)}
                              className="px-1.5 py-0.5 text-[10px] rounded bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            >
                              None
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-3 border-t border-border bg-muted/30">
              <button
                onClick={() => setEditing(null)}
                className="px-3.5 py-1.5 rounded-md border border-border text-xs font-semibold hover:bg-muted"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveUsthad}
                disabled={saving}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:brightness-95 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Usthad'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
