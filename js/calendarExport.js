// ============================================================================
// Spaced Repetition Reminders (.ics Calendar Generator) & Anki Export (.tsv)
// Schedules real phone/laptop reminders at Day +1, +3, +7, +14 so you NEVER forget!
// ============================================================================

function pad(n) {
  return String(n).padStart(2, "0");
}

function formatIcsDateLocal(date) {
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `T${pad(date.getHours())}${pad(date.getMinutes())}00`
  );
}

function escapeIcsText(str) {
  return String(str || "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

export function downloadSpacedRepetitionIcs({
  courseTitle,
  topicName = "",
  intervals = [1, 3, 7, 14],
  hourOfDay = 19 // Default 7:00 PM reminder
}) {
  const now = new Date();
  const stamp = formatIcsDateLocal(now);
  const baseLabel = topicName ? `${courseTitle} — ${topicName}` : courseTitle;

  const events = intervals.map((days, idx) => {
    const start = new Date(now.getTime() + days * 86400000);
    start.setHours(hourOfDay, 0, 0, 0);
    const end = new Date(start.getTime() + 20 * 60 * 1000); // 20 min review

    const summary = `🧠 مراجعة مُتقِن (اليوم +${days}): ${baseLabel}`;
    const desc =
      `جلسة تكرار متباعد (15-20 دقيقة) لكسر منحنى النسيان.\\n` +
      `افتح منصة مُتقِن -> تبويب التكرار المتباعد (SM-2) أو الاختبار المتداخل.`;

    return [
      "BEGIN:VEVENT",
      `UID:mutqin-${Date.now()}-${idx}@mutqin.app`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${formatIcsDateLocal(start)}`,
      `DTEND:${formatIcsDateLocal(end)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(desc)}`,
      "BEGIN:VALARM",
      "TRIGGER:-PT15M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcsText(summary)}`,
      "END:VALARM",
      "END:VEVENT"
    ].join("\r\n");
  });

  const icsContent = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Mutqin Active Study Platform//EN",
    "CALSCALE:GREGORIAN",
    ...events,
    "END:VCALENDAR"
  ].join("\r\n");

  const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `mutqin-review-reminders-${new Date().toISOString().slice(0, 10)}.ics`;
  a.click();
}

export function downloadAnkiTsv(curriculum) {
  if (!curriculum) return;
  const rows = [];
  (curriculum.clusters || []).forEach((c) => {
    (c.flashcards || []).forEach((fc) => {
      const front = (fc.front || "").replace(/\t/g, " ").replace(/\n/g, "<br>");
      let back = (fc.back || "").replace(/\t/g, " ").replace(/\n/g, "<br>");
      if (fc.arHint) {
        back += `<br><br><small style="color:#1d4ed8;">💡 ${fc.arHint.replace(/\t/g, " ")}</small>`;
      }
      const tag = `${curriculum.id}_${c.id}`.replace(/\s+/g, "_");
      rows.push(`${front}\t${back}\t${tag}`);
    });
  });

  const blob = new Blob([rows.join("\n")], { type: "text/tab-separated-values;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${curriculum.id}-anki-cards.tsv`;
  a.click();
}
