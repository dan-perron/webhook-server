import type { LeagueData, Player } from '../clients/fantasy.js';
import { ccAlternates, ccSeats, managers } from '../consts/fantasy.js';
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
  const lines = data.teams.map((team) => {
    const ties = team.ties ? `-${team.ties}` : '';
    return `${team.seed}. ${team.name} ${team.wins}-${team.losses}${ties}, ${team.pointsFor.toFixed(2)} points for, ${team.pointsAgainst.toFixed(2)} against`;
  });
  return `Regular season standings, in seed order:\n${lines.join('\n')}`;
}

function describeSide({ label, points }: Side): string {
  return points === null ? label : `${label} ${points.toFixed(2)}`;
}

function describeBracket({ games, places }: Bracket): string {
  const lines = games.map(
    ({ week, title, sides, final }) =>
      `- Week ${week}, ${title}: ${sides.map(describeSide).join(' vs ')}${final ? ' (final)' : ' (not final)'}`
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
      `- ${teams.map((t) => `${t.name} ${t.points.toFixed(2)}`).join(' vs ')}${final ? ' (final)' : ' (not final)'}`
  );
  return `Week ${data.week} matchups:\n${lines.join('\n')}`;
}

function describePlayer(player: Player): string {
  const injury = player.injury ? `, ${player.injury}` : '';
  return `${player.slot} ${player.name} (${player.position}, ${player.nflTeam}${injury}) ${player.points}`;
}

function describeRosters(data: LeagueData): string {
  const lines = data.teams.map(
    ({ name, roster }) => `- ${name}: ${roster.map(describePlayer).join('; ')}`
  );
  return `Week ${data.week} lineups with points (BN is bench, IR is injured reserve, W/T is flex; 0 points can mean the player has not played yet):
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
    describeRosters(data),
  ].join('\n\n');
}
