// Adaptive study plan generator. Pure, local, deterministic.
// Distributes study sessions over the days before each exam using topic
// difficulty, mastery, recorded weakness (errors / failed cards), time already
// studied and the user's weekly availability. Re-running it after a missed
// session or a date change rebuilds only future planned sessions.
import { DAY, dayKey, startOfDay, parseDayKey } from './util.js';

export const DEFAULT_AVAIL = { 1: 120, 2: 120, 3: 120, 4: 120, 5: 90, 6: 180, 0: 120 }; // minutes per weekday (0=Sun)

export function topicNeed(topic, weakness = 0, base = 75) {
  const diff = Math.max(1, Math.min(5, topic.difficulty || 3));
  const m = Math.max(0, Math.min(1, topic.mastery || 0));
  const total = topic.done ? 0 : Math.max(20, base * (diff / 3) * (1 - m * 0.85) * (1 + Math.min(1, weakness) * 0.5));
  return Math.max(0, Math.round(total - (topic.studied || 0)));
}

/**
 * opts: { exams:[{id,title,date(ms),subjectId,topics:[{id,name,difficulty,mastery,done,studied}]}],
 *         avail:{0..6:min}, sessionLen, breakLen, startHour:{0..6:'HH:MM'}, weakness:{subjectId:0..1},
 *         keep:[sessions already done/fixed], today(ms) }
 */
export function buildPlan(opts) {
  const today = startOfDay(opts.today ?? Date.now());
  const sessionLen = opts.sessionLen || 45;
  const breakLen = opts.breakLen ?? 10;
  const avail = { ...DEFAULT_AVAIL, ...(opts.avail || {}) };
  const keep = opts.keep || [];
  const used = {}; // dayKey -> minutes already used by kept sessions
  for (const s of keep) used[s.date] = (used[s.date] || 0) + (s.minutes || 0);

  const exams = (opts.exams || []).filter((e) => e.date && startOfDay(e.date) > today);
  const work = exams.map((e) => {
    const weak = opts.weakness?.[e.subjectId] || 0;
    const topics = (e.topics?.length ? e.topics : [{ id: 'general', name: 'Repàs general', difficulty: 3, mastery: 0 }])
      .map((t) => ({ ...t, need: topicNeed(t, weak) }));
    return { exam: e, topics, end: startOfDay(e.date), last: null };
  });

  const sessions = [];
  const warnings = [];
  const push = (date, minutes, w, topic, kind) => {
    const k = dayKey(date);
    const wd = new Date(date).getDay();
    const offset = used[k] || 0;
    const [hh, mm] = (opts.startHour?.[wd] || '17:00').split(':').map(Number);
    const startMin = hh * 60 + mm + offset + (offset ? breakLen : 0) * 0;
    used[k] = offset + minutes + breakLen;
    sessions.push({
      id: `s_${k}_${sessions.length}`, date: k,
      start: `${String(Math.floor(startMin / 60) % 24).padStart(2, '0')}:${String(startMin % 60).padStart(2, '0')}`,
      minutes, examId: w.exam.id, subjectId: w.exam.subjectId, topicId: topic?.id || null,
      title: (kind === 'review' ? 'Repàs final · ' : kind === 'mock' ? 'Simulacre · ' : '') /* calendar records are academic → Catalan */ + (topic?.name || w.exam.title),
      kind, status: 'planned',
    });
  };
  const capLeft = (t) => (avail[new Date(t).getDay()] || 0) - (used[dayKey(t)] || 0);

  // 1) Fixed anchors: final review the day before, mock exam 2-3 days before.
  for (const w of work) {
    const dayBefore = w.end - DAY;
    if (dayBefore >= today && capLeft(dayBefore) >= 30) push(dayBefore, Math.min(60, capLeft(dayBefore)), w, null, 'review');
    const mockDay = w.end - 3 * DAY;
    if (mockDay > today && capLeft(mockDay) >= 45 && w.topics.length > 1) push(mockDay, Math.min(60, capLeft(mockDay)), w, null, 'mock');
  }

  // 2) Greedy fill, day by day, highest urgency first, interleaving topics.
  const lastDay = Math.max(today, ...work.map((w) => w.end - DAY));
  for (let d = today; d <= lastDay; d += DAY) {
    let guard = 0;
    while (capLeft(d) >= 20 && guard++ < 12) {
      const cands = work.filter((w) => d < w.end && w.topics.some((t) => t.need > 0));
      if (!cands.length) break;
      const score = (w) => {
        const daysLeft = Math.max(1, (w.end - d) / DAY);
        const need = w.topics.reduce((a, t) => a + t.need, 0);
        return need / daysLeft;
      };
      cands.sort((a, b) => score(b) - score(a));
      const w = cands[0];
      const topics = w.topics.filter((t) => t.need > 0).sort((a, b) => b.need - a.need);
      const topic = topics.find((t) => t.id !== w.last) || topics[0];
      const minutes = Math.min(sessionLen, capLeft(d), Math.max(20, topic.need));
      if (minutes < 20) break;
      push(d, minutes, w, topic, 'study');
      topic.need -= minutes; w.last = topic.id;
    }
  }

  for (const w of work) {
    const left = w.topics.reduce((a, t) => a + Math.max(0, t.need), 0);
    if (left > 0) warnings.push({ examId: w.exam.id, title: w.exam.title, deficit: left });
  }
  sessions.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  return { sessions, warnings };
}

// Sessions that were planned in the past and not completed.
export const missed = (sessions, t = Date.now()) => sessions.filter((s) => s.status === 'planned' && parseDayKey(s.date) < startOfDay(t));
