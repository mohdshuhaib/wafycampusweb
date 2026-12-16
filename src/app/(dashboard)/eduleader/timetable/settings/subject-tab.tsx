'use client';

import { useState, useMemo } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Search,
  Save,
  X,
  Filter,
  FileDown,
} from 'lucide-react';
import { exportSubjectDetailsPdf } from '@/lib/timetable/report-pdf-export';
import { Subject, Usthad } from '@/lib/timetable/types';
import { parseTeacherShort } from '@/lib/timetable/constants';
import { deleteSubject, upsertSubject } from '../actions';
import { useToast } from '@/components/ui/toast-provider';

type Props = {
  subjects: Subject[];
  usthads: Usthad[];
  classes: string[];
  onSubjectsChange: (s: Subject[]) => void;
};

type TeacherEntry = { code: string; count: number };

export default function SubjectTab({
  subjects,
  usthads,
  classes,
  onSubjectsChange,
}: Props) {
  const toast = useToast();
  const showToast = (msg: string, type: 'success' | 'error') =>
    type === 'success' ? toast.success(msg) : toast.error(msg);
  const [search, setSearch] = useState('');
  const [filterYear, setFilterYear] = useState<string>('ALL');
  const [filterSem, setFilterSem] = useState<string>('ALL');
  const [filterClass, setFilterClass] = useState<string>('ALL');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [workloadSem, setWorkloadSem] = useState<'SEM-1' | 'SEM-2'>('SEM-2');

  const [editing, setEditing] = useState<Partial<Subject> | null>(null);
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [isCom, setIsCom] = useState(false);
  const [teacherEntries, setTeacherEntries] = useState<TeacherEntry[]>([]);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);

  const pg1Classes = useMemo(
    () => classes.filter((c) => c.endsWith(' 1')),
    [classes]
  );
  const pg2Classes = useMemo(
    () => classes.filter((c) => c.endsWith(' 2')),
    [classes]
  );

  // Include UNQ alongside DB usthads if not already present
  const teacherOptions = useMemo(() => {
    const list = usthads.map((u) => ({ code: u.code, name: u.name }));
    if (!list.some((x) => x.code === 'UNQ')) {
      list.push({ code: 'UNQ', name: 'UNQ (Special / Risala)' });
    }
    return list;
  }, [usthads]);

  const filteredSubjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subjects.filter((s) => {
      if (filterYear !== 'ALL' && s.year !== filterYear) return false;
      if (filterSem !== 'ALL' && s.sem !== filterSem) return false;
      if (filterType !== 'ALL' && s.type !== filterType) return false;
      if (filterStatus !== 'ALL' && s.status !== filterStatus) return false;
      if (filterClass !== 'ALL') {
        if (filterClass === 'COM') {
          if (s.classes.trim().toUpperCase() !== 'COM') return false;
        } else {
          const list = s.classes.split(',').map((c) => c.trim());
          if (!list.includes(filterClass) && s.classes.trim().toUpperCase() !== 'COM') {
            return false;
          }
        }
      }
      if (q) {
        const hay =
          `${s.code} ${s.name} ${s.short} ${s.classes} ${s.teacher_short}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    subjects,
    search,
    filterYear,
    filterSem,
    filterClass,
    filterType,
    filterStatus,
  ]);

  const usthadWorkloadRows = useMemo(() => {
    const activeSemSubjects = subjects.filter(
      (s) => s.sem === workloadSem && s.status === 'active'
    );

    return usthads.map((u) => {
      const availablePeriods = Object.values(u.availability || {}).filter(
        Boolean
      ).length;

      const assigned: {
        code: string;
        short: string;
        classes: string;
        periods: number;
      }[] = [];
      let requiredPeriods = 0;

      for (const s of activeSemSubjects) {
        const allocs = parseTeacherShort(s.teacher_short, s.period_week);
        const match = allocs.find(
          (a) => a.code === u.code || (u.code === 'RIS' && a.code === 'UNQ')
        );
        if (!match) continue;
        const cnt =
          match.count > 0
            ? match.count
            : Math.ceil(s.period_week / Math.max(1, allocs.length));
        requiredPeriods += cnt;
        assigned.push({
          code: s.code,
          short: s.short,
          classes: s.classes === 'COM' ? `COM (${s.year})` : s.classes,
          periods: cnt,
        });
      }

      const diff = availablePeriods - requiredPeriods;
      return {
        usthad: u,
        availablePeriods,
        requiredPeriods,
        diff,
        assigned,
      };
    });
  }, [usthads, subjects, workloadSem]);

  const openAdd = () => {
    setIsNew(true);
    setEditing({
      code: '',
      name: '',
      short: '',
      classes: '',
      year: 'PG-1',
      sem: 'SEM-1',
      period_week: 3,
      teacher_short: '',
      type: 'book',
      status: 'active',
    });
    setSelectedClasses([]);
    setIsCom(false);
    setTeacherEntries([]);
  };

  const openEdit = (s: Subject) => {
    setIsNew(false);
    setEditing({ ...s });
    const upperCls = s.classes.trim().toUpperCase();
    if (upperCls === 'COM') {
      setIsCom(true);
      setSelectedClasses(s.year === 'PG-1' ? pg1Classes : pg2Classes);
    } else {
      setIsCom(false);
      setSelectedClasses(
        s.classes
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean)
      );
    }
    setTeacherEntries(parseTeacherShort(s.teacher_short, s.period_week));
  };

  const toggleClassSelection = (cls: string) => {
    if (isCom) setIsCom(false);
    const next = selectedClasses.includes(cls)
      ? selectedClasses.filter((c) => c !== cls)
      : [...selectedClasses, cls];

    // Check if all PG-1 or all PG-2 classes are selected -> auto COM
    const allPg1 =
      pg1Classes.length > 0 && pg1Classes.every((c) => next.includes(c)) && next.length === pg1Classes.length;
    const allPg2 =
      pg2Classes.length > 0 && pg2Classes.every((c) => next.includes(c)) && next.length === pg2Classes.length;

    if (allPg1) {
      setIsCom(true);
      setSelectedClasses(pg1Classes);
      setEditing((prev) => (prev ? { ...prev, year: 'PG-1', classes: 'COM' } : prev));
    } else if (allPg2) {
      setIsCom(true);
      setSelectedClasses(pg2Classes);
      setEditing((prev) => (prev ? { ...prev, year: 'PG-2', classes: 'COM' } : prev));
    } else {
      setSelectedClasses(next);
      // Auto-infer year if all selected share a suffix
      const has1 = next.some((c) => c.endsWith(' 1'));
      const has2 = next.some((c) => c.endsWith(' 2'));
      setEditing((prev) =>
        prev
          ? {
              ...prev,
              classes: next.join(', '),
              year: has1 && !has2 ? 'PG-1' : has2 && !has1 ? 'PG-2' : prev.year,
            }
          : prev
      );
    }
  };

  const toggleComMode = () => {
    const nextCom = !isCom;
    setIsCom(nextCom);
    if (nextCom) {
      const yr = editing?.year || 'PG-1';
      setSelectedClasses(yr === 'PG-1' ? pg1Classes : pg2Classes);
      setEditing((prev) => (prev ? { ...prev, classes: 'COM' } : prev));
    } else {
      setSelectedClasses([]);
      setEditing((prev) => (prev ? { ...prev, classes: '' } : prev));
    }
  };

  const addTeacherEntry = (code: string) => {
    if (!code) return;
    if (teacherEntries.some((t) => t.code === code)) return;
    setTeacherEntries([...teacherEntries, { code, count: 0 }]);
  };

  const updateTeacherCount = (code: string, count: number) => {
    setTeacherEntries(
      teacherEntries.map((t) => (t.code === code ? { ...t, count } : t))
    );
  };

  const removeTeacherEntry = (code: string) => {
    setTeacherEntries(teacherEntries.filter((t) => t.code !== code));
  };

  const totalAllocatedPeriods = useMemo(
    () => teacherEntries.reduce((sum, t) => sum + (t.count || 0), 0),
    [teacherEntries]
  );

  const buildTeacherShortString = () => {
    if (teacherEntries.length === 0) return '';
    if (teacherEntries.length === 1 && (teacherEntries[0].count === 0 || teacherEntries[0].count === (editing?.period_week || 0))) {
      return teacherEntries[0].code;
    }
    return teacherEntries
      .map((t) => (t.count > 0 ? `${t.code}-${t.count}` : t.code))
      .join(', ');
  };

  const handleSaveSubject = async () => {
    if (!editing) return;
    const periodWeek = Number(editing.period_week) || 1;
    if (!editing.code?.trim() || !editing.name?.trim() || !editing.short?.trim()) {
      showToast('Code, Name, and Short Name are required', 'error');
      return;
    }
    const classesValue = isCom ? 'COM' : selectedClasses.join(', ');
    if (!classesValue) {
      showToast('Please select at least one class or COM', 'error');
      return;
    }
    if (totalAllocatedPeriods > periodWeek) {
      showToast(
        `Assigned teacher periods (${totalAllocatedPeriods}) cannot exceed Period/Week (${periodWeek})`,
        'error'
      );
      return;
    }

    setSaving(true);
    const res = await upsertSubject({
      id: editing.id,
      code: editing.code.trim().toUpperCase(),
      name: editing.name.trim(),
      short: editing.short.trim(),
      classes: classesValue,
      year: (editing.year as 'PG-1' | 'PG-2') || 'PG-1',
      sem: (editing.sem as 'SEM-1' | 'SEM-2') || 'SEM-1',
      period_week: periodWeek,
      teacher_short: buildTeacherShortString(),
      type: (editing.type as 'book' | 'paper') || 'book',
      status: (editing.status as 'active' | 'inactive') || 'active',
    });
    setSaving(false);

    if (res.success && res.data) {
      if (isNew) {
        onSubjectsChange(
          [...subjects, res.data].sort((a, b) => a.code.localeCompare(b.code))
        );
      } else {
        onSubjectsChange(
          subjects.map((s) => (s.id === res.data!.id ? res.data! : s))
        );
      }
      setEditing(null);
      showToast(
        isNew ? 'Subject added successfully' : 'Subject updated successfully',
        'success'
      );
    } else {
      showToast(res.error || 'Failed to save subject', 'error');
    }
  };

  const handleDelete = async (s: Subject) => {
    if (!confirm(`Delete Subject ${s.code} (${s.name})?`)) return;
    const res = await deleteSubject(s.id);
    if (res.success) {
      onSubjectsChange(subjects.filter((x) => x.id !== s.id));
      showToast('Subject deleted', 'success');
    } else {
      showToast(res.error || 'Failed to delete subject', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Filters & Add Bar */}
      <div className="bg-card border border-border rounded-lg p-3.5 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
          <div className="relative w-full md:w-72">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, Arabic name, short, teacher..."
              className="w-full pl-8 pr-3 py-1.5 rounded-md border border-border bg-background text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground font-medium">
              Showing {filteredSubjects.length} of {subjects.length} subjects
            </span>
            <button
              onClick={() => exportSubjectDetailsPdf({ subjects, sem: 'SEM-1' })}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-secondary hover:bg-secondary/80 text-secondary-foreground border border-border rounded-md text-xs font-semibold whitespace-nowrap"
              title="Download SEM-1 Subject Details PDF"
            >
              <FileDown className="w-3.5 h-3.5" /> SEM-1 PDF
            </button>
            <button
              onClick={() => exportSubjectDetailsPdf({ subjects, sem: 'SEM-2' })}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-secondary hover:bg-secondary/80 text-secondary-foreground border border-border rounded-md text-xs font-semibold whitespace-nowrap"
              title="Download SEM-2 Subject Details PDF"
            >
              <FileDown className="w-3.5 h-3.5" /> SEM-2 PDF
            </button>
            <button
              onClick={openAdd}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary hover:brightness-95 text-primary-foreground rounded-md text-xs font-semibold whitespace-nowrap shadow-xs"
            >
              <Plus className="w-4 h-4" /> Add Subject
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="flex items-center gap-1 text-muted-foreground font-semibold">
            <Filter className="w-3.5 h-3.5" /> Filters:
          </span>
          <select
            value={filterYear}
            onChange={(e) => setFilterYear(e.target.value)}
            className="px-2 py-1 rounded border border-border bg-background"
          >
            <option value="ALL">All Years</option>
            <option value="PG-1">PG-1</option>
            <option value="PG-2">PG-2</option>
          </select>
          <select
            value={filterSem}
            onChange={(e) => setFilterSem(e.target.value)}
            className="px-2 py-1 rounded border border-border bg-background"
          >
            <option value="ALL">All Semesters</option>
            <option value="SEM-1">SEM-1</option>
            <option value="SEM-2">SEM-2</option>
          </select>
          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="px-2 py-1 rounded border border-border bg-background"
          >
            <option value="ALL">All Classes</option>
            <option value="COM">COM (Common)</option>
            {classes.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-2 py-1 rounded border border-border bg-background"
          >
            <option value="ALL">All Types</option>
            <option value="book">Book</option>
            <option value="paper">Paper</option>
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-2 py-1 rounded border border-border bg-background"
          >
            <option value="ALL">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-x-auto max-h-[65vh]">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-muted">
              <tr>
                <th className="border border-border px-2.5 py-2 text-left font-bold">
                  Code
                </th>
                <th className="border border-border px-2.5 py-2 text-right font-bold">
                  Name (Arabic)
                </th>
                <th className="border border-border px-2.5 py-2 text-right font-bold">
                  Short
                </th>
                <th className="border border-border px-2.5 py-2 text-left font-bold">
                  Class
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Year
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Sem
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  P/Wk
                </th>
                <th className="border border-border px-2.5 py-2 text-center font-bold">
                  Usthad
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Type
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Status
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredSubjects.map((s) => (
                <tr key={s.id} className="hover:bg-muted/20">
                  <td className="border border-border px-2.5 py-1.5 font-mono font-semibold text-primary whitespace-nowrap">
                    {s.code}
                  </td>
                  <td
                    dir="rtl"
                    className="border border-border px-2.5 py-1.5 font-tajawal text-sm font-medium text-right"
                  >
                    {s.name}
                  </td>
                  <td
                    dir="rtl"
                    className="border border-border px-2.5 py-1.5 font-tajawal text-sm font-bold text-right whitespace-nowrap"
                  >
                    {s.short}
                  </td>
                  <td className="border border-border px-2.5 py-1.5 font-medium">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                        s.classes === 'COM'
                          ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                          : 'bg-muted text-foreground'
                      }`}
                    >
                      {s.classes}
                    </span>
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center font-semibold">
                    {s.year}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center font-semibold">
                    {s.sem}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center font-bold">
                    {s.period_week}
                  </td>
                  <td className="border border-border px-2.5 py-1.5 text-center font-bold">
                    {s.teacher_short || ''}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        s.type === 'book'
                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {s.type}
                    </span>
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        s.status === 'active'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center whitespace-nowrap">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        onClick={() => openEdit(s)}
                        className="p-1 rounded hover:bg-accent"
                        title="Edit"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(s)}
                        className="p-1 rounded hover:bg-destructive/10 text-destructive"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Card View */}
      <div className="md:hidden space-y-2.5">
        {filteredSubjects.map((s) => (
          <div
            key={s.id}
            className="bg-card border border-border rounded-lg p-3.5 space-y-2 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-mono text-xs font-bold text-primary">
                  {s.code}
                </span>
                <div
                  dir="rtl"
                  className="font-tajawal text-base font-bold mt-0.5"
                >
                  {s.name}{' '}
                  <span className="text-xs font-normal text-muted-foreground">
                    ({s.short})
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => openEdit(s)}
                  className="p-1.5 rounded border border-border"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(s)}
                  className="p-1.5 rounded border border-border text-destructive"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span className="px-2 py-0.5 rounded bg-muted font-semibold">
                {s.classes}
              </span>
              <span className="px-2 py-0.5 rounded bg-muted">
                {s.year} • {s.sem}
              </span>
              <span className="px-2 py-0.5 rounded bg-muted font-semibold">
                {s.period_week}/wk
              </span>
              {s.teacher_short && (
                <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-bold">
                  {s.teacher_short}
                </span>
              )}
              <span className="px-2 py-0.5 rounded bg-muted uppercase">
                {s.type}
              </span>
              <span
                className={`px-2 py-0.5 rounded uppercase font-bold ${
                  s.status === 'active'
                    ? 'bg-emerald-500/15 text-emerald-700'
                    : 'bg-rose-500/15 text-rose-600'
                }`}
              >
                {s.status}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Add / Edit Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditing(null)}
        >
          <div
            className="bg-card text-card-foreground border border-border rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
              <h3 className="font-bold text-base">
                {isNew ? 'Add New Subject' : `Edit Subject: ${editing.code}`}
              </h3>
              <button
                onClick={() => setEditing(null)}
                className="p-1 rounded hover:bg-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">
                    Subject Code *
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
                    placeholder="e.g. B2-PK01"
                    className="w-full px-3 py-1.5 rounded-md border border-border bg-background uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Arabic Name *
                  </label>
                  <input
                    dir="rtl"
                    type="text"
                    value={editing.name || ''}
                    onChange={(e) =>
                      setEditing({ ...editing, name: e.target.value })
                    }
                    className="w-full px-3 py-1.5 rounded-md border border-border bg-background font-tajawal text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Arabic Short *
                  </label>
                  <input
                    dir="rtl"
                    type="text"
                    value={editing.short || ''}
                    onChange={(e) =>
                      setEditing({ ...editing, short: e.target.value })
                    }
                    className="w-full px-3 py-1.5 rounded-md border border-border bg-background font-tajawal text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Year</label>
                  <select
                    value={editing.year || 'PG-1'}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        year: e.target.value as 'PG-1' | 'PG-2',
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-md border border-border bg-background"
                  >
                    <option value="PG-1">PG-1</option>
                    <option value="PG-2">PG-2</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Semester</label>
                  <select
                    value={editing.sem || 'SEM-1'}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        sem: e.target.value as 'SEM-1' | 'SEM-2',
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-md border border-border bg-background"
                  >
                    <option value="SEM-1">SEM-1</option>
                    <option value="SEM-2">SEM-2</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Period / Week
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={48}
                    value={editing.period_week ?? 1}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        period_week: Number(e.target.value),
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-md border border-border bg-background"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Type</label>
                  <select
                    value={editing.type || 'book'}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        type: e.target.value as 'book' | 'paper',
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-md border border-border bg-background"
                  >
                    <option value="book">book</option>
                    <option value="paper">paper</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status</label>
                  <select
                    value={editing.status || 'active'}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        status: e.target.value as 'active' | 'inactive',
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-md border border-border bg-background"
                  >
                    <option value="active">active</option>
                    <option value="inactive">inactive</option>
                  </select>
                </div>
              </div>

              {/* Multi-select Classes */}
              <div className="space-y-2 p-3 rounded-lg bg-muted/40 border border-border">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">
                    Classes ({isCom ? 'COM' : selectedClasses.join(', ') || 'None'})
                  </span>
                  <button
                    type="button"
                    onClick={toggleComMode}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold border ${
                      isCom
                        ? 'bg-violet-500/20 text-violet-700 dark:text-violet-300 border-violet-500/40'
                        : 'bg-background border-border text-muted-foreground'
                    }`}
                  >
                    {isCom ? 'COM Active (All Year Classes)' : 'Set as COM'}
                  </button>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {classes.map((cls) => {
                    const checked = selectedClasses.includes(cls);
                    return (
                      <button
                        type="button"
                        key={cls}
                        onClick={() => toggleClassSelection(cls)}
                        className={`px-2 py-1.5 rounded border text-center font-semibold transition-colors ${
                          checked
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background text-foreground border-border hover:bg-accent'
                        }`}
                      >
                        {cls}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Multi-select Usthads with per-teacher periods */}
              <div className="space-y-2 p-3 rounded-lg bg-muted/40 border border-border">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">
                    Assigned Usthad(s) (leave empty for blank)
                  </span>
                  <span
                    className={`text-[11px] font-semibold ${
                      totalAllocatedPeriods > (editing.period_week || 0)
                        ? 'text-destructive'
                        : 'text-muted-foreground'
                    }`}
                  >
                    Allocated: {totalAllocatedPeriods} / {editing.period_week || 0} periods
                  </span>
                </div>

                <select
                  value=""
                  onChange={(e) => addTeacherEntry(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-border bg-background"
                >
                  <option value="">+ Add Usthad to this subject...</option>
                  {teacherOptions.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.code} — {t.name}
                    </option>
                  ))}
                </select>

                {teacherEntries.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {teacherEntries.map((entry) => (
                      <div
                        key={entry.code}
                        className="flex items-center justify-between gap-2 bg-background border border-border rounded px-2.5 py-1.5"
                      >
                        <span className="font-bold text-primary">
                          {entry.code}
                        </span>
                        <div className="flex items-center gap-2">
                          <label className="text-[11px] text-muted-foreground">
                            Periods (0 = auto):
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={editing.period_week || 48}
                            value={entry.count}
                            onChange={(e) =>
                              updateTeacherCount(
                                entry.code,
                                Number(e.target.value)
                              )
                            }
                            className="w-16 px-2 py-0.5 rounded border border-border bg-background text-center"
                          />
                          <button
                            type="button"
                            onClick={() => removeTeacherEntry(entry.code)}
                            className="p-1 text-destructive hover:bg-destructive/10 rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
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
                onClick={handleSaveSubject}
                disabled={saving}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:brightness-95 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Subject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Usthad Period Workload & Availability Report */}
      <div className="bg-card border border-border rounded-lg shadow-xs overflow-hidden mt-6">
        <div className="px-4 py-3 bg-muted/60 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              Usthad Period Workload &amp; Availability Report ({workloadSem})
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Compares each Usthad&apos;s available YES periods per week against
              total active subject periods assigned.
            </p>
          </div>
          <div className="flex items-center gap-1 bg-background p-1 rounded-md border border-border">
            {(['SEM-1', 'SEM-2'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setWorkloadSem(s)}
                className={`px-3 py-1 rounded text-xs font-semibold transition-colors ${
                  workloadSem === s
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-muted">
              <tr>
                <th className="border border-border px-2.5 py-2 text-center font-bold w-16">
                  Code
                </th>
                <th className="border border-border px-2.5 py-2 text-left font-bold min-w-[180px]">
                  Usthad Name
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Available / Wk
                </th>
                <th className="border border-border px-2 py-2 text-center font-bold">
                  Required / Wk
                </th>
                <th className="border border-border px-2.5 py-2 text-center font-bold">
                  Status
                </th>
                <th className="border border-border px-2.5 py-2 text-left font-bold">
                  Assigned Subjects &amp; Classes
                </th>
              </tr>
            </thead>
            <tbody>
              {usthadWorkloadRows.map((row) => (
                <tr key={row.usthad.id} className="hover:bg-muted/20">
                  <td className="border border-border px-2 py-2 text-center font-bold text-primary">
                    {row.usthad.code}
                  </td>
                  <td className="border border-border px-2.5 py-2 font-medium">
                    {row.usthad.name}
                    {row.usthad.max_per_day !== null && (
                      <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                        Max {row.usthad.max_per_day}/day
                      </span>
                    )}
                  </td>
                  <td className="border border-border px-2 py-2 text-center font-bold">
                    {row.availablePeriods}
                  </td>
                  <td className="border border-border px-2 py-2 text-center font-bold">
                    {row.requiredPeriods}
                  </td>
                  <td className="border border-border px-2.5 py-2 text-center whitespace-nowrap">
                    {row.diff > 0 ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[11px]">
                        Extra +{row.diff} periods
                      </span>
                    ) : row.diff === 0 ? (
                      <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold text-[11px]">
                        Exact (0)
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold text-[11px]">
                        Needs {Math.abs(row.diff)} more
                      </span>
                    )}
                  </td>
                  <td className="border border-border px-2.5 py-2">
                    {row.assigned.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {row.assigned.map((a) => (
                          <span
                            key={a.code}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted border border-border text-[11px]"
                          >
                            <span className="font-mono font-bold text-primary">
                              {a.code}
                            </span>
                            <span dir="rtl" className="font-tajawal font-bold">
                              ({a.short})
                            </span>
                            <span className="text-muted-foreground">
                              [{a.classes}: {a.periods}/wk]
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
