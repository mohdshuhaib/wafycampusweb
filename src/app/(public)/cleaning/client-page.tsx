'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Search,
  MapPin,
  HeartPulse,
  CheckCircle2,
  XCircle,
  Brush,
  Clock,
  Send,
} from 'lucide-react';
import { Select } from '@/components/ui/select';
import { useLoading } from '@/components/ui/loading-provider';
import { createClient } from '@/utils/supabase/client';
import { useToast } from '@/components/ui/toast-provider';

type CleaningStatus = 'pending' | 'requested' | 'accepted' | 'rejected';

type StudentAssignment = {
  assignmentId: string;
  name: string;
  cicno: string;
  status: string;
  is_cleaned?: boolean;
  cleaning_status: CleaningStatus;
};

type PlaceData = {
  id: string;
  name: string;
  block: string;
  classAssigned: string | null;
  students: StudentAssignment[];
  cleaned: boolean;
  anyRejected?: boolean;
  count: number;
  assignedCount?: number;
  cleanedCount?: number;
  isFullCleaned?: boolean;
};

type DateRow = { id: string; date: string };

export default function ClientCleaningPage({
  places: initialPlaces,
  dates,
  currentDateId,
  allClasses,
}: {
  places: PlaceData[];
  dates: DateRow[];
  currentDateId: string;
  allClasses: string[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { startLoading, stopLoading } = useLoading();
  const supabase = createClient();
  const toast = useToast();

  const [places, setPlaces] = useState<PlaceData[]>(initialPlaces);
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterBlock, setFilterBlock] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterClass, setFilterClass] = useState('All');

  useEffect(() => {
    setPlaces(initialPlaces);
    stopLoading();
  }, [initialPlaces, searchParams, stopLoading]);

  const handleRequestCleaned = async (assignmentId: string) => {
    setRequestingId(assignmentId);
    const { data, error } = await supabase.rpc('submit_cleaning_request', {
      p_assignment_id: assignmentId,
    });
    setRequestingId(null);

    if (error || data === false) {
      toast.error(error?.message || 'Could not send cleaning request.');
      return;
    }

    setPlaces((prev) =>
      prev.map((p) => {
        if (!p.students.some((s) => s.assignmentId === assignmentId)) return p;
        const nextStudents = p.students.map((s) =>
          s.assignmentId === assignmentId
            ? { ...s, cleaning_status: 'requested' as CleaningStatus }
            : s
        );
        return {
          ...p,
          students: nextStudents,
          anyRejected: nextStudents.some(
            (s) => s.cleaning_status === 'rejected'
          ),
        };
      })
    );
    toast.success('Request sent to Cleaning Leader!');
  };

  const blocks = [
    'All',
    'Kitchen Block',
    'Academic Block',
    'Arham Block',
    'Masjid Block',
    'Special Block',
  ];
  const statuses = ['All', 'Cleaned', 'Not Cleaned', 'Default'];
  const classOptions = ['All', ...allClasses];

  const getPlaceStatusKind = (
    place: PlaceData
  ): 'cleaned' | 'not_cleaned' | 'default' => {
    if (place.isFullCleaned ?? place.cleaned) return 'cleaned';
    if (
      place.anyRejected ||
      place.students.some((s) => s.cleaning_status === 'rejected')
    ) {
      return 'not_cleaned';
    }
    return 'default';
  };

  const filteredPlaces = places
    .filter((place) => {
      if (filterBlock !== 'All' && place.block !== filterBlock) return false;

      const kind = getPlaceStatusKind(place);
      if (filterStatus === 'Cleaned' && kind !== 'cleaned') return false;
      if (filterStatus === 'Not Cleaned' && kind !== 'not_cleaned')
        return false;
      if (filterStatus === 'Default' && kind !== 'default') return false;

      if (filterClass !== 'All' && place.classAssigned !== filterClass)
        return false;

      if (search) {
        const s = search.toLowerCase();
        const inPlaceName = place.name.toLowerCase().includes(s);
        const inStudent = place.students.some(
          (st) =>
            st.name.toLowerCase().includes(s) ||
            st.cicno.toLowerCase().includes(s)
        );
        const inClass = (place.classAssigned || '').toLowerCase().includes(s);
        if (!inPlaceName && !inStudent && !inClass) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const classA = a.classAssigned || 'ZZZ_Unassigned';
      const classB = b.classAssigned || 'ZZZ_Unassigned';
      if (classA !== classB) {
        return classA.localeCompare(classB);
      }
      return a.name.localeCompare(b.name);
    });

  const renderStatusBadge = (place: PlaceData) => {
    const kind = getPlaceStatusKind(place);
    if (kind === 'cleaned') {
      return (
        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 text-xs font-semibold bg-emerald-500/15 px-2.5 py-1 rounded-full">
          <CheckCircle2 className="w-3.5 h-3.5" /> Cleaned
        </span>
      );
    }
    if (kind === 'not_cleaned') {
      return (
        <span className="inline-flex items-center gap-1 text-destructive text-xs font-semibold bg-destructive/10 px-2.5 py-1 rounded-full">
          <XCircle className="w-3.5 h-3.5" /> Not Cleaned
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-muted-foreground text-xs font-semibold bg-muted px-2.5 py-1 rounded-full">
        <Clock className="w-3.5 h-3.5" /> Default
      </span>
    );
  };

  const renderStudentControl = (s: StudentAssignment) => {
    return (
      <div
        key={s.assignmentId || s.cicno}
        className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-md border border-border bg-background/70 text-xs"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-foreground">{s.name}</span>
          <span className="text-[11px] font-mono text-muted-foreground">
            ({s.cicno})
          </span>
          {s.status !== 'present' && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold uppercase">
              {s.status}
            </span>
          )}
          {s.cleaning_status === 'rejected' && (
            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
              Not Cleaned (Rejected)
            </span>
          )}
        </div>

        {s.cleaning_status === 'accepted' ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
            <CheckCircle2 className="w-3 h-3" /> Cleaned
          </span>
        ) : s.cleaning_status === 'requested' ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
            <Clock className="w-3 h-3" /> Request Sent
          </span>
        ) : (
          <button
            type="button"
            disabled={requestingId === s.assignmentId}
            onClick={() => handleRequestCleaned(s.assignmentId)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
          >
            <Send className="w-3 h-3" />
            {requestingId === s.assignmentId
              ? 'Sending...'
              : 'In the sake of Allah, I have cleaned'}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="bg-card text-card-foreground border border-border rounded-lg p-5 sm:p-6 space-y-6 shadow-xs">
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1 min-w-[260px]">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted-foreground z-10">
            <Search className="h-4 w-4" />
          </div>
          <input
            type="text"
            placeholder="Search by student name, CIC no, or place..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm bg-card border border-input rounded-md text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-colors shadow-xs"
          />
        </div>

        <div className="flex flex-wrap gap-2.5 items-center w-full md:w-auto">
          <div className="w-full sm:w-36 flex-1">
            <Select
              value={currentDateId}
              onChange={(val) => {
                startLoading();
                router.push(`?dateId=${val}`);
              }}
              placeholder="Date..."
              options={dates.map((d) => ({
                value: d.id,
                label: new Date(d.date).toLocaleDateString('en-GB'),
              }))}
            />
          </div>
          <div className="w-full sm:w-36 flex-1">
            <Select
              value={filterClass}
              onChange={(val) => setFilterClass(val)}
              options={classOptions.map((c) => ({
                value: c,
                label: c === 'All' ? 'All Classes' : c,
              }))}
            />
          </div>
          <div className="w-full sm:w-36 flex-1">
            <Select
              value={filterBlock}
              onChange={(val) => setFilterBlock(val)}
              options={blocks.map((b) => ({
                value: b,
                label: b === 'All' ? 'All Blocks' : b,
              }))}
            />
          </div>
          <div className="w-full sm:w-40 flex-1">
            <Select
              value={filterStatus}
              onChange={(val) => setFilterStatus(val)}
              options={statuses.map((s) => ({
                value: s,
                label: s === 'All' ? 'All Status' : s,
              }))}
            />
          </div>
        </div>
      </div>

      {search && (
        <div className="bg-accent/40 border border-accent rounded-md p-3 text-center">
          <p className="text-accent-foreground text-xs font-medium flex justify-center items-center gap-2">
            <HeartPulse className="w-4 h-4" />
            {search.toLowerCase().includes('medical') ||
            search.toLowerCase().includes('leave')
              ? 'Student is on Medical/Leave today.'
              : "If you don't see your name, you don't have cleaning today. Enjoy your day with a smile! 😊"}
          </p>
        </div>
      )}

      {places.length === 0 ? (
        <div className="p-8 text-center bg-muted/30 rounded-md border border-dashed border-border">
          <Brush className="w-8 h-8 mx-auto text-muted-foreground mb-2 opacity-50" />
          <p className="text-foreground font-medium text-sm">
            No places available for cleaning today.
          </p>
        </div>
      ) : filteredPlaces.length === 0 ? (
        <div className="p-8 text-center bg-muted/30 rounded-md border border-dashed border-border">
          <Brush className="w-8 h-8 mx-auto text-muted-foreground mb-2 opacity-50" />
          <p className="text-foreground font-medium text-sm">
            {filterClass !== 'All'
              ? `No cleaning assigned for Class ${filterClass} today. Have a great day!`
              : 'No places match your search criteria.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Cards View */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:hidden">
            {filteredPlaces.map((place, idx) => (
              <div
                key={place.id}
                className="bg-card text-card-foreground p-4 rounded-lg border border-border shadow-xs flex flex-col gap-3"
              >
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <div className="text-xs text-muted-foreground mb-0.5">
                      #{idx + 1} •{' '}
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        {place.block}
                      </span>
                    </div>
                    <Link
                      href={`/cleaning/${place.id}`}
                      className="font-semibold text-base text-primary hover:underline"
                    >
                      {place.name}
                    </Link>
                  </div>
                  {renderStatusBadge(place)}
                </div>

                <div className="bg-muted/40 p-3 rounded-md border border-border space-y-2">
                  <div className="text-xs font-semibold text-foreground">
                    Assigned To:{' '}
                    <span className="text-primary font-bold">
                      {place.classAssigned || 'Unassigned'}
                    </span>
                  </div>
                  {place.students.length > 0 ? (
                    <div className="space-y-1.5">
                      {place.students.map((s) => renderStudentControl(s))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">
                      No specific students assigned yet.
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto rounded-md border border-border bg-card">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-muted/50 border-b border-border">
                <tr>
                  <th className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Sl No
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Cleaning Place
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Block
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Assigned To &amp; Request
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredPlaces.map((place, idx) => (
                  <tr
                    key={place.id}
                    className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                  >
                    <td className="py-3 px-4 text-muted-foreground">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4">
                      <Link
                        href={`/cleaning/${place.id}`}
                        className="font-semibold text-primary hover:underline flex items-center gap-1.5"
                      >
                        {place.name}
                      </Link>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 text-xs bg-secondary text-secondary-foreground px-2 py-0.5 rounded-sm font-medium whitespace-nowrap">
                        <MapPin className="w-3 h-3" /> {place.block}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs space-y-1.5">
                        <div className="font-semibold text-foreground">
                          {place.classAssigned || 'Unassigned'}
                        </div>
                        {place.students.length > 0 ? (
                          <div className="space-y-1.5">
                            {place.students.map((s) => renderStudentControl(s))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground italic">
                            No students assigned
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {renderStatusBadge(place)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
