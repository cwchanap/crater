// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import type { Player } from '../src/player';
import { Sound } from '../src/sound';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('alternates steps as the legs swing, keeping quiet in the air and on a bike', () => {
  const sound = new Sound();
  const play = vi.spyOn(sound, 'play');
  const player = { speed: 3, footfall: 1, ride: null, hop: 0, sheet: null } as Player;
  sound.update(player, false);
  sound.update(player, false);
  Object.assign(player, { footfall: 2 });
  sound.update(player, false);
  Object.assign(player, { footfall: 3, hop: 0.4 });
  sound.update(player, false);
  Object.assign(player, { footfall: 4, hop: 0 });
  sound.update(player, false);
  Object.assign(player, { footfall: 5, ride: {} });
  sound.update(player, false);
  expect(play.mock.calls.map(([name]) => name)).toEqual(['step1', 'step2', 'land']);
});

it('honours a saved mute before loading files and keeps the same loops across mute and tab changes', async () => {
  document.body.innerHTML = '<button id="sound"><span id="sound-state"></span></button>';
  const button = document.querySelector('button')!;
  localStorage.setItem('crater.sound', 'off');
  const start = vi.fn();
  const suspend = vi.fn();
  const resume = vi.fn(async () => {});
  const param = () => ({ value: 0, setTargetAtTime: vi.fn() });
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running';
      currentTime = 0;
      resume = resume;
      suspend = suspend;
      decodeAudioData = async () => ({});
      createBufferSource = () => ({ connect: (to: GainNode) => to, start, context: this, playbackRate: param() });
      createGain = () => ({ gain: param(), connect: vi.fn() });
    },
  );
  const fetch = vi.fn(async () => new Response());
  vi.stubGlobal('fetch', fetch);
  const names = ['street', 'station', 'store', 'bike', 'click', 'basket'];
  const sound = new Sound(Object.fromEntries(names.map((name) => [`./sfx/${name}.mp3`, name])));
  sound.start();
  expect(button.textContent).toBe('Off');
  expect(fetch).not.toHaveBeenCalled();
  button.click();
  await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(5));
  expect(localStorage.getItem('crater.sound')).toBe('on');
  sound.update({ speed: 9, ride: {}, hop: 0, footfall: 0, sheet: null } as Player, false);
  sound.play('basket');
  expect(start).toHaveBeenCalledTimes(6);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(suspend).toHaveBeenCalledOnce();
  hidden.mockRestore();
  document.dispatchEvent(new Event('visibilitychange'));
  expect(resume).toHaveBeenCalledTimes(2);
  button.click();
  sound.click();
  sound.play('basket');
  expect(start).toHaveBeenCalledTimes(6);
  expect(localStorage.getItem('crater.sound')).toBe('off');
});
