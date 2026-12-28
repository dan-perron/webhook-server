import config from 'config';
import YahooFantasy from 'yahoo-fantasy';

import { cached, insertTokens, getLatestTokens } from './mongo/index.js';
import { getGameStates } from './nflSchedule.js';
import type { GameState } from './nflSchedule.js';
import { BENCH, managers } from '../consts/fantasy.js';
import { buildBracket } from '../utils/fantasyBracket.js';
import type { Bracket, PlayoffWeek } from '../utils/fantasyBracket.js';
import { createLogger } from '../utils/logging/index.js';

const fantasyLogger = createLogger('fantasy');
const leagueKey: string = config.get('yahoo.leagueKey');
const API_ROOT = 'https://fantasysports.yahooapis.com/fantasy/v2/';
const REQUEST_TIMEOUT_MS = 10 * 1000;

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
// How long to cache each kind of data in Mongo.
const LIVE_TTL_MS = MINUTE_MS;
const SETTINGS_TTL_MS = 24 * HOUR_MS;
// Last week's scores can still change through stat corrections.
const LAST_WEEK_TTL_MS = 6 * HOUR_MS;

const yf = new YahooFantasy(
  config.get('yahoo.clientId'),
  config.get('yahoo.clientSecret'),
  insertTokens,
  'https://djperron.com/webhooks/yahoo/callback/'
);

const tokensLoaded = getLatestTokens()
  .then((tokens) => {
    if (tokens) {
      yf.setUserToken(tokens.access_token);
      yf.setRefreshToken(tokens.refresh_token);
    }
  })
  .catch((error) => {
    fantasyLogger.error('Could not load the Yahoo tokens', {
      error: error.message,
    });
  });

export function auth(res) {
  yf.auth(res);
}

export function authCallback(req, cb) {
  yf.authCallback(req, cb);
}

let refreshing: Promise<void> | null = null;

