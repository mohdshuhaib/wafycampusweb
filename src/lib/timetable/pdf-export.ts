import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import {
  DAY_NAMES,
  getScheduleRowsForDay,
  getSubjectTargetClasses,
  PERIOD_NUMBERS,
  SCHEDULE_ROWS,
} from './constants';
import {
  DayCode,
  Subject,
  TimetableGrid,
  Usthad,
} from './types';

// Deterministic RGB pastel fills for Usthad/Class badges in PDF
const PDF_PALETTE: { bg: [number, number, number]; text: [number, number, number] }[] = [
  { bg: [254, 243, 199], text: [146, 64, 14] },   // amber
  { bg: [224, 242, 254], text: [7, 89, 133] },    // sky
  { bg: [209, 250, 229], text: [6, 95, 70] },     // emerald
  { bg: [237, 233, 254], text: [91, 33, 182] },   // violet
  { bg: [255, 228, 230], text: [159, 18, 57] },   // rose
  { bg: [204, 251, 241], text: [17, 94, 89] },    // teal
  { bg: [224, 231, 255], text: [55, 48, 163] },   // indigo
  { bg: [255, 237, 213], text: [154, 52, 18] },   // orange
  { bg: [252, 231, 243], text: [157, 23, 77] },   // pink
  { bg: [207, 250, 254], text: [21, 94, 117] },   // cyan
  { bg: [236, 252, 203], text: [63, 98, 18] },    // lime
  { bg: [250, 232, 255], text: [134, 25, 143] },  // fuchsia
];

function getPdfColor(key: string) {
  if (!key) return { bg: [248, 250, 252] as [number, number, number], text: [100, 116, 139] as [number, number, number] };
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = key.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PDF_PALETTE[Math.abs(hash) % PDF_PALETTE.length];
}

// Cache rendered Arabic text PNGs so multi-page / multi-PDF exports are super fast
const arabicPngCache = new Map<string, { dataUrl: string; wMm: number; hMm: number }>();

