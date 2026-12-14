import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AttendanceGridDayRow,
  FullReportRow,
  StudentMonthlySummary,
} from './attendance-reports';
import { PERIOD_NUMBERS, getSlotKeys } from './constants';
import { DayCode, Subject, Usthad } from './types';

const arabicPngCache = new Map<
  string,
  { dataUrl: string; wMm: number; hMm: number }
>();

function renderArabicPng(
  text: string,
  {
    fontSizePx = 28,
    color = '#0f172a',
    bold = true,
    maxWidthMm = 24,
    maxHeightMm = 5.5,
  }: {
    fontSizePx?: number;
    color?: string;
    bold?: boolean;
    maxWidthMm?: number;
    maxHeightMm?: number;
  } = {}
): { dataUrl: string; wMm: number; hMm: number } | null {
  if (!text || !text.trim()) return null;
  const cacheKey = `${text}|${fontSizePx}|${color}|${bold}|${maxWidthMm}|${maxHeightMm}`;
  const cached = arabicPngCache.get(cacheKey);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const fontSpec = `${bold ? '700' : '500'} ${fontSizePx}px Tajawal, "Segoe UI", Tahoma, sans-serif`;
  ctx.font = fontSpec;
  const metrics = ctx.measureText(text);
  const padX = 8;
  const padY = 6;
  const textW = Math.ceil(metrics.width) + padX * 2;
  const textH = Math.ceil(fontSizePx * 1.35) + padY * 2;

  canvas.width = Math.max(1, textW);
  canvas.height = Math.max(1, textH);

  ctx.font = fontSpec;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  const aspect = canvas.width / canvas.height;
  let hMm = maxHeightMm;
  let wMm = hMm * aspect;
  if (wMm > maxWidthMm) {
    wMm = maxWidthMm;
    hMm = wMm / aspect;
  }

  const result = {
    dataUrl: canvas.toDataURL('image/png'),
    wMm,
    hMm,
  };
  arabicPngCache.set(cacheKey, result);
  return result;
}

async function ensureFontsReady() {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
}

