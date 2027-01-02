/** Long Train: a snake that is a train. Whoever it picks up brings a car along, and the city grows in its way. */
import { trainCover } from './art';
import { nameOf } from '../cityNames';
import type { Words } from '../language';
import { canvasIn, count, onSwipe, wayOf, type MiniGame } from './miniGame';
import { PER_STATION, Track } from './track';
import { drawTrack } from './trackView';

/** Along the Yamanote Line, from the start on. */
const STATIONS: readonly (readonly [string, string])[] = [
  ['新宿', 'Shinjuku'],
  ['代々木', 'Yoyogi'],
  ['原宿', 'Harajuku'],
  ['渋谷', 'Shibuya'],
  ['恵比寿', 'Ebisu'],
  ['目黒', 'Meguro'],
  ['五反田', 'Gotanda'],
  ['大崎', 'Osaki'],
  ['品川', 'Shinagawa'],
  ['高輪ゲートウェイ', 'Takanawa Gateway'],
  ['田町', 'Tamachi'],
  ['浜松町', 'Hamamatsucho'],
  ['新橋', 'Shimbashi'],
  ['有楽町', 'Yurakucho'],
  ['東京', 'Tokyo'],
  ['神田', 'Kanda'],
  ['秋葉原', 'Akihabara'],
  ['御徒町', 'Okachimachi'],
  ['上野', 'Ueno'],
  ['鶯谷', 'Uguisudani'],
  ['日暮里', 'Nippori'],
  ['西日暮里', 'Nishi-Nippori'],
  ['田端', 'Tabata'],
  ['駒込', 'Komagome'],
  ['巣鴨', 'Sugamo'],
  ['大塚', 'Otsuka'],
  ['池袋', 'Ikebukuro'],
  ['目白', 'Mejiro'],
  ['高田馬場', 'Takadanobaba'],
  ['新大久保', 'Shin-Okubo'],
];
function stationOf(passengers: number): Words {
  const [nameJa, name] = STATIONS[Math.floor(passengers / PER_STATION) % STATIONS.length];
  return nameOf({ nameJa, name });
}

export const longTrain: MiniGame = {
  id: 'train',
  names: ['ながい電車', 'Long Train', '長長電車'],
  colour: '#3f7a12',
  cover: trainCover,
  how: [
    'スワイプで電車を動かし、乗客を迎えに行きます。1人乗るたびに1両増えます。5人ごとに次の駅に着き、新しいビルが建って電車が速くなります。',
    'Swipe to steer the train to the next passenger. Each one adds a car. Every five you reach the next station: a new building goes up and the train runs faster.',
    '滑動操控電車去接下一位乘客。每載一人就多一節車廂。每載五人就抵達下一站：會蓋起新大樓，電車也會加速。',
  ],
  keys: ['矢印キーかW A S Dで進む向きを変える。', 'Arrows or W A S D to steer.', '方向鍵或W A S D轉向。'],
  record: { label: ['最多乗客数', 'Most passengers', '最多乘客'], show: String },
  play(stage) {
    const track = new Track(Math.random);
    const canvas = canvasIn(stage.field);
    stage.field.classList.add('town');
    let before = [...track.cars];
    /** ms since the last cell, and since the start. */
    let run = 0;
    let time = 0;
    let spared = false;
    let over = false;
    const show = (): void =>
      stage.stats(
        [['乗客', 'Passengers', '乘客'], String(track.boarded)],
        [['駅', 'Stations', '車站'], String(Math.floor(track.boarded / PER_STATION))],
      );
    onSwipe(stage.field, 18, (way) => track.turn(way));
    show();
    return {
      frame(ms) {
        time += ms;
        if (!over) run += ms;
        while (!over && run >= track.pace) {
          // a moment more to turn away from what is ahead
          if (track.blocked && !spared) {
            spared = true;
            run = track.pace - 90;
            before = [...track.cars];
            break;
          }
          run -= track.pace;
          spared = false;
          before = [...track.cars];
          const came = track.go();
          if (came === 'boarded' || came === 'full') {
            stage.sound(track.boarded % PER_STATION === 0 ? 'arrival' : 'passenger');
            stage.score(track.boarded);
            if (track.boarded % PER_STATION === 0) {
              const [ja, en, zh] = stationOf(track.boarded);
              stage.tell([`${ja}に到着`, `Now at ${en}`, `抵達${zh}`]);
            }
            show();
          }
          if (came === 'full') {
            over = true;
            before = [...track.cars];
            stage.over({
              won: true,
              words: ['満員御礼', 'Full house', '全車客滿'],
              line: [
                `電車が街いっぱいになりました。乗客は${track.boarded}人です。`,
                `The train fills the whole town, with ${count(track.boarded, 'passenger')} aboard.`,
                `電車塞滿了整座城市，共載了${track.boarded}位乘客。`,
              ],
            });
          } else if (came === 'crash') {
            over = true;
            const [ja, en, zh] = stationOf(track.boarded);
            stage.over({
              won: false,
              ending: 'halt',
              words: ['終点です', 'End of the line', '終點站到了'],
              line: [
                `乗客${track.boarded}人で${ja}まで来ました。`,
                `You came as far as ${en} with ${count(track.boarded, 'passenger')}.`,
                `載著${track.boarded}位乘客來到了${zh}。`,
              ],
            });
          }
        }
        drawTrack(canvas.begin(), track, before, Math.min(1, run / track.pace), time);
      },
      key(code) {
        const way = wayOf(code);
        if (way) track.turn(way);
        return !!way;
      },
    };
  },
};
