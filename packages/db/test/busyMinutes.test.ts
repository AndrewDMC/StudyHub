import { describe, expect, it, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createTestDb } from '../src/testDb.js';
import { loadBusyMinutesByDate, studyPlans, subjects, tasks } from '../src/index.js';

describe('loadBusyMinutesByDate', () => {
  let db: Awaited<ReturnType<typeof createTestDb>>;

  async function addSubject(slug: string) {
    const id = randomUUID();
    await db
      .insert(subjects)
      .values({ id, slug, name: slug, color: 'blue', folderPath: '/irrelevant' });
    return id;
  }

  async function addPlan(subjectId: string, status: 'draft' | 'active' | 'superseded') {
    const id = randomUUID();
    await db.insert(studyPlans).values({
      id,
      subjectId,
      status,
      startDate: '2026-01-05',
      targetDate: '2026-02-04',
      availability: { perWeekday: [0, 60, 60, 60, 60, 60, 0], blackoutDates: [] },
      prefs: {
        sessionLength: 50,
        intensity: 'standard',
        simulationCount: 'auto',
        simulationMinutes: 90,
        reviewMinutesPerCard: 0.5,
      },
      feasibility: {
        feasible: true,
        requiredMinutes: 0,
        availableMinutes: 0,
        shortfallMinutes: 0,
        unscheduledTopicKeys: [],
        strategies: [],
      },
      warnings: [],
      model: 'none',
      promptVersion: 'x',
    });
    return id;
  }

  async function addTask(subjectId: string, planId: string, minutes: number, status: string) {
    const id = randomUUID();
    await db.insert(tasks).values({
      id,
      subjectId,
      planId,
      taskKey: `read:${id}`,
      date: '2026-01-06',
      kind: 'read',
      minutes,
      title: 'Leggi',
      description: '',
      payload: { action: 'read' },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      status: status as any,
    });
  }

  beforeEach(async () => {
    db = await createTestDb();
  });

  it("counts only other subjects' tasks in their active plan", async () => {
    const me = await addSubject('me');
    const other = await addSubject('other');
    const active = await addPlan(other, 'active');
    const old = await addPlan(other, 'superseded');
    const draft = await addPlan(other, 'draft');
    await addTask(other, active, 30, 'todo');
    await addTask(other, active, 20, 'doing');
    await addTask(other, active, 99, 'done');
    // A superseded plan's tasks stay `todo` but are out of the calendar: they must not block time.
    await addTask(other, old, 500, 'todo');
    await addTask(other, draft, 400, 'proposed');
    await addTask(me, await addPlan(me, 'active'), 70, 'todo');
    expect(await loadBusyMinutesByDate(db, me)).toEqual({ '2026-01-06': 50 });
  });
});