function renderArabicPng(
  text: string,
  {
    fontSizePx = 30,
    color = '#0f172a',
    bold = true,
    maxWidthMm = 22,
    maxHeightMm = 6,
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

  // Convert pixel aspect ratio to mm fitting inside (maxWidthMm, maxHeightMm)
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

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function drawNavBlocks(
  doc: jsPDF,
  items: { label: string; pageNumber: number; active: boolean }[],
  startX: number,
  y: number
) {
  let x = startX;
  const h = 6.5;
  const gap = 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);

  for (const item of items) {
    const w = Math.max(15, doc.getTextWidth(item.label) + 7);
    if (item.active) {
      doc.setFillColor(15, 118, 110); // Teal 700
      doc.setDrawColor(13, 148, 136);
      doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');
      doc.setTextColor(255, 255, 255);
    } else {
      doc.setFillColor(241, 245, 249); // Slate 100
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');
      doc.setTextColor(51, 65, 85);
    }
    doc.text(item.label, x + w / 2, y + 4.3, { align: 'center' });
    doc.link(x, y, w, h, { pageNumber: item.pageNumber });
    x += w + gap;
  }
}

function buildSubjectCodeGroups(
  subjects: Subject[],
  sem: 'SEM-1' | 'SEM-2',
  orderedClasses: string[]
) {
  const active = subjects.filter((s) => s.sem === sem && s.status === 'active');
  const groups: { title: string; items: Subject[] }[] = [];

  const pg1Com = active.filter(
    (s) => s.classes.trim().toUpperCase() === 'COM' && s.year === 'PG-1'
  );
  if (pg1Com.length > 0) {
    groups.push({ title: '1st Year Common (PG-1 COM)', items: pg1Com });
  }

  const pg2Com = active.filter(
    (s) => s.classes.trim().toUpperCase() === 'COM' && s.year === 'PG-2'
  );
  if (pg2Com.length > 0) {
    groups.push({ title: '2nd Year Common (PG-2 COM)', items: pg2Com });
  }

  // Multi-class shared (non-COM)
  const multiMap = new Map<string, Subject[]>();
  for (const s of active) {
    if (s.classes.trim().toUpperCase() === 'COM') continue;
    const list = s.classes.split(',').map((c) => c.trim()).filter(Boolean);
    if (list.length > 1) {
      const label = list.join(' & ');
      if (!multiMap.has(label)) multiMap.set(label, []);
      multiMap.get(label)!.push(s);
    }
  }
  for (const [label, items] of multiMap.entries()) {
    groups.push({ title: label, items });
  }

  // Single-class subjects
  for (const cls of orderedClasses) {
    const items = active.filter((s) => {
      if (s.classes.trim().toUpperCase() === 'COM') return false;
      const list = s.classes.split(',').map((c) => c.trim()).filter(Boolean);
      return list.length === 1 && list[0] === cls;
    });
    if (items.length > 0) {
      groups.push({ title: cls, items });
    }
  }

  return groups;
}

// ============================================================================
// 1. GENERAL PDF (All 6 days + clickable day/Codes blocks + Subject & Usthad Codes)
// ============================================================================
export async function exportGeneralTimetablePdf({
  sem,
  daysOrder,
  orderedClasses,
  grid,
  subjects,
  usthads,
}: {
  sem: 'SEM-1' | 'SEM-2';
  daysOrder: DayCode[];
  orderedClasses: string[];
  grid: TimetableGrid;
  subjects: Subject[];
  usthads: Usthad[];
}) {
  await ensureFontsReady();

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const subjectByCode = new Map(subjects.map((s) => [s.code, s]));
  const codesStartPage = daysOrder.length + 1;

  // Pages 1..daysOrder.length: Each Day
  daysOrder.forEach((day, dIdx) => {
    if (dIdx > 0) doc.addPage();
    const currentPage = dIdx + 1;

    // Top clickable nav bar
    const navItems = [
      ...daysOrder.map((d, idx) => ({
        label: d,
        pageNumber: idx + 1,
        active: idx === dIdx,
      })),
      {
        label: 'CODES',
        pageNumber: codesStartPage,
        active: false,
      },
    ];
    drawNavBlocks(doc, navItems, 10, 8);

    // Day Heading
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Wafy Campus Time Table (${sem}) — ${DAY_NAMES[day]}`,
      10,
      20
    );

    const rows = getScheduleRowsForDay(day);
    const head = [['Time', 'Period', ...orderedClasses]];

    type MetaCell = {
      isBreak?: boolean;
      teacherCode?: string;
      arabicShort?: string;
    };
    const metaGrid: MetaCell[][] = [];

    const body = rows.map((row) => {
      if (row.kind === 'break') {
        const metaRow: MetaCell[] = [{ isBreak: true }, { isBreak: true }, ...orderedClasses.map(() => ({ isBreak: true }))];
        metaGrid.push(metaRow);
        return [
          row.time,
          { content: row.label.toUpperCase(), colSpan: orderedClasses.length + 1 },
        ];
      }

      const sk = `${day}-${row.period}`;
      const slotRow = grid[sk] || {};
      const metaRow: MetaCell[] = [{}, {}];

      const cells = orderedClasses.map((cls) => {
        const cell = slotRow[cls];
        if (!cell || !cell.subjectCode) {
          metaRow.push({});
          return '-';
        }
        const subj = subjectByCode.get(cell.subjectCode);
        metaRow.push({
          teacherCode: cell.teacherCode || '',
          arabicShort: subj?.short || cell.subjectCode,
        });
        // Reserve top space for teacherCode, bottom space for Arabic PNG
        return `${cell.teacherCode || '-'}\n `;
      });

      metaGrid.push(metaRow);
      return [row.time, sk, ...cells];
    });

    autoTable(doc, {
      head: head as any,
      body: body as any,
      startY: 23,
      margin: { left: 10, right: 10, bottom: 8 },
      theme: 'grid',
      styles: {
        fontSize: 7,
        cellPadding: { top: 1.8, bottom: 2.2, left: 1, right: 1 },
        halign: 'center',
        valign: 'top',
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        minCellHeight: 11.5,
      },
      headStyles: {
        fillColor: [15, 118, 110],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        valign: 'middle',
        minCellHeight: 7,
      },
      columnStyles: {
        0: { cellWidth: 21, valign: 'middle', fontStyle: 'normal', textColor: [71, 85, 105] },
        1: { cellWidth: 14, valign: 'middle', fontStyle: 'bold', fillColor: [248, 250, 252] },
      },
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const m = metaGrid[data.row.index]?.[data.column.index];
        if (!m) return;
        if (m.isBreak) {
          data.cell.styles.fillColor = [254, 243, 199];
          data.cell.styles.textColor = [146, 64, 14];
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.valign = 'middle';
          data.cell.styles.minCellHeight = 6.5;
          return;
        }
        if (data.column.index >= 2 && m.teacherCode) {
          const c = getPdfColor(m.teacherCode);
          data.cell.styles.fillColor = c.bg;
          data.cell.styles.textColor = c.text;
          data.cell.styles.fontStyle = 'bold';
        }
      },
      didDrawCell: (data) => {
        if (data.section !== 'body' || data.column.index < 2) return;
        const m = metaGrid[data.row.index]?.[data.column.index];
        if (!m || m.isBreak || !m.arabicShort) return;

        const png = renderArabicPng(m.arabicShort, {
          fontSizePx: 28,
          color: '#0f172a',
          bold: true,
          maxWidthMm: Math.max(12, data.cell.width - 2),
          maxHeightMm: 5.2,
        });
        if (png) {
          const imgX = data.cell.x + (data.cell.width - png.wMm) / 2;
          const imgY = data.cell.y + data.cell.height - png.hMm - 1.3;
          doc.addImage(png.dataUrl, 'PNG', imgX, imgY, png.wMm, png.hMm);
        }
      },
    });
    void currentPage;
  });

  // Page 7+: Subject Codes
  doc.addPage();
  const drawCodesNav = () => {
    const pNum = doc.getNumberOfPages();
    const navItems = [
      ...daysOrder.map((d, idx) => ({
        label: d,
        pageNumber: idx + 1,
        active: false,
      })),
      {
        label: 'CODES',
        pageNumber: codesStartPage,
        active: pNum >= codesStartPage,
      },
    ];
    drawNavBlocks(doc, navItems, 10, 8);
  };
  drawCodesNav();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(`Subject Codes & Arabic Names (${sem})`, 10, 20);

  const groups = buildSubjectCodeGroups(subjects, sem, orderedClasses);
  const codeRows: any[] = [];
  const codeMeta: { isHeader?: boolean; short?: string; name?: string }[] = [];

  for (const grp of groups) {
    codeRows.push([{ content: grp.title, colSpan: 3 }]);
    codeMeta.push({ isHeader: true });
    for (const s of grp.items) {
      codeRows.push([s.code, ' ', ' ']);
      codeMeta.push({ short: s.short, name: s.name });
    }
  }

  autoTable(doc, {
    head: [['Subject Code', 'Short Form', 'Subject Name (Arabic)']],
    body: codeRows,
    startY: 23,
    margin: { top: 18, left: 10, right: 10, bottom: 10 },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2,
      minCellHeight: 8,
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
      0: { cellWidth: 40, fontStyle: 'bold', halign: 'center' },
      1: { cellWidth: 55, halign: 'center' },
      2: { halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const m = codeMeta[data.row.index];
      if (m?.isHeader) {
        data.cell.styles.fillColor = [224, 242, 254];
        data.cell.styles.textColor = [7, 89, 133];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.halign = 'left';
      }
    },
    didDrawCell: (data) => {
      if (data.section !== 'body') return;
      const m = codeMeta[data.row.index];
      if (!m || m.isHeader) return;
      if (data.column.index === 1 && m.short) {
        const png = renderArabicPng(m.short, {
          fontSizePx: 28,
          color: '#0f172a',
          bold: true,
          maxWidthMm: data.cell.width - 4,
          maxHeightMm: 5.5,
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
      if (data.column.index === 2 && m.name) {
        const png = renderArabicPng(m.name, {
          fontSizePx: 28,
          color: '#0f172a',
          bold: false,
          maxWidthMm: data.cell.width - 6,
          maxHeightMm: 5.8,
        });
        if (png) {
          doc.addImage(
            png.dataUrl,
            'PNG',
            data.cell.x + data.cell.width - png.wMm - 3,
            data.cell.y + (data.cell.height - png.hMm) / 2,
            png.wMm,
            png.hMm
          );
        }
      }
    },
    didDrawPage: () => {
      drawCodesNav();
    },
  });

  // Next Page: Usthad Codes & Full Names
  doc.addPage();
  drawCodesNav();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(`Usthad Short Codes & Full Names (${sem})`, 10, 20);

  autoTable(doc, {
    head: [['Usthad Code', 'Full Name']],
    body: usthads.map((u) => [u.code, u.name]),
    startY: 23,
    margin: { top: 18, left: 10, right: 10, bottom: 10 },
    theme: 'grid',
    styles: {
      fontSize: 9,
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 40, halign: 'center', fontStyle: 'bold' },
      1: { halign: 'left' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 0) {
        const code = String(data.cell.raw || '');
        const c = getPdfColor(code);
        data.cell.styles.fillColor = c.bg;
        data.cell.styles.textColor = c.text;
      }
    },
    didDrawPage: () => {
      drawCodesNav();
    },
  });

  doc.save(`Wafy_Timetable_${sem}_General.pdf`);
}

// ============================================================================
// 2. EACH CLASS ZIP (12 PDFs: Page 1 = Class Schedule, Page 2 = Class Codes)
// ============================================================================
export async function exportEachClassZip({
  sem,
  daysOrder,
  orderedClasses,
  grid,
  subjects,
  usthads,
}: {
  sem: 'SEM-1' | 'SEM-2';
  daysOrder: DayCode[];
  orderedClasses: string[];
  grid: TimetableGrid;
  subjects: Subject[];
  usthads: Usthad[];
}) {
  await ensureFontsReady();

  const zip = new JSZip();
  const subjectByCode = new Map(subjects.map((s) => [s.code, s]));
  const usthadByCode = new Map(usthads.map((u) => [u.code, u]));
  const stdPeriodTimes = SCHEDULE_ROWS.filter((r) => r.kind === 'period') as {
    kind: 'period';
    period: number;
    time: string;
  }[];

  for (const cls of orderedClasses) {
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    const yearLabel = cls.endsWith(' 1') ? '1st Year (PG-1)' : '2nd Year (PG-2)';

    // Page 1: Class Weekly Timetable (Rows = Days, Cols = Periods 1..8)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(`${cls} — ${yearLabel} Time Table (${sem})`, 12, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Standard Timings (Mon–Thu & Sat) • Friday P1–P7: 06:30–12:00, P8: 02:15–03:00',
      12,
      20
    );

    const head = [
      [
        'Day',
        ...stdPeriodTimes.map((pt) => `P${pt.period}\n(${pt.time})`),
      ],
    ];

    const usedTeacherCodes = new Set<string>();
    const metaGrid: { teacherCode?: string; arabicShort?: string }[][] = [];

    const body = daysOrder.map((day) => {
      const metaRow: { teacherCode?: string; arabicShort?: string }[] = [{}];
      const cells = PERIOD_NUMBERS.map((p) => {
        const sk = `${day}-${p}`;
        const cell = grid[sk]?.[cls];
        if (!cell || !cell.subjectCode) {
          metaRow.push({});
          return '-';
        }
        if (cell.teacherCode) usedTeacherCodes.add(cell.teacherCode);
        const subj = subjectByCode.get(cell.subjectCode);
        metaRow.push({
          teacherCode: cell.teacherCode || '',
          arabicShort: subj?.short || cell.subjectCode,
        });
        return `${cell.teacherCode || '-'}\n `;
      });
      metaGrid.push(metaRow);
      return [day, ...cells];
    });

    autoTable(doc, {
      head,
      body,
      startY: 24,
      margin: { left: 12, right: 12, bottom: 10 },
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: { top: 2.5, bottom: 3, left: 1.5, right: 1.5 },
        halign: 'center',
        valign: 'top',
        minCellHeight: 16,
        lineColor: [203, 213, 225],
        lineWidth: 0.25,
      },
      headStyles: {
        fillColor: [15, 118, 110],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        valign: 'middle',
        minCellHeight: 10,
      },
      columnStyles: {
        0: { cellWidth: 20, valign: 'middle', fontStyle: 'bold', fillColor: [241, 245, 249] },
      },
      didParseCell: (data) => {
        if (data.section !== 'body' || data.column.index === 0) return;
        const m = metaGrid[data.row.index]?.[data.column.index];
        if (m?.teacherCode) {
          const c = getPdfColor(m.teacherCode);
          data.cell.styles.fillColor = c.bg;
          data.cell.styles.textColor = c.text;
          data.cell.styles.fontStyle = 'bold';
        }
      },
      didDrawCell: (data) => {
        if (data.section !== 'body' || data.column.index === 0) return;
        const m = metaGrid[data.row.index]?.[data.column.index];
        if (!m?.arabicShort) return;
        const png = renderArabicPng(m.arabicShort, {
          fontSizePx: 32,
          color: '#0f172a',
          bold: true,
          maxWidthMm: data.cell.width - 3,
          maxHeightMm: 6.5,
        });
        if (png) {
          doc.addImage(
            png.dataUrl,
            'PNG',
            data.cell.x + (data.cell.width - png.wMm) / 2,
            data.cell.y + data.cell.height - png.hMm - 2,
            png.wMm,
            png.hMm
          );
        }
      },
    });

    // Page 2: Subject & Usthad Codes for this class
    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(`${cls} — Subject & Usthad Codes (${sem})`, 12, 15);

    const classSubjects = subjects.filter((s) => {
      if (s.sem !== sem || s.status !== 'active') return false;
      return getSubjectTargetClasses(s, orderedClasses).includes(cls);
    });

    autoTable(doc, {
      head: [['Code', 'Short Form', 'Subject Name (Arabic)']],
      body: classSubjects.map((s) => [s.code, ' ', ' ']),
      startY: 20,
      margin: { left: 12, right: 12, bottom: 10 },
      theme: 'grid',
      styles: {
        fontSize: 8.5,
        cellPadding: 2,
        minCellHeight: 8,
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
        0: { cellWidth: 36, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 48, halign: 'center' },
        2: { halign: 'right' },
      },
      didDrawCell: (data) => {
        if (data.section !== 'body') return;
        const s = classSubjects[data.row.index];
        if (!s) return;
        if (data.column.index === 1) {
          const png = renderArabicPng(s.short, {
            fontSizePx: 28,
            color: '#0f172a',
            bold: true,
            maxWidthMm: data.cell.width - 4,
            maxHeightMm: 5.5,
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
        if (data.column.index === 2) {
          const png = renderArabicPng(s.name, {
            fontSizePx: 28,
            color: '#0f172a',
            bold: false,
            maxWidthMm: data.cell.width - 6,
            maxHeightMm: 5.8,
          });
          if (png) {
            doc.addImage(
              png.dataUrl,
              'PNG',
              data.cell.x + data.cell.width - png.wMm - 3,
              data.cell.y + (data.cell.height - png.hMm) / 2,
              png.wMm,
              png.hMm
            );
          }
        }
      },
    });

    const afterSubjY = (doc as any).lastAutoTable?.finalY + 8 || 120;
    const classUsthads = Array.from(usedTeacherCodes)
      .sort()
      .map((code) => ({
        code,
        name:
          usthadByCode.get(code)?.name ||
          (code === 'UNQ' ? 'SPECIAL FOR RISALA' : code),
      }));

    if (classUsthads.length > 0) {
      autoTable(doc, {
        head: [['Usthad Code', 'Full Name']],
        body: classUsthads.map((u) => [u.code, u.name]),
        startY: afterSubjY,
        margin: { left: 12, right: 12, bottom: 10 },
        theme: 'grid',
        styles: {
          fontSize: 8.5,
          cellPadding: 2,
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: [15, 118, 110],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        columnStyles: {
          0: { cellWidth: 36, halign: 'center', fontStyle: 'bold' },
          1: { halign: 'left' },
        },
      });
    }

    const pdfBytes = doc.output('arraybuffer');
    zip.file(`${cls.replace(/\s+/g, '_')}.pdf`, pdfBytes);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, `Wafy_Timetable_${sem}_Each_Class.zip`);
}

// ============================================================================
// 3. EACH USTHAD ZIP (1 PDF per Usthad, no codes page)
// ============================================================================
export async function exportEachUsthadZip({
  sem,
  daysOrder,
  orderedClasses,
  grid,
  subjects,
  usthads,
}: {
  sem: 'SEM-1' | 'SEM-2';
  daysOrder: DayCode[];
  orderedClasses: string[];
  grid: TimetableGrid;
  subjects: Subject[];
  usthads: Usthad[];
}) {
  await ensureFontsReady();

  const zip = new JSZip();
  const subjectByCode = new Map(subjects.map((s) => [s.code, s]));
  const stdPeriodTimes = SCHEDULE_ROWS.filter((r) => r.kind === 'period') as {
    kind: 'period';
    period: number;
    time: string;
  }[];

  // Collect all teacher codes that appear in grid or usthads list
  const usthadList = [...usthads];
  const hasUnq = daysOrder.some((d) =>
    PERIOD_NUMBERS.some((p) =>
      orderedClasses.some((c) => grid[`${d}-${p}`]?.[c]?.teacherCode === 'UNQ')
    )
  );
  if (hasUnq && !usthadList.some((u) => u.code === 'UNQ')) {
    usthadList.push({
      id: 'unq',
      code: 'UNQ',
      name: 'SPECIAL FOR RISALA',
      max_per_day: null,
      availability: {},
    });
  }

  const formatClassGroupLabel = (classesInSlot: string[], subj?: Subject) => {
    if (subj && subj.classes.trim().toUpperCase() === 'COM') {
      const yr = subj.year === 'PG-1' ? '1st Year' : '2nd Year';
      if (classesInSlot.length >= 6) return yr;
    }
    if (classesInSlot.length === 1) return classesInSlot[0];
    return classesInSlot.join(' & ');
  };

  for (const u of usthadList) {
    // Check if Usthad has at least 1 scheduled period in this sem
    let hasAny = false;
    for (const d of daysOrder) {
      for (const p of PERIOD_NUMBERS) {
        for (const c of orderedClasses) {
          if (grid[`${d}-${p}`]?.[c]?.teacherCode === u.code) {
            hasAny = true;
            break;
          }
        }
        if (hasAny) break;
      }
      if (hasAny) break;
    }
    if (!hasAny) continue;

    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(`${u.code} — ${u.name} (${sem})`, 12, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Standard Timings (Mon–Thu & Sat) • Friday P1–P7: 06:30–12:00, P8: 02:15–03:00',
      12,
      20
    );

    const head = [
      [
        'Day',
        ...stdPeriodTimes.map((pt) => `P${pt.period}\n(${pt.time})`),
      ],
    ];

    type UsthadMeta = {
      classLabel?: string;
      subjName?: string;
      subjCode?: string;
    };
    const metaGrid: UsthadMeta[][] = [];

    const body = daysOrder.map((day) => {
      const metaRow: UsthadMeta[] = [{}];
      const cells = PERIOD_NUMBERS.map((p) => {
        const sk = `${day}-${p}`;
        const matchingClasses: string[] = [];
        let subjCode = '';
        for (const cls of orderedClasses) {
          const cell = grid[sk]?.[cls];
          if (cell?.teacherCode === u.code) {
            matchingClasses.push(cls);
            if (!subjCode) subjCode = cell.subjectCode;
          }
        }
        if (matchingClasses.length === 0) {
          metaRow.push({});
          return '-';
        }
        const subj = subjectByCode.get(subjCode);
        const classLabel = formatClassGroupLabel(matchingClasses, subj);
        metaRow.push({
          classLabel,
          subjName: subj?.name || subjCode,
          subjCode,
        });
        return `${classLabel}\n \n${subjCode}`;
      });
      metaGrid.push(metaRow);
      return [day, ...cells];
    });

    autoTable(doc, {
      head,
      body,
      startY: 24,
      margin: { left: 12, right: 12, bottom: 10 },
      theme: 'grid',
      styles: {
        fontSize: 7.5,
        cellPadding: { top: 2, bottom: 2, left: 1.5, right: 1.5 },
        halign: 'center',
        valign: 'middle',
        minCellHeight: 19,
        lineColor: [203, 213, 225],
        lineWidth: 0.25,
      },
      headStyles: {
        fillColor: [15, 118, 110],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        minCellHeight: 10,
      },
      columnStyles: {
        0: { cellWidth: 20, fontStyle: 'bold', fillColor: [241, 245, 249] },
      },
      didParseCell: (data) => {
        if (data.section !== 'body' || data.column.index === 0) return;
        const m = metaGrid[data.row.index]?.[data.column.index];
        if (m?.classLabel) {
          const c = getPdfColor(m.classLabel);
          data.cell.styles.fillColor = c.bg;
          data.cell.styles.textColor = c.text;
          data.cell.styles.fontStyle = 'bold';
        }
      },
      didDrawCell: (data) => {
        if (data.section !== 'body' || data.column.index === 0) return;
        const m = metaGrid[data.row.index]?.[data.column.index];
        if (!m?.subjName) return;
        const png = renderArabicPng(m.subjName, {
          fontSizePx: 26,
          color: '#0f172a',
          bold: true,
          maxWidthMm: data.cell.width - 3,
          maxHeightMm: 5.5,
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

    const pdfBytes = doc.output('arraybuffer');
    zip.file(`${u.code}_${u.name.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`, pdfBytes);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, `Wafy_Timetable_${sem}_Each_Usthad.zip`);
}
