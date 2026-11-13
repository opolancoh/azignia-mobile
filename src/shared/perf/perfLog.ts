import type { NavigationState, PartialState } from '@react-navigation/native';
import * as Battery from 'expo-battery';
import { AppState } from 'react-native';
import { create } from 'zustand';

import type { HttpLogger } from '@/core/http/httpLog';
import { currentScreen } from '@/shared/errors/breadcrumbs';
import { useSessionStore } from '@/shared/session/sessionStore';

import { perfCounts } from './counters';
import { installTimerCounts, timerCounts } from './timers';

installTimerCounts();

/** Ten seconds of the app, while recording. */
export interface PerfSample {
  /** ISO 8601, the end of the 10 s. */
  at: string;
  screen?: string;
  state: string;
  requests: number;
  retries: number;
  failed: number;
  pushes: number;
  /** Push tokens asked from Expo: more than one in 10 s is a loop. */
  tokens: number;
  /** Running at the end of the 10 s. */
  skeletons: number;
  spinners: number;
  fetching: number;
  mutating: number;
  /** How late a 1 s timer ran (ms): the longest and the total. A busy JS thread makes both grow. */
  lagMax: number;
  lagTotal: number;
  /** Timeouts waiting and intervals running at the end (the Perf log's own interval included); frames asked for in the 10 s. */
  timeouts: number;
  intervals: number;
  frames: number;
  /** Screens open in the stacks and the tabs visited. */
  screens: number;
  /** Hermes' JS heap, in MB; -1 when unknown. */
  heapMb: number;
  /** 0–100; -1 when unknown. */
  battery: number;
  charging: boolean;
  lowPower: boolean;
}

const EVERY = 10;
const TICK_MS = 1000;
/** A tick this late was the app suspended, not a busy thread. */
const SUSPENDED_MS = 5000;
const MAX = 180;

let sources = { fetching: () => 0, mutating: () => 0, screens: () => 0 };

/** From app/: what React Query is doing now, how many screens are open. */
export function configurePerfLog(from: Partial<typeof sources>) {
  sources = { ...sources, ...from };
}

type NavState = NavigationState | PartialState<NavigationState>;

/** Screens open: every route in a stack, and in tabs the ones visited (their `history`). */
export function openScreens(state: NavState | undefined): number {
  if (!state) return 0;
  const visited = state.type === 'tab' && 'history' in state && state.history ? new Set(state.history.map((h) => (h as { key: string }).key)) : null;
  return state.routes
    .filter((r) => !visited || (r.key !== undefined && visited.has(r.key)))
    .reduce((n, r) => n + 1 + openScreens(r.state as NavState | undefined), 0);
}

const heapMb = () => {
  const stats = (globalThis as { HermesInternal?: { getInstrumentedStats?(): { js_heapSize?: number } } }).HermesInternal?.getInstrumentedStats?.();
  return stats?.js_heapSize ? Math.round(stats.js_heapSize / 1e5) / 10 : -1;
};

async function battery() {
  try {
    const [level, state, lowPower] = await Promise.all([Battery.getBatteryLevelAsync(), Battery.getBatteryStateAsync(), Battery.isLowPowerModeEnabledAsync()]);
    const charging = state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL;
    return { battery: level < 0 ? -1 : Math.round(level * 100), charging, lowPower };
  } catch {
    return { battery: -1, charging: false, lowPower: false };
  }
}

interface PerfLogState {
  recording: boolean;
  samples: PerfSample[];
  setRecording(on: boolean): void;
  clear(): void;
}

/**
 * The Perf log (Me › About, support and admin), temporary: while recording, one sample every 10 s of what keeps the
 * phone busy, the last 30 minutes, in memory only. Remove it once the heat is found.
 */
export const usePerfLog = create<PerfLogState>()((set) => ({
  recording: false,
  samples: [],
  setRecording: (recording) => {
    set({ recording });
    if (recording) start();
    else stop();
  },
  clear: () => set({ samples: [] }),
}));

useSessionStore.subscribe((s, prev) => {
  if (s.userId === prev.userId) return;
  stop();
  usePerfLog.setState({ recording: false, samples: [] });
});

let timer: ReturnType<typeof setInterval> | null = null;

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

function start() {
  stop();
  let base = { ...perfCounts };
  let baseFrames = timerCounts().frames;
  let ticks = 0, lagMax = 0, lagTotal = 0;
  let expected = Date.now() + TICK_MS;
  timer = setInterval(() => {
    const now = Date.now();
    const late = now - expected;
    expected = now + TICK_MS;
    if (late > 0 && late < SUSPENDED_MS && AppState.currentState === 'active') {
      lagMax = Math.max(lagMax, late);
      lagTotal += late;
    }
    if (++ticks < EVERY) return;
    const counts = { ...perfCounts };
    const timers = timerCounts();
    const sample: Omit<PerfSample, 'battery' | 'charging' | 'lowPower'> = {
      at: new Date(now).toISOString(),
      screen: currentScreen(),
      state: AppState.currentState ?? 'unknown',
      requests: counts.requests - base.requests,
      retries: counts.retries - base.retries,
      failed: counts.failed - base.failed,
      pushes: counts.pushes - base.pushes,
      tokens: counts.tokens - base.tokens,
      skeletons: counts.skeletons,
      spinners: counts.spinners,
      fetching: sources.fetching(),
      mutating: sources.mutating(),
      lagMax,
      lagTotal,
      timeouts: timers.timeouts,
      intervals: timers.intervals,
      frames: timers.frames - baseFrames,
      screens: sources.screens(),
      heapMb: heapMb(),
    };
    base = counts;
    baseFrames = timers.frames;
    ticks = lagMax = lagTotal = 0;
    void battery().then((b) => usePerfLog.setState((s) => ({ samples: [{ ...sample, ...b }, ...s.samples].slice(0, MAX) })));
  }, TICK_MS);
}

/** The HTTP client's logger for the Perf log: counts requests, retries and calls that failed in the end. */
export const perfRecorder: HttpLogger = {
  request: (_id, _method, _url, _body, attempt) => {
    perfCounts.requests++;
    if (attempt > 0) perfCounts.retries++;
  },
  response: () => {},
  error: (_id, _method, _url, error, _ms, next) => {
    if (!next && error.code !== 'aborted') perfCounts.failed++;
  },
};

/** "req 3 · retry 0 · … · lag 40/120 ms · timers 2/1 · frames 0 · screens 3 · heap 41.2 MB · battery 82% (charging, low power)" */
export const sampleLine = (s: PerfSample) =>
  `req ${s.requests} · retry ${s.retries} · failed ${s.failed} · push ${s.pushes} · tok ${s.tokens} · skel ${s.skeletons} · spin ${s.spinners} · fetch ${s.fetching} · mut ${s.mutating} · lag ${s.lagMax}/${s.lagTotal} ms` +
  ` · timers ${s.timeouts}/${s.intervals} · frames ${s.frames} · screens ${s.screens} · heap ${s.heapMb} MB · battery ${s.battery}%` +
  `${s.charging || s.lowPower ? ` (${[s.charging && 'charging', s.lowPower && 'low power'].filter(Boolean).join(', ')})` : ''}`;

/** Something kept running: an animation, a request, a fetch or a busy JS thread. */
export const isBusy = (s: PerfSample) =>
  s.requests > 0 || s.skeletons > 0 || s.spinners > 0 || s.fetching > 0 || s.mutating > 0 || s.lagTotal > 500 || s.frames > 0 || s.tokens > 1;
