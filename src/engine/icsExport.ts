import type { CueCategory, ProtocolPlan } from './types';

function formatIcsUtc(epochMs: number): string {
  const safeMs = Number.isFinite(epochMs) ? epochMs : Date.now();
  const d = new Date(safeMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}` +
    `${pad(d.getUTCMonth() + 1)}` +
    `${pad(d.getUTCDate())}T` +
    `${pad(d.getUTCHours())}` +
    `${pad(d.getUTCMinutes())}` +
    `${pad(d.getUTCSeconds())}Z`
  );
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0085\u2028\u2029]/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function sanitizeUidPart(raw: string): string {
  return raw.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 64) || 'trip';
}

const UTF8_ENCODER = new TextEncoder();

/**
 * Fold an iCalendar content line to <= 75 UTF-8 octets per RFC 5545 §3.1,
 * never splitting multi-byte UTF-8 codepoints or surrogate pairs.
 */
export function foldIcsLine(line: string, maxOctets = 75): string {
  if (UTF8_ENCODER.encode(line).length <= maxOctets) {
    return line;
  }

  const out: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = maxOctets;

  for (const ch of line) {
    const chBytes = UTF8_ENCODER.encode(ch).length;
    if (currentBytes + chBytes > limit && current.length > 0) {
      out.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
      limit = maxOctets;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    out.push(current);
  }
  return out.join('\r\n');
}

const CATEGORY_EMOJI: Record<CueCategory, string> = {
  'seek-light': '☀️',
  'avoid-light': '🕶️',
  sleep: '🌙',
  melatonin: '💊',
  'caffeine-window': '☕',
  'caffeine-cutoff': '🚫☕',
  nap: '😴',
  'meal-fast': '⏳',
  'meal-anchor': '🍳',
  exercise: '🏃',
  flight: '✈️',
};

/**
 * Generate an RFC 5545 compliant .ics calendar string for the circadian protocol.
 */
export function generateProtocolIcs(
  plan: ProtocolPlan,
  includedCategories?: Set<CueCategory>,
): string {
  const nowStamp = formatIcsUtc(Date.now());
  const firstDepDate = plan.trip.legs[0]?.departureLocal.slice(0, 10) ?? 'trip';
  const uidNamespace = sanitizeUidPart(`${plan.trip.id}-${firstDepDate}`);

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Jetlag Terminator//Circadian Jetlag Engine//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`Jetlag Terminator: ${plan.trip.name}`)}`,
  ];

  const seenIds = new Set<string>();

  for (const cue of plan.allCues) {
    if (seenIds.has(cue.id)) continue;
    seenIds.add(cue.id);

    if (includedCategories && !includedCategories.has(cue.category)) {
      continue;
    }

    const emoji = CATEGORY_EMOJI[cue.category];
    const summary = `${emoji} ${cue.title}`;
    const desc = [
      cue.guidance,
      '',
      `Science: ${cue.scienceNote}`,
      cue.intensity ? `Target: ${cue.intensity}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const dtStart = formatIcsUtc(cue.startMs);
    const dtEnd = formatIcsUtc(Math.max(cue.endMs, cue.startMs + 15 * 60_000));

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${sanitizeUidPart(cue.id)}-${uidNamespace}@jetlag-terminator.app`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART:${dtStart}`);
    lines.push(`DTEND:${dtEnd}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
    lines.push(`CATEGORIES:${cue.category.toUpperCase()}`);
    if (cue.priority === 1 || cue.category === 'melatonin' || cue.category === 'caffeine-cutoff') {
      lines.push('BEGIN:VALARM');
      lines.push('TRIGGER:-PT10M');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${escapeIcsText(summary)}`);
      lines.push('END:VALARM');
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.map((line) => foldIcsLine(line)).join('\r\n') + '\r\n';
}

export function downloadIcsFile(plan: ProtocolPlan, includedCategories?: Set<CueCategory>): void {
  const content = generateProtocolIcs(plan, includedCategories);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const slug = plan.trip.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const a = document.createElement('a');
  a.href = url;
  a.download = `jetlag-terminator-${slug || 'protocol'}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Defer revoke for iOS Safari / mobile PWA compatibility
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
