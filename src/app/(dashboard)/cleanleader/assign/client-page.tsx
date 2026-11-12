'use client';

import { useState, useEffect, useMemo } from 'react';
import { Calendar, ClipboardList, Plus, Trash2, Users, CheckCircle2, AlertCircle, RotateCcw, X, ShieldAlert, Check } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/components/ui/toast-provider';
import { useLoading } from '@/components/ui/loading-provider';
import { Select } from '@/components/ui/select';
import { computeClassRotations, RawStudent, RawAssignment } from '@/utils/cleaning-rotation';

type DateRow = { id: string; date: string };
type Place = { id: string; name: string; block: string; floor: string; count: number };
type Assignment = { id: string; class_name: string; place_id: string };

export default function AssignPlacesClient({
  dates,
  currentDateId,
  places,
  assignments,
  classes,
  classStudentCounts,
  studentAssignmentsCounts,
  students = [],
  allHistoricalAssignments = []
}: {
  dates: DateRow[];
  currentDateId: string;
  places: Place[];
  assignments: Assignment[];
  classes: string[];
  classStudentCounts: Record<string, number>;
  studentAssignmentsCounts: Record<string, number>;
  students?: RawStudent[];
  allHistoricalAssignments?: RawAssignment[];
}) {
  const supabase = createClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const { startLoading, stopLoading } = useLoading();

  const [viewingRotationClass, setViewingRotationClass] = useState<string | null>(null);

  // Compute fair rotation data for all classes
  const rotationData = useMemo(() => {
    return computeClassRotations({
      students,
      allAssignments: allHistoricalAssignments,
      allDates: dates,
      currentDateId
    });
  }, [students, allHistoricalAssignments, dates, currentDateId]);

  useEffect(() => {
    stopLoading();
  }, [searchParams, stopLoading]);

  // Create Date Form
  const [newDateStr, setNewDateStr] = useState(new Date().toISOString().split('T')[0]);

  // Assign Form
  const [selectedPlaces, setSelectedPlaces] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [activeBlock, setActiveBlock] = useState<string>('All');
  
  // Assignment Filter
  const [assignmentFilter, setAssignmentFilter] = useState<'all' | 'completed' | 'partial' | 'not-assigned'>('all');

  // Compute allocated and unassigned student counts for each class on this date
  const classAllocatedCounts: Record<string, number> = {};
  for (const a of assignments) {
    const place = places.find(p => p.id === a.place_id);
    if (place) {
      classAllocatedCounts[a.class_name] = (classAllocatedCounts[a.class_name] || 0) + place.count;
    }
  }

  const classUnassignedCounts: Record<string, number> = {};
  for (const c of classes) {
    const total = classStudentCounts[c] || 0;
    const allocated = classAllocatedCounts[c] || 0;
    classUnassignedCounts[c] = Math.max(0, total - allocated);
  }

  // Classes that still have students left to assign
  const availableClasses = classes.filter(c => (classUnassignedCounts[c] || 0) > 0);

  const handleCreateDate = async (e: React.FormEvent) => {
    e.preventDefault();
    startLoading();
    const { data, error } = await supabase.from('cleaning_dates').insert({ date: newDateStr }).select().single();
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Created list for date ' + newDateStr);
      router.push(`?dateId=${data.id}`);
    }
    stopLoading();
  };

  const togglePlace = (placeId: string) => {
    if (!selectedClass) {
      toast.error('Please select a class first to check student capacity.');
      return;
    }

    const isAdding = !selectedPlaces.includes(placeId);
    
    if (isAdding) {
      const placeCount = places.find(p => p.id === placeId)?.count || 0;
      const currentlyNeeded = selectedPlaces.reduce((sum, id) => sum + (places.find(p => p.id === id)?.count || 0), 0);
      const remainingCapacity = classUnassignedCounts[selectedClass] || 0;

      if (currentlyNeeded + placeCount > remainingCapacity) {
        toast.error(`Cannot assign! Selected places require ${currentlyNeeded + placeCount} students, but Class ${selectedClass} only has ${remainingCapacity} unassigned students left.`);
        return;
      }
    }

    setSelectedPlaces(prev => 
      isAdding ? [...prev, placeId] : prev.filter(id => id !== placeId)
    );
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentDateId) { toast.error('Select a date first'); return; }
    if (selectedPlaces.length === 0) { toast.error('Select at least one place'); return; }
    if (!selectedClass) { toast.error('Select a class'); return; }
    
    startLoading();
    
    const inserts = selectedPlaces.map(p => ({
      date_id: currentDateId,
      place_id: p,
      class_name: selectedClass
    }));

    const { error } = await supabase.from('class_assignments').insert(inserts);
    
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Assigned successfully');
      setSelectedPlaces([]);
      setSelectedClass('');
      router.refresh();
    }
    stopLoading();
  };

  const handleRemove = async (assignment: any) => {
    if (!confirm('Remove assignment?')) return;
    startLoading();

    // 1. Delete all student assignments for this place & date
    const { error: saError } = await supabase
      .from('student_cleaning_assignments')
      .delete()
      .eq('date_id', currentDateId)
      .eq('place_id', assignment.place_id);

    if (saError) {
      toast.error(saError.message);
      stopLoading();
      return;
    }

    // 2. Delete the class assignment
    const { error } = await supabase.from('class_assignments').delete().eq('id', assignment.id);
    if (error) toast.error(error.message);
    else {
      toast.success('Assignment removed');
      router.refresh();
    }
    stopLoading();
  };

  const handleDeleteDate = async () => {
    if (!currentDateId) return;
    if (!confirm('WARNING: Are you sure you want to delete this entire date and ALL associated cleaning assignments and student progress? This cannot be undone.')) return;
    
    startLoading();
    
    // 1. Delete student assignments
    await supabase.from('student_cleaning_assignments').delete().eq('date_id', currentDateId);
    
    // 2. Delete class assignments
    await supabase.from('class_assignments').delete().eq('date_id', currentDateId);
    
    // 3. Delete the date itself
    const { error } = await supabase.from('cleaning_dates').delete().eq('id', currentDateId);
    
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Date deleted successfully');
      router.push('/cleanleader/assign');
    }
    stopLoading();
  };

  const floorWeights: Record<string, number> = { 'Ground': 0, 'Floor1': 1, 'Floor2': 2, 'Floor3': 3 };
  const sortedPlaces = [...places].sort((a, b) => (floorWeights[a.floor] ?? 0) - (floorWeights[b.floor] ?? 0));

  const filteredAssignments = assignments.filter(a => {
    if (assignmentFilter === 'all') return true;
    const place = places.find(p => p.id === a.place_id);
    const needed = place?.count || 0;
    const assigned = studentAssignmentsCounts[a.place_id] || 0;
    
    if (assignmentFilter === 'completed') return assigned >= needed;
    if (assignmentFilter === 'partial') return assigned > 0 && assigned < needed;
    if (assignmentFilter === 'not-assigned') return assigned === 0;
    return true;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight">Assign Classes</h1>
          <p className="text-sm text-muted-foreground">Allocate campus cleaning areas to classes and track remaining student capacity.</p>
        </div>
      </div>

      {/* Class Student Status / Capacity Overview */}
      {currentDateId && classes.length > 0 && (
        <div className="bg-card text-card-foreground border border-border rounded-lg p-4 sm:p-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              <h2 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                Classes, Capacity & Turn Queue (Option 1)
              </h2>
            </div>
            <span className="text-[11px] text-muted-foreground">
              Click &quot;Queue&quot; on any class to view who is next in line for cleaning
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {classes.map(cls => {
              const total = classStudentCounts[cls] || 0;
              const allocated = classAllocatedCounts[cls] || 0;
              const unassigned = classUnassignedCounts[cls] || 0;
              const isSelected = selectedClass === cls;
              const isCompleted = unassigned === 0 && total > 0;
              const summary = rotationData.getClassSummary(cls);

              return (
                <div 
                  key={cls}
                  onClick={() => {
                    if (unassigned > 0) {
                      setSelectedClass(cls);
                      setSelectedPlaces([]);
                    }
                  }}
                  className={`p-2.5 rounded-md border text-xs transition-all flex flex-col justify-between ${
                    isSelected 
                      ? 'border-primary bg-primary/10 shadow-xs' 
                      : unassigned > 0
                        ? 'border-border bg-muted/20 hover:border-border/80 cursor-pointer'
                        : 'border-border/50 bg-muted/10 opacity-70 cursor-default'
                  }`}
                >
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="font-semibold text-foreground">{cls}</span>
                      {isCompleted ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-accent-foreground" />
                      ) : (
                        <span className="text-[10px] font-semibold text-primary px-1.5 py-0.2 bg-primary/15 rounded-sm">
                          {unassigned} left
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {isCompleted ? (
                        <span className="text-accent-foreground font-medium">All {total} assigned</span>
                      ) : (
                        <span>{allocated}/{total} assigned</span>
                      )}
                    </div>
                  </div>

                  {/* Turn / Cycle Status Badge */}
                  {summary && summary.eligibleStudents > 0 && (
                    <div className="flex items-center justify-between text-[10px] pt-1.5 border-t border-border/60 mt-2">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        C{summary.currentCycle}: {summary.pendingInCycle} due
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewingRotationClass(cls);
                        }}
                        className="text-[10px] font-semibold text-primary hover:underline px-1 py-0.2 rounded hover:bg-primary/10 transition-colors"
                        title={`View ${cls} Turn Queue`}
                      >
                        Queue
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Sidebar Controls */}
        <div className="space-y-5">
          {/* Select Date */}
          <div className="bg-card text-card-foreground border border-border rounded-lg p-5 shadow-xs">
            <div className="flex justify-between items-center mb-3">
              <h2 className="text-base font-semibold flex items-center gap-2 text-foreground">
                <Calendar className="w-4 h-4 text-primary" /> Select Date
              </h2>
              {currentDateId && (
                <button 
                  onClick={handleDeleteDate}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-destructive bg-destructive/10 hover:bg-destructive/20 rounded-md transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete List
                </button>
              )}
            </div>
            <Select 
              value={currentDateId}
              onChange={(val) => { startLoading(); router.push(`?dateId=${val}`); }}
              placeholder="Select a date..."
              options={dates.map(d => ({
                value: d.id,
                label: new Date(d.date).toLocaleDateString('en-GB')
              }))}
            />
          </div>

          {/* New Date List */}
          <div className="bg-card text-card-foreground border border-border rounded-lg p-5 shadow-xs">
            <h2 className="text-base font-semibold mb-3 flex items-center gap-2 text-foreground">
              <Plus className="w-4 h-4 text-primary" /> New Date List
            </h2>
            <form onSubmit={handleCreateDate} className="space-y-3">
              <input 
                type="date" 
                value={newDateStr}
                onChange={e => setNewDateStr(e.target.value)}
                required
                className="w-full px-3 py-1.5 bg-card border border-input rounded-md text-foreground focus:outline-none focus:ring-2 focus:ring-ring text-sm shadow-xs"
              />
              <button type="submit" className="w-full py-2 px-3 bg-secondary text-secondary-foreground hover:bg-secondary/80 rounded-md font-medium text-sm transition-colors shadow-xs">
                Create
              </button>
            </form>
          </div>

          {/* Assign Class Form */}
          {currentDateId && (
            <div className="bg-card text-card-foreground border border-border border-l-4 border-l-primary p-5 rounded-lg shadow-xs">
              <h2 className="text-base font-semibold mb-3 text-foreground">Assign Class</h2>
              <form onSubmit={handleAssign} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">Class</label>
                  <Select 
                    required 
                    value={selectedClass} 
                    onChange={val => {
                      setSelectedClass(val);
                      setSelectedPlaces([]); // Reset places to validate limits correctly
                    }} 
                    placeholder={availableClasses.length === 0 ? "All classes fully allocated" : "Select class with unassigned students..."}
                    options={availableClasses.map(c => {
                      const s = rotationData.getClassSummary(c);
                      return {
                        value: c,
                        label: s && s.eligibleStudents > 0
                          ? `${c} (${classUnassignedCounts[c]} left today • Cycle ${s.currentCycle}: ${s.pendingInCycle} due in turn)`
                          : `${c} (${classUnassignedCounts[c]} unassigned / ${classStudentCounts[c] || 0} total)`
                      };
                    })}
                  />
                </div>
                
                <div className="space-y-2">
                  <label className="text-xs font-medium text-foreground flex justify-between items-center">
                    <span>Select Places</span>
                    <span className="text-xs text-primary font-semibold">
                      {selectedClass ? (
                        <>
                          Allocated: {selectedPlaces.reduce((sum, id) => sum + (places.find(p => p.id === id)?.count || 0), 0)} / {classUnassignedCounts[selectedClass] || 0} unassigned
                        </>
                      ) : (
                        <>{selectedPlaces.length} selected</>
                      )}
                    </span>
                  </label>
                  
                  {/* Block Filter Tabs */}
                  {places.length > 0 && (
                    <div className="flex gap-1.5 overflow-x-auto pb-1.5 mb-1.5">
                      {['All', ...Array.from(new Set(places.map(p => p.block)))].map(block => (
                        <button
                          key={block}
                          type="button"
                          onClick={() => setActiveBlock(block)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                            activeBlock === block 
                              ? 'bg-primary text-primary-foreground shadow-xs font-semibold' 
                              : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'
                          }`}
                        >
                          {block === 'All' ? 'All Blocks' : `${block}`}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                    {sortedPlaces
                      .filter(p => !assignments.some(a => a.place_id === p.id))
                      .filter(p => activeBlock === 'All' || p.block === activeBlock)
                      .map(p => {
                      const isSelected = selectedPlaces.includes(p.id);
                      return (
                        <div 
                          key={p.id}
                          onClick={() => togglePlace(p.id)}
                          className={`p-2.5 rounded-md border cursor-pointer transition-colors flex items-center justify-between text-xs ${
                            isSelected 
                              ? 'bg-primary/10 text-foreground border-primary' 
                              : 'bg-card border-border hover:border-border/80 text-foreground'
                          }`}
                        >
                          <div>
                            <p className="font-semibold flex items-center gap-1.5">
                              {p.name}
                              <span className="text-[10px] px-1.5 py-0.2 bg-secondary text-secondary-foreground rounded-sm font-normal">{p.floor || 'Ground'}</span>
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">{p.block}</p>
                          </div>
                          <div className="text-[11px] font-semibold px-2 py-0.5 rounded-sm bg-secondary text-secondary-foreground">
                            Needs: {p.count}
                          </div>
                        </div>
                      );
                    })}
                    {sortedPlaces
                      .filter(p => !assignments.some(a => a.place_id === p.id))
                      .filter(p => activeBlock === 'All' || p.block === activeBlock)
                      .length === 0 && (
                      <div className="text-center p-4 text-xs text-muted-foreground bg-muted/20 rounded-md border border-dashed border-border">
                        No places available in this block for this date.
                      </div>
                    )}
                  </div>
                </div>

                <button 
                  type="submit" 
                  disabled={availableClasses.length === 0 || selectedPlaces.length === 0 || !selectedClass}
                  className="w-full py-2 px-3 bg-primary hover:brightness-95 text-primary-foreground rounded-md font-medium text-sm transition-colors shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Assign to Selected Places
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Assignments List */}
        <div className="lg:col-span-2 bg-card text-card-foreground border border-border rounded-lg p-5 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-5">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-primary" />
              <h2 className="text-base font-semibold text-foreground">Assignments for Selected Date</h2>
            </div>
            
            {currentDateId && assignments.length > 0 && (
              <Select 
                value={assignmentFilter}
                onChange={(val) => setAssignmentFilter(val as any)}
                options={[
                  { value: 'all', label: 'All Assignments' },
                  { value: 'completed', label: 'Completed' },
                  { value: 'partial', label: 'Partial' },
                  { value: 'not-assigned', label: 'Not Assigned' },
                ]}
                className="w-full sm:w-44"
              />
            )}
          </div>
          
          {!currentDateId ? (
            <p className="text-muted-foreground text-center text-sm py-8">Please select or create a date to manage assignments.</p>
          ) : assignments.length === 0 ? (
            <div className="p-8 text-center bg-muted/30 rounded-md border border-dashed border-border">
              <ClipboardList className="w-8 h-8 mx-auto text-muted-foreground mb-2 opacity-50" />
              <p className="text-foreground font-medium text-sm">No assignments yet for this date.</p>
            </div>
          ) : filteredAssignments.length === 0 ? (
            <div className="p-8 text-center bg-muted/30 rounded-md border border-dashed border-border">
              <p className="text-muted-foreground font-medium text-sm">No assignments match this filter.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredAssignments.map(a => {
                const place = places.find(p => p.id === a.place_id);
                const needed = place?.count || 0;
                const assigned = studentAssignmentsCounts[a.place_id] || 0;
                
                return (
                  <div key={a.id} className="flex justify-between items-center p-3.5 bg-muted/30 rounded-md border border-border hover:border-border/80 transition-colors">
                    <div>
                      <h3 className="font-semibold text-sm text-foreground flex items-center flex-wrap gap-2">
                        {place?.name || 'Unknown Place'}
                        {assigned >= needed && needed > 0 ? (
                           <span className="text-[11px] bg-accent text-accent-foreground px-2 py-0.5 rounded-sm font-semibold">Completed ({assigned}/{needed})</span>
                        ) : assigned > 0 ? (
                           <span className="text-[11px] bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-sm font-semibold">Partial ({assigned}/{needed})</span>
                        ) : (
                           <span className="text-[11px] bg-secondary text-secondary-foreground px-2 py-0.5 rounded-sm font-semibold">Not Assigned (0/{needed})</span>
                        )}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5">Assigned to: <span className="font-semibold text-primary">{a.class_name}</span> ({needed} students capacity)</p>
                    </div>
                    <button onClick={() => handleRemove(a)} className="p-1.5 text-destructive hover:bg-destructive/10 rounded-md transition-colors" title="Remove assignment">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>

      </div>

      {/* Fair Turn / Rotation Queue Modal */}
      {viewingRotationClass && (() => {
        const summary = rotationData.getClassSummary(viewingRotationClass);
        if (!summary) return null;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
            <div className="bg-card text-card-foreground border border-border rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
              {/* Modal Header */}
              <div className="p-4 sm:p-5 border-b border-border bg-muted/40 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold">
                    <RotateCcw className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-base text-foreground leading-tight">
                        Class {viewingRotationClass} Turn Queue
                      </h3>
                      <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-primary text-primary-foreground">
                        Cycle {summary.currentCycle}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Strict Round-Robin Fairness: Students with the least cleanings are assigned first.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setViewingRotationClass(null)}
                  className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Progress & Summary Bar */}
              <div className="p-4 bg-muted/20 border-b border-border grid grid-cols-3 gap-2 text-center text-xs">
                <div className="p-2 bg-card rounded-md border border-border">
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold block">Eligible Cleaners</span>
                  <span className="text-base font-bold text-foreground">{summary.eligibleStudents} students</span>
                </div>
                <div className="p-2 bg-emerald-500/10 rounded-md border border-emerald-500/30">
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-300 uppercase font-semibold block">Due Next (In Turn)</span>
                  <span className="text-base font-bold text-emerald-600 dark:text-emerald-400">{summary.pendingInCycle} students</span>
                </div>
                <div className="p-2 bg-blue-500/10 rounded-md border border-blue-500/30">
                  <span className="text-[10px] text-blue-700 dark:text-blue-300 uppercase font-semibold block">Turn Finished (Rested)</span>
                  <span className="text-base font-bold text-blue-600 dark:text-blue-400">{summary.completedInCycle} students</span>
                </div>
              </div>

              {/* Students Queue Table */}
              <div className="p-4 overflow-y-auto flex-1">
                {summary.turnQueue.length === 0 ? (
                  <p className="text-center text-xs text-muted-foreground py-6">No eligible students found in this class.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-border bg-muted/40 text-[10px] uppercase text-muted-foreground font-semibold">
                          <th className="py-2 px-3 w-10 text-center">#</th>
                          <th className="py-2 px-3 font-mono">CIC No</th>
                          <th className="py-2 px-3">Student Name</th>
                          <th className="py-2 px-3 text-center">Turn Status</th>
                          <th className="py-2 px-3 text-center">Past Duties</th>
                          <th className="py-2 px-3 text-right">Last Cleaned</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {summary.turnQueue.map((student) => {
                          const isDue = student.turnStatus === 'due';
                          return (
                            <tr key={student.cicno} className={`hover:bg-muted/30 transition-colors ${isDue ? 'bg-emerald-500/[0.03]' : ''}`}>
                              <td className="py-2 px-3 text-center font-mono font-bold text-muted-foreground">
                                {student.turnOrder}
                              </td>
                              <td className="py-2 px-3 font-mono font-semibold text-foreground">
                                {student.cicno}
                              </td>
                              <td className="py-2 px-3 font-bold text-foreground">
                                {student.name}
                              </td>
                              <td className="py-2 px-3 text-center">
                                {isDue ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Next in Turn
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-muted text-muted-foreground border border-border">
                                    <Check className="w-3 h-3 text-blue-500" />
                                    Turn Done (C{summary.currentCycle})
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-center font-semibold text-foreground">
                                {student.historyCount} {student.historyCount === 1 ? 'time' : 'times'}
                              </td>
                              <td className="py-2 px-3 text-right text-muted-foreground font-mono">
                                {student.lastCleanedDate 
                                  ? new Date(student.lastCleanedDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
                                  : 'Never'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="p-3.5 border-t border-border bg-muted/30 flex justify-between items-center shrink-0">
                <span className="text-[11px] text-muted-foreground">
                  Cycle advances to Cycle {summary.currentCycle + 1} once all {summary.eligibleStudents} students have completed their turn.
                </span>
                <button
                  type="button"
                  onClick={() => setViewingRotationClass(null)}
                  className="px-4 py-1.5 bg-secondary text-secondary-foreground hover:bg-secondary/80 text-xs font-semibold rounded-md cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
