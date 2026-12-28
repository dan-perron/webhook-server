import type { LeagueData, Player } from '../clients/fantasy.js';
import { BENCH, ccAlternates, ccSeats, managers } from '../consts/fantasy.js';
import { ordinal } from './fantasyBracket.js';
import type { Bracket, Side } from './fantasyBracket.js';

export function describeCcRules(): string {
  return `Competition Committee (CC) rules:
- Seats go to ${ccSeats.map(ordinal).join(', ')} place (7th is the consolation winner).
- Alternates, in order: ${ccAlternates.map(ordinal).join(', ')}.
- 1st, 13th and 14th are never on the CC.`;
}

function describeManagers(data: LeagueData): string {
  const lines = data.teams.map(({ id, name, teamName }) => {
    const { aliases = [], slackId } = managers[id] ?? {};
    const aka = aliases.length ? ` (aka ${aliases.join(', ')})` : '';
    const slack = slackId ? `, Slack user <@${slackId}>` : '';
    return `- ${name}${aka}: team "${teamName}"${slack}`;
  });
  return `Managers:\n${lines.join('\n')}`;
}

function describeStandings(data: LeagueData): string {
  const pointsRank = (points: number) =>
    data.teams.filter((team) => team.pointsFor > points).length + 1;
  const lines = data.teams.map((team) => {
    const ties = team.ties ? `-${team.ties}` : '';
    return `${team.seed}. ${team.name} ${team.wins}-${team.losses}${ties}, ${team.pointsFor.toFixed(2)} points for (${ordinal(pointsRank(team.pointsFor))} most), ${team.pointsAgainst.toFixed(2)} against`;
  });
  return `Regular season standings, in seed order:\n${lines.join('\n')}`;
}

function describeSide({ label, points }: Side): string {
  return points === null ? label : `${label} ${points.toFixed(2)}`;
}

// Spells out the leader and margin, because models get the subtraction wrong.
function describeStatus(
  sides: { name: string; points: number | null }[],
  final: boolean
): string {
  const [a, b] = sides;
  if (a.points === null || b.points === null) return '(not played yet)';
  const margin = Math.abs(a.points - b.points).toFixed(2);
  const [ahead, behind] = a.points >= b.points ? [a, b] : [b, a];
  if (final) return `(final, ${ahead.name} won by ${margin})`;
  if (a.points === b.points) return '(in progress, tied)';
  return `(in progress, ${ahead.name} leads and ${behind.name} needs more than ${margin} to pass)`;
}

function describeBracket({ games, places }: Bracket): string {
  const lines = games.map(
    ({ week, title, sides, final }) =>
      `- Week ${week}, ${title}: ${sides.map(describeSide).join(' vs ')} ${describeStatus(
        sides.map(({ label, points }) => ({ name: label, points })),
        final
      )}`
  );
  const holder = (place: number) => {
    const { who, final } = places[place];
    return `${ordinal(place)}: ${who}${final ? '' : ' (projected)'}`;
  };
  return `Playoffs and consolation bracket (ignore Yahoo's own consolation matchups, they are wrong):
${lines.join('\n')}

Final places. "Projected" assumes the current leads hold, so say so when you use one:
${Object.keys(places)
  .map((place) => `- ${holder(Number(place))}`)
  .join('\n')}

CC seats as things stand:
${ccSeats.map((place) => `- ${holder(place)}`).join('\n')}
CC alternates as things stand, first alternate first:
${ccAlternates.map((place, i) => `${i + 1}. ${holder(place)}`).join('\n')}`;
}

function describeMatchups(data: LeagueData): string {
  const lines = data.matchups.map(
    ({ teams, final }) =>
      `- ${teams.map((t) => `${t.name} ${t.points.toFixed(2)}`).join(' vs ')} ${describeStatus(teams, final)}`
  );
  return `Week ${data.week} matchups:\n${lines.join('\n')}`;
}

function describeWeeklyScores({ teams, weeklyScores }: LeagueData): string {
  const lines = teams.map(
    ({ name }) =>
      `- ${name}: ${weeklyScores.map((scores) => scores[name].toFixed(2)).join(', ')}`
  );
  return `Points scored each week, from week 1 to week ${weeklyScores.length}:\n${lines.join('\n')}`;
}

function describePlayer(player: Player): string {
  const injury = player.injury ? `, ${player.injury}` : '';
  const points = {
    pre: 'has not played yet',
    in: `${player.points} so far, playing now`,
    bye: 'on bye',
  }[player.game];
  return `${player.slot} ${player.name} (${player.position}, ${player.nflTeam}${injury}) ${points ?? player.points}`;
}

function describeRosters(data: LeagueData): string {
  const lines = data.teams.map(({ name, roster }) => {
    const describe = (players: Player[]) =>
      players.map(describePlayer).join('; ') || 'nobody';
    const starters = roster.filter(({ slot }) => !BENCH.includes(slot));
    const bench = roster.filter(({ slot }) => BENCH.includes(slot));
    const left = starters.filter(({ game }) => game === 'pre' || game === 'in');
    const scheduleKnown = roster.some(({ game }) => game);
    return [
      `${name}`,
      `- Starters: ${describe(starters)}`,
      `- Bench (points do not count): ${describe(bench)}`,
      ...(scheduleKnown
        ? [
            `- Starters still to score: ${left.map((p) => p.name).join(', ') || 'none, this score is complete'}`,
          ]
        : []),
    ].join('\n');
  });
  const unknown = data.teams.some(({ roster }) => roster.some((p) => !p.game))
    ? ' 0 points can mean the player has not played yet.'
    : '';
  return `Week ${data.week} lineups with points. W/T is flex. Injury tags: Q questionable, D doubtful, O out.${unknown}
${lines.join('\n')}`;
}

export function describeLeague(data: LeagueData): string {
  const status = data.finished ? 'the season is over' : `week ${data.week}`;
  return [
    `League: ${data.name}, ${data.season} season, ${status}.`,
    describeManagers(data),
    describeStandings(data),
    data.bracket ? describeBracket(data.bracket) : describeMatchups(data),
    describeCcRules(),
    describeWeeklyScores(data),
    describeRosters(data),
  ].join('\n\n');
}
