export interface Manager {
  name: string;
  aliases?: string[];
  slackId?: string;
}

// Keyed by Yahoo team ID, which stays with the manager from season to season.
export const managers: Record<number, Manager> = {
  1: { name: 'Dan', aliases: ['perron'], slackId: 'U6AT12XSM' },
  2: { name: 'Stark', aliases: ['Ben', 'Skitch'], slackId: 'U6KNBPYLE' },
  3: { name: 'Ryan', aliases: ['mylrea'], slackId: 'U6BBM6R5Z' },
  4: { name: 'Justin', slackId: 'U6BHKHAUD' },
  5: { name: 'Erik', aliases: ['Anderson'], slackId: 'UC7GDQ4DU' },
  6: { name: 'Jacob', slackId: 'U6DCHN9K2' },
  7: { name: 'Flaherty', aliases: ['John'], slackId: 'U6CACS3GW' },
  8: { name: 'Marki' },
  9: {
    name: 'Trevor',
    aliases: ['carbunkle', 'carbunkle131', 'trev'],
    slackId: 'U6BEBDULB',
  },
  10: { name: 'Andre', aliases: ['Dre'], slackId: 'U8K4LBSBZ' },
  11: { name: 'Joe', slackId: 'U6APYUG9E' },
  12: { name: 'Pete', aliases: ['Peter'], slackId: 'U6B0178NM' },
  13: { name: 'Keith', aliases: ['Tweak'] },
  14: { name: 'Nicolo', slackId: 'U6BDMEER0' },
};

// Competition Committee (CC) places, by final finish. 1st, 13th and 14th are
// never eligible.
export const ccSeats = [2, 3, 7];
export const ccAlternates = [5, 4, 6, 9, 11, 8, 10, 12];

// Lineup slots whose points do not count.
export const BENCH = ['BN', 'IR'];
