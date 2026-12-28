/** The games on the phone, in the order of their list. */
import { bento } from './bento';
import { doubleTickets } from './doubleTickets';
import { fireworks } from './fireworks';
import { highRise } from './highRise';
import { longTrain } from './longTrain';
import type { MiniGame } from './miniGame';
import { numberPlace } from './numberPlace';

export const GAMES: readonly MiniGame[] = [bento, fireworks, longTrain, highRise, doubleTickets, numberPlace];