// Requests run in parallel, so they share one refresh.
function refreshToken(): Promise<void> {
  refreshing ??= new Promise<void>((resolve, reject) => {
    yf.refreshToken((error) => (error ? reject(error) : resolve()));
  }).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

// yahoo-fantasy's own api() throws outside of its promise when Yahoo answers
// with something other than JSON, which takes the whole process down.
async function get(path: string, retry = true) {
  await tokensLoaded;
  const response = await fetch(`${API_ROOT}${path}?format=json`, {
    headers: { Authorization: `Bearer ${yf.yahooUserToken}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 401 && retry) {
    await refreshToken();
    return get(path, false);
  }
  if (!response.ok) {
    throw new Error(`Yahoo returned ${response.status} for ${path}`);
  }
  return (await response.json()).fantasy_content;
}

// Yahoo sends lists as { 0: ..., 1: ..., count: 2 } and objects as arrays of
// single-key fragments.
function list(collection) {
  return Object.entries(collection ?? {})
    .filter(([key]) => key !== 'count')
    .map(([, value]) => value as Record<string, unknown>);
}

function merge(fragments) {
  return Object.assign({}, ...fragments.flat());
}

export interface Player {
  name: string;
  position: string;
  slot: string;
  nflTeam: string;
  points: number;
  injury?: string;
  // Missing if the schedule could not be loaded.
  game?: GameState | 'bye';
}

export interface Team {
  id: number;
  name: string;
  teamName: string;
  seed: number;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
  roster: Player[];
}

export interface LeagueData {
  name: string;
  season: string;
  week: number;
  finished: boolean;
  teams: Team[];
  matchups: { teams: { name: string; points: number }[]; final: boolean }[];
  // Points by manager name for each week so far. Week 1 is first.
  weeklyScores: Record<string, number>[];
  bracket: Bracket | null;
}

async function getRoster(teamId: number, week: number): Promise<Player[]> {
  const { team } = await get(
    `team/${leagueKey}.t.${teamId}/roster;week=${week}/players/stats;type=week;week=${week}`
  );
  return list(team[1].roster[0].players).map(({ player }) => {
    const info = merge((player as unknown[]).slice(0, 1));
    const stats = merge((player as unknown[]).slice(1));
    return {
      name: info.name.full,
      position: info.primary_position,
      slot: merge(stats.selected_position).position,
      nflTeam: info.editorial_team_abbr,
      points: Number(stats.player_points?.total ?? 0),
      ...(info.status && { injury: info.status }),
    };
  });
}

function starterPoints(roster: Player[]): number {
  const total = roster
    .filter((player) => !BENCH.includes(player.slot))
    .reduce((sum, player) => sum + player.points, 0);
  return Math.round(total * 100) / 100;
}

// Points by team ID.
async function fetchWeekScores(
  teamIds: number[],
  week: number
): Promise<Record<string, number>> {
  const { league } = await get(
    `league/${leagueKey}/teams/stats;type=week;week=${week}`
  );
  const totals = Object.fromEntries(
    list(league[1].teams).map(({ team }) => [
      Number(merge(team[0]).team_id),
      Number(team[1].team_points.total),
    ])
  );
  const scores = await Promise.all(
    teamIds.map(async (id) => {
      // Yahoo reports 0 for teams it left out of its own bracket.
      const points = totals[id] || starterPoints(await getRoster(id, week));
      return [id, points] as const;
    })
  );
  return Object.fromEntries(scores);
}

async function getPastWeekScores(
  teams: Team[],
  week: number,
  currentWeek: number
): Promise<Record<string, number>> {
  const load = () =>
    fetchWeekScores(
      teams.map((team) => team.id),
      week
    );
  const ttl = week === currentWeek - 1 ? LAST_WEEK_TTL_MS : null;
  const points = await cached(
    `${leagueKey}:scores:${week}:${ttl ? 'recent' : 'settled'}`,
    ttl,
    load
  );
  return Object.fromEntries(teams.map(({ id, name }) => [name, points[id]]));
}

function getPlayoffStartWeek(): Promise<number> {
  return cached(`${leagueKey}:playoffStartWeek`, SETTINGS_TTL_MS, async () => {
    const { league } = await get(`league/${leagueKey}/settings`);
    return Number(league[1].settings[0].playoff_start_week);
  });
}

function getBracket(
  teams: Team[],
  weeklyScores: LeagueData['weeklyScores'],
  startWeek: number,
  weekFinal: boolean
): Bracket {
  const currentWeek = weeklyScores.length;
  const weeks = [0, 1, 2].map((round): PlayoffWeek => {
    const week = startWeek + round;
    return {
      scores: weeklyScores[week - 1] ?? null,
      final: week < currentWeek || (week === currentWeek && weekFinal),
    };
  });
  return buildBracket(
    teams.map((team) => team.name),
    weeks as [PlayoffWeek, PlayoffWeek, PlayoffWeek],
    startWeek
  );
}

export function getLeagueData(): Promise<LeagueData> {
  return cached(`${leagueKey}:league`, LIVE_TTL_MS, fetchLeagueData);
}

async function fetchLeagueData(): Promise<LeagueData> {
  const [{ league: standings }, startWeek, { league: scoreboard }] =
    await Promise.all([
      get(`league/${leagueKey}/standings`),
      getPlayoffStartWeek(),
      get(`league/${leagueKey}/scoreboard`),
    ]);
  const info = standings[0];
  const week = Number(info.current_week);
  const finished = Boolean(Number(info.is_finished ?? 0));

  const teams: Team[] = await Promise.all(
    list(standings[1].standings[0].teams).map(async ({ team }) => {
      const details = merge(team[0]);
      const { team_standings: record } = merge((team as unknown[]).slice(1));
      const id = Number(details.team_id);
      return {
        id,
        name: managers[id]?.name ?? details.managers[0].manager.nickname,
        teamName: details.name,
        seed: Number(record.playoff_seed ?? 0),
        wins: Number(record.outcome_totals.wins),
        losses: Number(record.outcome_totals.losses),
        ties: Number(record.outcome_totals.ties),
        pointsFor: Number(record.points_for),
        pointsAgainst: Number(record.points_against),
        roster: await getRoster(id, week),
      };
    })
  );
  const gameStates = await getGameStates(info.season, week);
  if (gameStates) {
    for (const player of teams.flatMap((team) => team.roster)) {
      player.game = gameStates[player.nflTeam.toUpperCase()] ?? 'bye';
    }
  }
  // Yahoo leaves the bottom two unseeded.
  teams.sort(
    (a, b) =>
      (a.seed || Infinity) - (b.seed || Infinity) ||
      b.wins - a.wins ||
      b.pointsFor - a.pointsFor
  );
  teams.forEach((team, index) => (team.seed = index + 1));

  const names = Object.fromEntries(teams.map(({ id, name }) => [id, name]));
  const matchups = list(scoreboard[1].scoreboard[0].matchups).map(
    ({ matchup }) => ({
      teams: list(matchup[0].teams).map(({ team }) => ({
        name: names[merge(team[0]).team_id],
        points: Number(team[1].team_points.total),
      })),
      final: matchup['status'] === 'postevent',
    })
  );

  const weekFinal =
    finished || (matchups.length > 0 && matchups.every((m) => m.final));
  const weeklyScores = [
    ...(await Promise.all(
      Array.from({ length: week - 1 }, (_, index) =>
        getPastWeekScores(teams, index + 1, week)
      )
    )),
    Object.fromEntries(
      teams.map(({ name, roster }) => [name, starterPoints(roster)])
    ),
  ];
  const bracket =
    week >= startWeek
      ? getBracket(teams, weeklyScores, startWeek, weekFinal)
      : null;

  return {
    name: info.name,
    season: info.season,
    week,
    finished,
    teams,
    matchups,
    weeklyScores,
    bracket,
  };
}
