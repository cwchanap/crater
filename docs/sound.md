# Apartment and Yamanote audio

The [Sound pack](../README.md#assets-dvc) lives in `src/sfx/`. Open Places to mute it.
The apartment door and lift overlap during the travel fade. The wake cue starts after 1.6 seconds of sleep.
The train mix follows the nearest car on each train. The departure jingle starts five seconds before the doors
begin closing, leaving the last second for the warning chime. Arrivals-only platforms skip the jingle.

## Sources

Generated with OpenAI Sound. The four station jingles are original. No voice recordings are included.
The announcement scripts depend on CRATER-3.

The table gives each source prompt and duration. Each effect ends with “Close, isolated game sound effect, immediate onset, natural decay. No speech or music.”
For the four loops, the ending is “Seamless ambience loop with constant level, matching texture at both ends, no fade. No speech or music.”
The jingles use the complete prompts shown.

| MP3 | Source seconds | Prompt |
| --- | ---: | --- |
| lift | 1.6 | A prominent clear single high metallic elevator ding ringing over an electric motor rumble. |
| enter | 0.9 | Apartment door latch turns and a heavy door swings open with a muted hinge. |
| exit | 0.9 | Heavy apartment door swings shut with a cushioned thud and a latch click. |
| stamp | 0.6 | A single decisive rubber contract stamp pressed hard onto paper on a wooden desk. |
| bed | 1.3 | Soft cotton duvet rustles and a mattress compresses as someone lies down. |
| morning | 2 | Loud distinctive pair of little songbird tweets, close garden sparrow chirping brightly. |
| evening | 1.6 | Gentle glass wind chime tinkles twice on a quiet evening breeze. |
| dayRoom | 12 | Steady quiet daytime Tokyo apartment room tone, very muffled distant city traffic through closed glass, soft air vent hum. |
| nightRoom | 12 | Still night in a Tokyo apartment, faint refrigerator hum and far off muted road wash through closed window. |
| chime | 1.1 | A commuter train door warning, clear electronic two-tone ding dong. |
| open | 1.4 | Pneumatic sliding train doors opening with a little hiss, slide and stop. |
| close | 1.4 | Sliding train doors closing with a quick electric slide and rubber seals thumping together. |
| gate | 0.7 | Loud electronic scanner confirmation beep. One pure high digital blip. |
| car | 12 | Riding inside a moving electric commuter train, rhythmic soft wheel clacks, low rolling rumble and gentle steady traction whine. |
| pass | 8 | Continuous loud and fast rolling steel train wheels clacking in rhythm over rail joints, whooshing air at a steady level. |
| brake | 3 | Sharp metallic squealing train brakes coming to a halt with a pneumatic hiss. |
| depart | 4 | Electric commuter train pulls away from rest, rising inverter whine into a rolling rumble. |
| Shinjuku | 4 | Original four second Japanese train platform departure jingle. Bright ascending glass mallet arpeggio with a warm resolved ending. Solo instrumental only, clean isolated sound, no ambience, drums or speech. Finish with a short decay. |
| Yoyogi | 4 | Original four second Japanese train platform departure jingle. A gentle descending pentatonic phrase on soft electric piano. Solo instrumental only, clean isolated sound, no ambience, drums or speech. Finish with a short decay. |
| Harajuku | 4 | Original four second Japanese train platform departure jingle. Playful syncopated marimba motif, high then low. Solo instrumental only, clean isolated sound, no ambience, drums or speech. Finish with a short decay. |
| Shibuya | 4 | Original four second Japanese train platform departure jingle. Dreamy bell synth rising in a lilting waltz pulse. Solo instrumental only, clean isolated sound, no ambience, drums or speech. Finish with a short decay. |

Mix to mono and level before MP3 encoding at 44.1 kHz. The lift uses the first second.
For the passing train, discard the first three seconds of approach. Crossfade the last 1.3 seconds
of each loop with its beginning using equal power, then start playback after the overlapped head.
