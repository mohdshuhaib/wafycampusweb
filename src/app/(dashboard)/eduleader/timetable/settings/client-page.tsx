'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Users,
  BookOpen,
  CalendarPlus,
} from 'lucide-react';
import {
  Subject,
  TimetableConfig,
  TimetableRecord,
  Usthad,
} from '@/lib/timetable/types';
import UsthadTab from './usthad-tab';
import SubjectTab from './subject-tab';
import CreationTab from './creation-tab';

type Props = {
  initialConfig: TimetableConfig;
  initialUsthads: Usthad[];
  initialSubjects: Subject[];
  initialTimetables: TimetableRecord[];
  classes: string[];
};

export default function TimetableSettingsClient({
  initialConfig,
  initialUsthads,
  initialSubjects,
  initialTimetables,
  classes,
}: Props) {
  const [activeTab, setActiveTab] = useState<'usthad' | 'subject' | 'creation'>(
    'creation'
  );
  const [config, setConfig] = useState<TimetableConfig>(initialConfig);
  const [usthads, setUsthads] = useState<Usthad[]>(initialUsthads);
  const [subjects, setSubjects] = useState<Subject[]>(initialSubjects);
  const [timetables, setTimetables] =
    useState<TimetableRecord[]>(initialTimetables);

  const tabs = [
    {
      id: 'usthad' as const,
      label: `Usthad Details (${usthads.length})`,
      icon: Users,
    },
    {
      id: 'subject' as const,
      label: `Subject Details (${subjects.length})`,
      icon: BookOpen,
    },
    {
      id: 'creation' as const,
      label: 'Time Table Creation',
      icon: CalendarPlus,
    },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-foreground tracking-tight">
            Time Table Settings
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Manage Usthad availability, Subject allocations, and auto/manual
            schedule creation.
          </p>
        </div>

        <Link
          href="/eduleader/timetable"
          className="flex items-center gap-1.5 px-3.5 py-2 bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-md text-xs font-semibold border border-border transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Time Table
        </Link>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors ${
                active
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'bg-card text-muted-foreground border border-border hover:text-foreground hover:bg-accent'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'usthad' && (
        <UsthadTab
          config={config}
          usthads={usthads}
          onConfigChange={setConfig}
          onUsthadsChange={setUsthads}
        />
      )}

      {activeTab === 'subject' && (
        <SubjectTab
          subjects={subjects}
          usthads={usthads}
          classes={classes}
          onSubjectsChange={setSubjects}
        />
      )}

      {activeTab === 'creation' && (
        <CreationTab
          config={config}
          usthads={usthads}
          subjects={subjects}
          timetables={timetables}
          classes={classes}
          onTimetablesChange={setTimetables}
          onUsthadsChange={setUsthads}
          onSubjectsChange={setSubjects}
        />
      )}
    </div>
  );
}