export async function exportFullReportPdf({
  className,
  sem,
  monthName,
  rows,
}: {
  className: string;
  sem: 'SEM-1' | 'SEM-2';
  monthName: string;
  rows: FullReportRow[];
}) {
  await ensureFontsReady();

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `${className} — Portion & Period Full Report (${sem} • ${monthName})`,
    10,
    13
  );

  const head = [
    [
      { content: 'TR', rowSpan: 3 },
      { content: 'SB', rowSpan: 3 },
      { content: 'TPgS', rowSpan: 3 },
      { content: 'TLP/W', rowSpan: 3 },
      { content: 'TPg/W', rowSpan: 3 },
      { content: 'WK-1', colSpan: 2, rowSpan: 2 },
      { content: 'WK-2', colSpan: 2, rowSpan: 2 },
      { content: 'WK-3', colSpan: 2, rowSpan: 2 },
      { content: 'WK-4', colSpan: 2, rowSpan: 2 },
      { content: 'WK-5', colSpan: 2, rowSpan: 2 },
      {
        content: 'Period',
        colSpan: 4,
        styles: { fillColor: [217, 119, 6] },
      },
      {
        content: 'Page',
        colSpan: 4,
        styles: { fillColor: [3, 105, 161] },
      },
    ],
    [
      { content: 'Month', colSpan: 2 },
      { content: 'Semester', colSpan: 2 },
      { content: 'Month', colSpan: 2 },
      { content: 'Semester', colSpan: 2 },
    ],
    [
      'P',
      'Pg',
      'P',
      'Pg',
      'P',
      'Pg',
      'P',
      'Pg',
      'P',
      'Pg',
      'TL',
      'STS',
      'TL',
      'STS',
      'TL',
      'STS',
      'TL',
      'STS',
    ],
  ];

  const body = rows.map((r) => {
    const isPaper = r.type === 'paper';
    const wkCells: string[] = [];
    for (const w of r.weeks) {
      wkCells.push(String(w.pSts));
      wkCells.push(isPaper ? '-' : String(w.pgSts ?? 0));
    }
    return [
      r.tr,
      ' ', // Arabic SB drawn via canvas PNG
      isPaper ? '-' : String(r.tpgs ?? '-'),
      String(r.tlpw),
      isPaper ? '-' : String(r.tpgw ?? '-'),
      ...wkCells,
      String(r.periodMonthTl),
      String(r.periodMonthSts),
      String(r.periodSemTl),
      String(r.periodSemSts),
      isPaper ? '-' : String(r.pageMonthTl ?? '-'),
      isPaper ? '-' : String(r.pageMonthSts ?? '-'),
      isPaper ? '-' : String(r.pageSemTl ?? '-'),
      isPaper ? '-' : String(r.pageSemSts ?? '-'),
    ];
  });

  autoTable(doc, {
    head: head as any,
    body,
    startY: 17,
    margin: { left: 8, right: 8, bottom: 10 },
    theme: 'grid',
    styles: {
      fontSize: 6.5,
      cellPadding: 1.2,
      halign: 'center',
      valign: 'middle',
      minCellHeight: 7.5,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.5,
    },
    columnStyles: {
      0: { cellWidth: 11, fontStyle: 'bold', textColor: [15, 118, 110] },
      1: { cellWidth: 20 },
    },
    didDrawCell: (data) => {
      if (data.section !== 'body' || data.column.index !== 1) return;
      const r = rows[data.row.index];
      if (!r?.sb) return;
      const png = renderArabicPng(r.sb, {
        fontSizePx: 26,
        color: '#0f172a',
        bold: true,
        maxWidthMm: data.cell.width - 2,
        maxHeightMm: 5,
      });
      if (png) {
        doc.addImage(
          png.dataUrl,
          'PNG',
          data.cell.x + (data.cell.width - png.wMm) / 2,
          data.cell.y + (data.cell.height - png.hMm) / 2,
          png.wMm,
          png.hMm
        );
      }
    },
  });

  doc.save(`${className.replace(/\s+/g, '_')}_Full_Report_${sem}_${monthName}.pdf`);
}

export async function exportAttendanceReportPdf({
  className,
  sem,
  monthName,
  workingDays,
  studentSummaries,
}: {
  className: string;
  sem: 'SEM-1' | 'SEM-2';
  monthName: string;
  workingDays: AttendanceGridDayRow[];
  studentSummaries: StudentMonthlySummary[];
}) {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  // Page 1: 9-Column Period Grid (WD + 1..8)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `${className} — Monthly Period Attendance Log (${sem} • ${monthName})`,
    10,
    13
  );

  const head1 = [['WD', ...PERIOD_NUMBERS.map((p) => `P${p}`)]];
  const body1 = workingDays.map((wd) => [
    wd.date,
    ...wd.periods.map((p) => {
      const top =
        p.status === 'present'
          ? `${p.usthadLabel.replace('-✅', '')} (OK)`
          : p.status === 'absent'
            ? `${p.usthadLabel.replace('-❌', '')} (ABS)`
            : p.usthadLabel;
      const rolls = p.absentRolls.length > 0 ? p.absentRolls.join(', ') : '-';
      return `${top}\n${rolls}`;
    }),
  ]);

  autoTable(doc, {
    head: head1,
    body: body1,
    startY: 18,
    margin: { left: 10, right: 10, bottom: 10 },
    theme: 'grid',
    styles: {
      fontSize: 7,
      cellPadding: 1.5,
      halign: 'center',
      valign: 'middle',
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 24, fontStyle: 'bold', fillColor: [241, 245, 249] },
    },
    didParseCell: (data) => {
      if (data.section !== 'body' || data.column.index === 0) return;
      const wd = workingDays[data.row.index];
      const p = wd?.periods[data.column.index - 1];
      if (!p) return;
      if (p.status === 'present') {
        data.cell.styles.fillColor = [236, 253, 245];
      } else if (p.status === 'absent') {
        data.cell.styles.fillColor = [255, 241, 242];
        data.cell.styles.textColor = [159, 18, 57];
      } else if (p.status === 'replaced') {
        data.cell.styles.fillColor = [255, 251, 235];
      }
    },
  });

  // Page 2: Student Monthly Attendance Summary
  doc.addPage();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `${className} — Student Monthly Attendance Summary (${sem} • ${monthName})`,
    10,
    13
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Rule: 4-7 absent periods/day = 0.5 day deducted • 8/day = 1.0 day • Every 5 scattered periods = 0.5 day • Official & Medical = Present',
    10,
    18
  );

  autoTable(doc, {
    head: [
      [
        'Roll',
        'CIC No',
        'Student Name',
        'Working Days',
        'Absent Periods',
        'Official',
        'Medical',
        'Deducted Days',
        'Net Present Days',
      ],
    ],
    body: studentSummaries.map((st) => [
      String(st.rollNo),
      st.cicno,
      st.name,
      String(st.workingDaysCount),
      String(st.totalAbsentPeriods),
      String(st.officialPeriods),
      String(st.medicalPeriods),
      st.deductedDays.toFixed(1),
      st.netPresentDays.toFixed(1),
    ]),
    startY: 22,
    margin: { left: 10, right: 10, bottom: 10 },
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2,
      halign: 'center',
      valign: 'middle',
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 14, fontStyle: 'bold' },
      1: { cellWidth: 26 },
      2: { halign: 'left' },
      8: { fontStyle: 'bold', textColor: [6, 95, 70] },
    },
  });

  doc.save(
    `${className.replace(/\s+/g, '_')}_Attendance_Report_${sem}_${monthName}.pdf`
  );
}

