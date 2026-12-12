'use client';

import { useState, useMemo } from 'react';
import { BookOpen, Edit2, Save, X, Search } from 'lucide-react';
import { parseTeacherShort } from '@/lib/timetable/constants';
import { Subject, Usthad } from '@/lib/timetable/types';
import { updateSubjectPages } from './actions';
import { useToast } from '@/components/ui/toast-provider';

type Props = {
  className: string;
  initialSubjects: Subject[];
  usthads: Usthad[];
};

type SubjectRow = {
  rowKey: string;
  subject: Subject;
  teacherCode: string; // '' if blank
  teacherKey: string; // teacherCode or 'DEFAULT'
  teacherName: string;
  periodCount: number;
  pages: number | null;
};

export default function ClassLeaderSubjectsClient({
  className,
  initialSubjects,
  usthads,
}: Props) {
  const toast = useToast();
  const [subjects, setSubjects] = useState<Subject[]>(initialSubjects);
  const [sem, setSem] = useState<'SEM-1' | 'SEM-2'>('SEM-2');
  const [search, setSearch] = useState('');

  const [editingRow, setEditingRow] = useState<SubjectRow | null>(null);
  const [pagesInput, setPagesInput] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const usthadByCode = useMemo(
    () => new Map(usthads.map((u) => [u.code, u])),
    [usthads]
  );

  // Expand subjects by assigned Usthad (if 2 Usthads -> 2 rows)
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const semSubjects = subjects.filter((s) => s.sem === sem);
    const expanded: SubjectRow[] = [];

    for (const subj of semSubjects) {
      const allocs = parseTeacherShort(subj.teacher_short, subj.period_week);
      const pagesMap = subj.pages_by_teacher || {};

      if (allocs.length === 0) {
        const pVal =
          typeof pagesMap['DEFAULT'] === 'number' ? pagesMap['DEFAULT'] : null;
        expanded.push({
          rowKey: `${subj.id}::DEFAULT`,
          subject: subj,
          teacherCode: '',
          teacherKey: 'DEFAULT',
          teacherName: '—',
          periodCount: subj.period_week,
          pages: pVal,
        });
      } else {
        for (const alloc of allocs) {
          const u =
            usthadByCode.get(alloc.code) ||
            (alloc.code === 'UNQ' ? usthadByCode.get('RIS') : undefined);
          const pVal =
            typeof pagesMap[alloc.code] === 'number'
              ? pagesMap[alloc.code]
              : null;
          expanded.push({
            rowKey: `${subj.id}::${alloc.code}`,
            subject: subj,
            teacherCode: alloc.code,
            teacherKey: alloc.code,
            teacherName: u?.name || alloc.code,
            periodCount: alloc.count > 0 ? alloc.count : subj.period_week,
            pages: pVal,
          });
        }
      }
    }

    if (!q) return expanded;
    return expanded.filter((r) => {
      const hay =
        `${r.subject.code} ${r.subject.short} ${r.subject.name} ${r.teacherCode} ${r.teacherName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [subjects, sem, search, usthadByCode]);

  const openEditPages = (row: SubjectRow) => {
    if (row.subject.type !== 'book') return;
    setEditingRow(row);
    setPagesInput(row.pages !== null ? String(row.pages) : '');
  };

  const handleSavePages = async () => {
    if (!editingRow) return;
    const trimmed = pagesInput.trim();
    const parsed = trimmed === '' ? null : Number(trimmed);
    if (parsed !== null && (isNaN(parsed) || parsed < 0)) {
      toast.error('Please enter a valid positive number of pages.');
      return;
    }

    setSaving(true);
    const res = await updateSubjectPages({
      subjectId: editingRow.subject.id,
      teacherKey: editingRow.teacherKey,
      pages: parsed,
    });
    setSaving(false);

    if (res.success && res.data) {
      setSubjects((prev) =>
        prev.map((s) => (s.id === res.data!.id ? res.data! : s))
      );
      setEditingRow(null);
      toast.success('Subject pages updated successfully.');
    } else {
      toast.error(res.error || 'Failed to update pages.');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-primary" />
            <span>Class Subjects ({className})</span>
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            View Semester 1 &amp; Semester 2 subjects and update book page
            counts.
          </p>
        </div>
      </div>

      {/* Semester Tabs & Search */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-card border border-border rounded-lg p-3 shadow-xs">
        <div className="flex items-center gap-1 bg-muted p-1 rounded-md">
          {(['SEM-1', 'SEM-2'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setSem(s)}
              className={`px-4 py-1.5 rounded text-xs font-semibold transition-colors ${
                sem === s
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {s === 'SEM-1' ? 'Sem 1' : 'Sem 2'}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search code, Arabic name, usthad..."
            className="w-full pl-8 pr-3 py-1.5 rounded-md border border-border bg-background text-xs"
          />
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-muted">
              <tr>
                <th className="border border-border px-2.5 py-2.5 text-center font-bold w-12">
                  Sl No
                </th>
                <th className="border border-border px-2.5 py-2.5 text-left font-bold">
                  Subject Code
                </th>
                <th className="border border-border px-2.5 py-2.5 text-right font-bold">
                  Short Form
                </th>
                <th className="border border-border px-2.5 py-2.5 text-right font-bold">
                  Subject Name
                </th>
                <th className="border border-border px-2.5 py-2.5 text-left font-bold">
                  Usthad
                </th>
                <th className="border border-border px-2 py-2.5 text-center font-bold">
                  Type
                </th>
                <th className="border border-border px-2 py-2.5 text-center font-bold">
                  Status
                </th>
                <th className="border border-border px-2 py-2.5 text-center font-bold">
                  Period / Wk
                </th>
                <th className="border border-border px-2 py-2.5 text-center font-bold">
                  Pages
                </th>
                <th className="border border-border px-2 py-2.5 text-center font-bold w-20">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="border border-border px-4 py-8 text-center text-muted-foreground"
                  >
                    No subjects found for {sem}.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => {
                  const isBook = row.subject.type === 'book';
                  return (
                    <tr key={row.rowKey} className="hover:bg-muted/20">
                      <td className="border border-border px-2.5 py-2 text-center font-medium text-muted-foreground">
                        {idx + 1}
                      </td>
                      <td className="border border-border px-2.5 py-2 font-mono font-bold text-primary whitespace-nowrap">
                        {row.subject.code}
                      </td>
                      <td
                        dir="rtl"
                        className="border border-border px-2.5 py-2 font-tajawal text-sm font-bold text-right whitespace-nowrap"
                      >
                        {row.subject.short}
                      </td>
                      <td
                        dir="rtl"
                        className="border border-border px-2.5 py-2 font-tajawal text-sm font-medium text-right"
                      >
                        {row.subject.name}
                      </td>
                      <td className="border border-border px-2.5 py-2">
                        {row.teacherCode ? (
                          <div>
                            <span className="font-bold text-foreground">
                              {row.teacherCode}
                            </span>
                            <span className="text-[11px] text-muted-foreground ml-1.5">
                              ({row.teacherName})
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="border border-border px-2 py-2 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            isBook
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {row.subject.type}
                        </span>
                      </td>
                      <td className="border border-border px-2 py-2 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            row.subject.status === 'active'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {row.subject.status}
                        </span>
                      </td>
                      <td className="border border-border px-2 py-2 text-center font-bold">
                        {row.periodCount}
                      </td>
                      <td className="border border-border px-2 py-2 text-center font-bold">
                        {isBook ? (
                          row.pages !== null ? (
                            <span className="text-foreground">{row.pages}</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )
                        ) : (
                          <span className="text-muted-foreground/60 text-[11px]">
                            N/A
                          </span>
                        )}
                      </td>
                      <td className="border border-border px-2 py-2 text-center">
                        {isBook ? (
                          <button
                            onClick={() => openEditPages(row)}
                            className="p-1.5 rounded hover:bg-accent text-primary inline-flex items-center justify-center"
                            title="Edit Pages"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-muted-foreground/40">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Card View */}
      <div className="md:hidden space-y-2.5">
        {rows.length === 0 ? (
          <div className="bg-card border border-border rounded-lg p-6 text-center text-xs text-muted-foreground">
            No subjects found for {sem}.
          </div>
        ) : (
          rows.map((row, idx) => {
            const isBook = row.subject.type === 'book';
            return (
              <div
                key={row.rowKey}
                className="bg-card border border-border rounded-lg p-3.5 space-y-2 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-muted-foreground">
                        #{idx + 1}
                      </span>
                      <span className="font-mono text-xs font-bold text-primary">
                        {row.subject.code}
                      </span>
                    </div>
                    <div
                      dir="rtl"
                      className="font-tajawal text-base font-bold mt-0.5"
                    >
                      {row.subject.name}{' '}
                      <span className="text-xs font-normal text-muted-foreground">
                        ({row.subject.short})
                      </span>
                    </div>
                  </div>

                  {isBook && (
                    <button
                      onClick={() => openEditPages(row)}
                      className="p-1.5 rounded border border-border text-primary hover:bg-accent"
                      title="Edit Pages"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {row.teacherCode && (
                    <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-bold">
                      {row.teacherCode} — {row.teacherName}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded bg-muted uppercase font-semibold">
                    {row.subject.type}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded uppercase font-bold ${
                      row.subject.status === 'active'
                        ? 'bg-emerald-500/15 text-emerald-700'
                        : 'bg-rose-500/15 text-rose-600'
                    }`}
                  >
                    {row.subject.status}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-muted font-semibold">
                    {row.periodCount}/wk
                  </span>
                  {isBook && (
                    <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold">
                      Pages: {row.pages ?? '—'}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Edit Pages Modal (Book subjects only) */}
      {editingRow && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditingRow(null)}
        >
          <div
            className="bg-card text-card-foreground border border-border rounded-xl shadow-xl max-w-md w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-bold text-base">
                Edit Subject Pages ({editingRow.subject.code})
              </h3>
              <button
                onClick={() => setEditingRow(null)}
                className="p-1 rounded hover:bg-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-muted/40 border border-border space-y-1">
                <div
                  dir="rtl"
                  className="font-tajawal text-base font-bold text-foreground"
                >
                  {editingRow.subject.name} ({editingRow.subject.short})
                </div>
                <div className="text-muted-foreground">
                  Usthad:{' '}
                  <span className="font-semibold text-foreground">
                    {editingRow.teacherCode
                      ? `${editingRow.teacherCode} (${editingRow.teacherName})`
                      : 'None'}
                  </span>
                </div>
                {editingRow.subject.classes !== className && (
                  <div className="text-[11px] text-amber-700 dark:text-amber-300">
                    Shared Subject ({editingRow.subject.classes}) — updating
                    pages here will also reflect in the other class(es).
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold mb-1">
                  Total Pages
                </label>
                <input
                  type="number"
                  min={0}
                  value={pagesInput}
                  onChange={(e) => setPagesInput(e.target.value)}
                  placeholder="Enter page count..."
                  className="w-full px-3 py-2 rounded-md border border-border bg-background text-sm"
                  autoFocus
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                onClick={() => setEditingRow(null)}
                className="px-3.5 py-1.5 rounded-md border border-border text-xs font-semibold hover:bg-muted"
              >
                Cancel
              </button>
              <button
                onClick={handleSavePages}
                disabled={saving}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:brightness-95 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Pages'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
