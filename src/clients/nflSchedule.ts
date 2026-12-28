import { createLogger } from '../utils/logging/index.js';

export type GameState = 'pre' | 'in' | 'post';

const logger = createLogger('fantasy');
const SCOREBOARD =
  'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard';
const REQUEST_TIMEOUT_MS = 5 * 1000;
// Where ESPN's team abbreviations differ from Yahoo's.
const ESPN_TO_YAHOO = { WSH: 'WAS' };

// Yahoo reports 0 points both for a player who did nothing and for one who has
// not played yet, so the state of each NFL team's game comes from ESPN. Keyed
// by Yahoo's team abbreviation in upper case. A team on bye is missing. Null if
// ESPN is unavailable.
export async function getGameStates(
  season: string,
  week: number
): Promise<Record<string, GameState> | null> {
  try {
    const response = await fetch(
      `${SCOREBOARD}?dates=${season}&seasontype=2&week=${week}`,
      { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }
    );
    if (!response.ok) throw new Error(`ESPN returned ${response.status}`);
    const { events } = await response.json();
    if (!events?.length) throw new Error('ESPN returned no games');
    return Object.fromEntries(
      events.flatMap((event) =>
        event.competitions[0].competitors.map(({ team }) => [
          ESPN_TO_YAHOO[team.abbreviation] ?? team.abbreviation,
          event.status.type.state,
        ])
      )
    );
  } catch (error) {
    logger.warn('Could not load the NFL schedule', { error: error.message });
    return null;
  }
}
