'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Check,
  X,
  Search,
  Send,
} from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { useRouter } from 'next/navigation';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast-provider';

type CleaningStatus = 'pending' | 'requested' | 'accepted' | 'rejected';

type StudentAssignment = {
  id: string;
  student_cicno: string;
  is_cleaned: boolean;
  cleaning_status: CleaningStatus;
  requested_at?: string | null;
  students: { name: string; class: string };
};

type PlaceData = {
  id: string;
  name: string;
  block: string;
  floor: string;
  assignments: StudentAssignment[];
  assignedCount: number;
  cleanedCount: number;
  isFullCleaned: boolean;
  cleaned: boolean;
};

type DateRow = { id: string; date: string };

export default function CheckClient({
  placesData,
  dates,
  dateStr,
  dateId,
}: {
  placesData: PlaceData[];
  dates: DateRow[];
  dateStr: string;
  dateId: string;
}) {
  const [places, setPlaces] = useState<PlaceData[]>(placesData);
  const [loadingActionId, setLoadingActionId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterBlock, setFilterBlock] = useState('All');
  const [filterClass, setFilterClass] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');

  const supabase = createClient();
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    setPlaces(placesData);
  }, [placesData]);

  // Update individual student cleaning status (accept or reject)
  const handleStudentDecision = async (
    assignmentId: string,
    decision: 'accepted' | 'rejected'
  ) => {
    const isCleaned = decision === 'accepted';
    const previousPlaces = [...places];

    setPlaces((prev) =>
      prev.map((p) => {
        if (!p.assignments.some((a) => a.id === assignmentId)) return p;
        const newAssignments = p.assignments.map((a) =>
          a.id === assignmentId
            ? { ...a, cleaning_status: decision, is_cleaned: isCleaned }
            : a
        );
        const cleanedCount = newAssignments.filter(
          (a) => a.cleaning_status === 'accepted'
        ).length;
        const isFull =
          newAssignments.length > 0 && cleanedCount === newAssignments.length;
        return {
          ...p,
          assignments: newAssignments,
          cleanedCount,
          isFullCleaned: isFull,
          cleaned: isFull,
        };
      })
    );

    setLoadingActionId(assignmentId);
    const { error } = await supabase
      .from('student_cleaning_assignments')
      .update({ cleaning_status: decision, is_cleaned: isCleaned })
      .eq('id', assignmentId);
    setLoadingActionId(null);

    if (error) {
      toast.error(error.message || 'Failed to update status');
      setPlaces(previousPlaces);
    } else {
      toast.success(
        decision === 'accepted'
          ? 'Marked as Cleaned (Accepted)'
          : 'Marked as Not Cleaned (Rejected)'
      );
      router.refresh();
    }
  };

  // Accept or Reject all students in a place
  const handlePlaceDecisionAll = async (
    place: PlaceData,
    decision: 'accepted' | 'rejected'
  ) => {
    const isCleaned = decision === 'accepted';
    const assignmentIds = place.assignments.map((a) => a.id);
    if (assignmentIds.length === 0) return;

    const previousPlaces = [...places];

    setPlaces((prev) =>
      prev.map((p) => {
        if (p.id !== place.id) return p;
        const newAssignments = p.assignments.map((a) => ({
          ...a,
          cleaning_status: decision,
          is_cleaned: isCleaned,
        }));
        const cleanedCount = isCleaned ? newAssignments.length : 0;
        return {
          ...p,
          assignments: newAssignments,
          cleanedCount,
          isFullCleaned: isCleaned,
          cleaned: isCleaned,
        };
      })
    );

    setLoadingActionId(place.id);
    const { error } = await supabase
      .from('student_cleaning_assignments')
      .update({ cleaning_status: decision, is_cleaned: isCleaned })
      .in('id', assignmentIds);
    setLoadingActionId(null);

    if (error) {
      toast.error(error.message || 'Failed to update place status');
      setPlaces(previousPlaces);
    } else {
      toast.success(
        decision === 'accepted'
          ? `${place.name} marked Cleaned`
          : `${place.name} marked Not Cleaned`
      );
      router.refresh();
    }
  };

  const blocks = [
    'All',
    ...Array.from(new Set(places.map((p) => p.block).filter(Boolean))),
  ].sort();
  const classes = [
    'All',
    ...Array.from(
      new Set(
        places
          .flatMap((p) => p.assignments.map((a) => a.students?.class))
          .filter(Boolean)
      )
    ),
  ].sort();
  const statusOptions = [
    'All',
    'Requested',
    'Default',
    'Cleaned',
    'Not Cleaned',
  ];

  // Priority helper:
  // 0 = at least 1 student has 'requested' (top rows)
  // 1 = at least 1 student is 'pending' (middle rows)
  // 2 = all students are 'accepted' or 'rejected' (bottom rows)
  const getPlacePriority = (p: PlaceData): number => {
    if (p.assignments.some((a) => a.cleaning_status === 'requested')) return 0;
    if (p.assignments.some((a) => a.cleaning_status === 'pending')) return 1;
    return 2;
  };

  const filteredPlaces = useMemo(() => {
    const q = search.trim().toLowerCase();
    return places
      .filter((p) => filterBlock === 'All' || p.block === filterBlock)
      .filter(
        (p) =>
          filterClass === 'All' ||
          p.assignments.some((a) => a.students?.class === filterClass)
      )
      .filter((p) => {
        if (filterStatus === 'All') return true;
        if (filterStatus === 'Requested') {
          return p.assignments.some((a) => a.cleaning_status === 'requested');
        }
        if (filterStatus === 'Cleaned') return p.isFullCleaned;
        if (filterStatus === 'Not Cleaned') {
          return (
            !p.isFullCleaned &&
            p.assignments.some((a) => a.cleaning_status === 'rejected')
          );
        }
        if (filterStatus === 'Default') {
          return (
            !p.isFullCleaned &&
            !p.assignments.some((a) => a.cleaning_status === 'requested') &&
            !p.assignments.some((a) => a.cleaning_status === 'rejected')
          );
        }
        return true;
      })
      .filter((p) => {
        if (!q) return true;
        const inPlace = p.name.toLowerCase().includes(q);
        const inStudent = p.assignments.some(
          (a) =>
            a.student_cicno.toLowerCase().includes(q) ||
            (a.students?.name || '').toLowerCase().includes(q)
        );
        return inPlace || inStudent;
      })
      .sort((a, b) => {
        const pa = getPlacePriority(a);
        const pb = getPlacePriority(b);
        if (pa !== pb) return pa - pb;
        return a.name.localeCompare(b.name);
      });
  }, [places, filterBlock, filterClass, filterStatus, search]);

  const requestedCount = places.filter((p) =>
    p.assignments.some((a) => a.cleaning_status === 'requested')
  ).length;
  const cleanedCountTotal = places.filter((p) => p.isFullCleaned).length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight">
            Check &amp; Approve Cleaning
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Date: <span className="font-semibold">{dateStr || 'N/A'}</span> •
            Requests Waiting:{' '}
            <span className="font-bold text-amber-600 dark:text-amber-400">
              {requestedCount}
            </span>{' '}
            • Cleaned:{' '}
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              {cleanedCountTotal}/{places.length}
            </span>
          </p>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-card border border-border rounded-lg p-3.5 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by place, student CIC no, or student name..."
              className="w-full pl-9 pr-3 py-2 rounded-md border border-input bg-background text-xs"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="w-36">
              <Select
                value={dateId}
                onChange={(val) => router.push(`?dateId=${val}`)}
                options={dates.map((d) => ({
                  value: d.id,
                  label: new Date(d.date).toLocaleDateString('en-GB'),
                }))}
              />
            </div>
            <div className="w-36">
              <Select
                value={filterBlock}
                onChange={setFilterBlock}
                options={blocks.map((b) => ({
                  value: b,
                  label: b === 'All' ? 'All Blocks' : b,
                }))}
              />
            </div>
            <div className="w-32">
              <Select
                value={filterClass}
                onChange={setFilterClass}
                options={classes.map((c) => ({
                  value: c,
                  label: c === 'All' ? 'All Classes' : c,
                }))}
              />
            </div>
            <div className="w-36">
              <Select
                value={filterStatus}
                onChange={setFilterStatus}
                options={statusOptions.map((s) => ({
                  value: s,
                  label: s === 'All' ? 'All Status' : s,
                }))}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Places List */}
      {filteredPlaces.length === 0 ? (
        <div className="bg-card border border-dashed border-border rounded-lg p-10 text-center text-sm text-muted-foreground">
          No places match your filter criteria.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPlaces.map((place) => {
            const hasRequest = place.assignments.some(
              (a) => a.cleaning_status === 'requested'
            );
            const anyRejected = place.assignments.some(
              (a) => a.cleaning_status === 'rejected'
            );

            return (
              <div
                key={place.id}
                className={`bg-card border rounded-lg p-4 shadow-xs space-y-3 ${
                  hasRequest
                    ? 'border-amber-500/60 ring-1 ring-amber-500/30'
                    : 'border-border'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-2.5">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-sm sm:text-base text-foreground">
                        {place.name}
                      </h3>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-secondary text-secondary-foreground font-medium">
                        {place.block}
                      </span>
                      {hasRequest && (
                        <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
                          <Send className="w-3 h-3" /> Request Received
                        </span>
                      )}
                      {place.isFullCleaned ? (
                        <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Cleaned
                        </span>
                      ) : anyRejected ? (
                        <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold">
                          <XCircle className="w-3 h-3" /> Not Cleaned
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-muted text-muted-foreground font-semibold">
                          <Clock className="w-3 h-3" /> Default
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={loadingActionId === place.id}
                      onClick={() => handlePlaceDecisionAll(place, 'accepted')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" /> Accept All
                    </button>
                    <button
                      type="button"
                      disabled={loadingActionId === place.id}
                      onClick={() => handlePlaceDecisionAll(place, 'rejected')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" /> Reject All
                    </button>
                  </div>
                </div>

                {/* Individual Students */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {place.assignments.map((a) => (
                    <div
                      key={a.id}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-md border text-xs ${
                        a.cleaning_status === 'requested'
                          ? 'bg-amber-500/10 border-amber-500/40'
                          : 'bg-muted/30 border-border'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-foreground">
                          {a.students?.name}{' '}
                          <span className="font-mono text-muted-foreground">
                            ({a.student_cicno})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] mt-0.5">
                          <span className="text-muted-foreground">
                            {a.students?.class}
                          </span>
                          <span>•</span>
                          {a.cleaning_status === 'requested' && (
                            <span className="font-bold text-amber-700 dark:text-amber-300">
                              Requested
                            </span>
                          )}
                          {a.cleaning_status === 'accepted' && (
                            <span className="font-bold text-emerald-700 dark:text-emerald-300">
                              Cleaned (Accepted)
                            </span>
                          )}
                          {a.cleaning_status === 'rejected' && (
                            <span className="font-bold text-rose-700 dark:text-rose-300">
                              Not Cleaned (Rejected)
                            </span>
                          )}
                          {a.cleaning_status === 'pending' && (
                            <span className="font-semibold text-muted-foreground">
                              Default
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={loadingActionId === a.id}
                          onClick={() =>
                            handleStudentDecision(a.id, 'accepted')
                          }
                          className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors ${
                            a.cleaning_status === 'accepted'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-background border-border hover:bg-emerald-500/15 hover:text-emerald-700'
                          }`}
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={loadingActionId === a.id}
                          onClick={() =>
                            handleStudentDecision(a.id, 'rejected')
                          }
                          className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors ${
                            a.cleaning_status === 'rejected'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-background border-border hover:bg-rose-500/15 hover:text-rose-700'
                          }`}
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
