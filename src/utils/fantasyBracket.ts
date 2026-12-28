// Yahoo only models a 6-team consolation bracket with byes. The league plays
// all of seeds 7-14 plus every placement game, so the bracket is built here
// from seeds and weekly scores instead of from Yahoo's matchups.

export interface PlayoffWeek {
  // Points by team name. Null when the week has not started.
  scores: Record<string, number> | null;
  final: boolean;
}

export interface Side {
  label: string;
  // Null until the feeder game has a score.
  team: string | null;
  points: number | null;
}

export interface Game {
  week: number;
  title: string;
  sides: [Side, Side];
  final: boolean;
}

export interface Bracket {
  games: Game[];
  // Finishing place to who holds it, projected from the current leads.
  places: Record<number, { who: string; final: boolean }>;
}

type Slot = { team: string | null; label: string; settled: boolean };

export function buildBracket(
  // Team names in seed order, best first.
  seeds: string[],
  weeks: [PlayoffWeek, PlayoffWeek, PlayoffWeek],
  startWeek: number
): Bracket {
  const games: Game[] = [];
  const places: Bracket['places'] = {};

  const seed = (n: number): Slot => ({
    team: seeds[n - 1],
    label: seeds[n - 1],
    settled: true,
  });

  const play = (round: number, title: string, a: Slot, b: Slot) => {
    const { scores, final } = weeks[round];
    const side = (slot: Slot): Side => ({
      label: slot.label,
      team: slot.team,
      points: scores && slot.team ? scores[slot.team] ?? null : null,
    });
    const sides: [Side, Side] = [side(a), side(b)];
    const settled = final && a.settled && b.settled;
    games.push({ week: startWeek + round, title, sides, final: settled });

    const [x, y] = sides;
    const decided =
      x.points !== null && y.points !== null && x.points !== y.points;
    const outcome = (won: boolean): Slot => {
      if (!decided) {
        const label = `(${won ? 'winner' : 'loser'} of ${a.label} vs ${b.label})`;
        return { team: null, label, settled: false };
      }
      const slot = x.points > y.points === won ? a : b;
      return { team: slot.team, label: slot.team, settled };
    };
    return { winner: outcome(true), loser: outcome(false) };
  };

  const placement = (round: number, place: number, a: Slot, b: Slot) => {
    const names = { 1: 'Championship', 7: 'Consolation final (7th place)' };
    const title = names[place] ?? `${ordinal(place)} place`;
    const { winner, loser } = play(round, title, a, b);
    places[place] = { who: winner.label, final: winner.settled };
    places[place + 1] = { who: loser.label, final: loser.settled };
  };

  const q45 = play(0, 'Playoff quarterfinal', seed(4), seed(5));
  const q36 = play(0, 'Playoff quarterfinal', seed(3), seed(6));
  const c1 = play(0, 'Consolation quarterfinal', seed(7), seed(14));
  const c2 = play(0, 'Consolation quarterfinal', seed(10), seed(11));
  const c3 = play(0, 'Consolation quarterfinal', seed(8), seed(13));
  const c4 = play(0, 'Consolation quarterfinal', seed(9), seed(12));

  const s1 = play(1, 'Playoff semifinal', seed(1), q45.winner);
  const s2 = play(1, 'Playoff semifinal', seed(2), q36.winner);
  placement(1, 5, q45.loser, q36.loser);
  const cs1 = play(1, 'Consolation semifinal', c1.winner, c2.winner);
  const cs2 = play(1, 'Consolation semifinal', c3.winner, c4.winner);
  const cl1 = play(1, '11th-14th place semifinal', c1.loser, c2.loser);
  const cl2 = play(1, '11th-14th place semifinal', c3.loser, c4.loser);

  placement(2, 1, s1.winner, s2.winner);
  placement(2, 3, s1.loser, s2.loser);
  placement(2, 7, cs1.winner, cs2.winner);
  placement(2, 9, cs1.loser, cs2.loser);
  placement(2, 11, cl1.winner, cl2.winner);
  placement(2, 13, cl1.loser, cl2.loser);

  return { games, places };
}

export function ordinal(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}