// ============================================================================
// USTHAD DETAILS PDF (Landscape A4 fitting all 48 periods cleanly on one page wide)
// ============================================================================
export async function exportUsthadDetailsPdf({
  usthads,
  daysOrder,
}: {
  usthads: Usthad[];
  daysOrder: DayCode[];
}) {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const slotKeys = getSlotKeys(daysOrder);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Wafy Campus — Usthad Availability & Details', 6, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Total Usthads: ${usthads.length} • Active Days: ${daysOrder.join(', ')} (48 Periods/Week) • Y = Available, N = Not Available`,
    6,
    15.5
  );

  // Two-row header: Day group (colSpan 8) -> Period 1..8
  const head = [
    [
      { content: 'Code', rowSpan: 2 },
      { content: 'Usthad Name', rowSpan: 2 },
      { content: 'MAX', rowSpan: 2 },
      ...daysOrder.map((d) => ({ content: d, colSpan: 8 })),
    ],
    daysOrder.flatMap(() => PERIOD_NUMBERS.map((p) => String(p))),
  ];

  const body = usthads.map((u) => [
    u.code,
    u.name,
    u.max_per_day !== null && u.max_per_day !== undefined
      ? String(u.max_per_day)
      : '-',
    ...slotKeys.map((sk) => (u.availability?.[sk] ? 'Y' : 'N')),
  ]);

  // Landscape A4 width = 297mm, margins 6mm+6mm = 285mm usable.
  // Code(11) + Name(52) + MAX(8) = 71mm -> remaining 214mm / 48 cols = ~4.45mm/col
  const colStyles: Record<number, any> = {
    0: { cellWidth: 11, fontStyle: 'bold', halign: 'center' },
    1: { cellWidth: 52, halign: 'left' },
    2: { cellWidth: 8, halign: 'center', fontStyle: 'bold' },
  };
  for (let i = 0; i < slotKeys.length; i++) {
    colStyles[3 + i] = { cellWidth: 4.45, halign: 'center' };
  }

  autoTable(doc, {
    head: head as any,
    body,
    startY: 18,
    margin: { left: 6, right: 6, bottom: 8 },
    theme: 'grid',
    styles: {
      fontSize: 5.5,
      cellPadding: { top: 1.2, bottom: 1.2, left: 0.4, right: 0.4 },
      valign: 'middle',
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6,
      halign: 'center',
    },
    columnStyles: colStyles,
    didParseCell: (data) => {
      if (data.section !== 'body' || data.column.index < 3) return;
      const val = String(data.cell.raw || '');
      if (val === 'Y') {
        data.cell.styles.fillColor = [209, 250, 229];
        data.cell.styles.textColor = [6, 95, 70];
        data.cell.styles.fontStyle = 'bold';
      } else {
        data.cell.styles.fillColor = [255, 241, 242];
        data.cell.styles.textColor = [190, 18, 60];
      }
    },
  });

  doc.save('Wafy_Usthad_Details.pdf');
}

// ============================================================================
// SUBJECT DETAILS PDF (Separate SEM-1 or SEM-2 PDF with Arabic Tajawal names)
// ============================================================================
export async function exportSubjectDetailsPdf({
  subjects,
  sem,
}: {
  subjects: Subject[];
  sem: 'SEM-1' | 'SEM-2';
}) {
  await ensureFontsReady();

  const semSubjects = subjects.filter((s) => s.sem === sem);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(`Wafy Campus — Subject Details (${sem})`, 10, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Total ${sem} Subjects: ${semSubjects.length}`, 10, 18);

  const head = [
    [
      'Sl',
      'Code',
      'Subject Name (Arabic)',
      'Short',
      'Classes',
      'Year',
      'P/Wk',
      'Usthad',
      'Type',
      'Status',
    ],
  ];

  const body = semSubjects.map((s, idx) => [
    String(idx + 1),
    s.code,
    ' ', // Arabic Name rendered via canvas PNG
    ' ', // Arabic Short rendered via canvas PNG
    s.classes,
    s.year,
    String(s.period_week),
    s.teacher_short || '-',
    s.type.toUpperCase(),
    s.status.toUpperCase(),
  ]);

  autoTable(doc, {
    head,
    body,
    startY: 21,
    margin: { left: 10, right: 10, bottom: 10 },
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 1.5,
      halign: 'center',
      valign: 'middle',
      minCellHeight: 8,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 10 },
      1: { cellWidth: 24, fontStyle: 'bold' },
      2: { cellWidth: 68 },
      3: { cellWidth: 26 },
      4: { cellWidth: 36 },
      5: { cellWidth: 16 },
      6: { cellWidth: 14, fontStyle: 'bold' },
      7: { cellWidth: 30, fontStyle: 'bold' },
      8: { cellWidth: 18 },
      9: { cellWidth: 20 },
    },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      if (data.column.index === 9) {
        const val = String(data.cell.raw || '');
        if (val === 'ACTIVE') {
          data.cell.styles.fillColor = [209, 250, 229];
          data.cell.styles.textColor = [6, 95, 70];
          data.cell.styles.fontStyle = 'bold';
        } else {
          data.cell.styles.fillColor = [255, 228, 230];
          data.cell.styles.textColor = [159, 18, 57];
        }
      }
    },
    didDrawCell: (data) => {
      if (data.section !== 'body') return;
      const s = semSubjects[data.row.index];
      if (!s) return;

      if (data.column.index === 2 && s.name) {
        const png = renderArabicPng(s.name, {
          fontSizePx: 26,
          color: '#0f172a',
          bold: false,
          maxWidthMm: data.cell.width - 4,
          maxHeightMm: 5.5,
        });
        if (png) {
          doc.addImage(
            png.dataUrl,
            'PNG',
            data.cell.x + data.cell.width - png.wMm - 2,
            data.cell.y + (data.cell.height - png.hMm) / 2,
            png.wMm,
            png.hMm
          );
        }
      }
      if (data.column.index === 3 && s.short) {
        const png = renderArabicPng(s.short, {
          fontSizePx: 26,
          color: '#0f172a',
          bold: true,
          maxWidthMm: data.cell.width - 3,
          maxHeightMm: 5.2,
        });
        if (png) {
          doc.addImage(
            png.dataUrl,
            'PNG',
            data.cell.x + (data.cell.width - png.wMm) / 2,
            data.cell.y + (data.cell.height - png.hMm) / 2,
            png.wMm,
            png.hMm
          );
        }
      }
    },
  });

  doc.save(`Wafy_Subject_Details_${sem}.pdf`);
}
