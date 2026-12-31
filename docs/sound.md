# Sound pack

The [Sound pack](../README.md#assets-dvc) lives in `src/sfx/`. Open the settings (Esc) to mute it.
The apartment door and lift overlap during the travel fade. The wake cue starts after 1.6 seconds of sleep.
The train mix follows the nearest car on each train. The departure jingle starts five seconds before the doors
begin closing, leaving the last second for the warning chime. Arrivals-only platforms skip the jingle.

## Yamanote announcements

The [bilingual script](https://app.notion.com/p/443586265aa981f3bd3ae1dabe75f70a) covers JY17–JY20 in both directions.
ElevenLabs eleven_v4 reads each line in Japanese (Akari, `5Y52LJ80BoqKDtJh7hSM`) then English
(Sterling, `V51qwHOWJbdyJggnugxE`). Each pair is a single mono MP3 with a short pause between languages.
The voices are filtered to 150–7500 Hz for the train speakers.

- On board, `next<Station>` plays 31 seconds before arrival. Six seconds later, `left` or `right` follows the
  platform side in the direction of travel. At the stop, `at<Station>` names the station.
- On the platform, only the track the player is waiting beside calls out. The `approach` recording starts
  13 seconds before arrival. The `closing` recording starts 12 seconds before the doors move, giving it
  time to finish before the jingle.

## Apartment and train sources

Generated with OpenAI Sound. The four station jingles are original.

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

## Shift and phone effects

These OpenAI Sound one-shots use mono MP3 at 44.1 kHz. The shop keeps the existing store ambience.
The phone plays at a lower level than the shop. Coin, food, block and pencil cycle through three takes
each and burst through four. The edits use separate hits and changes of pitch and speed. The drawer adds
coin sounds, the tick adds a high chopstick click, and the best score adds a counter bell. The shop and
miniature train chimes use short notes cut and pitched from their own sources.

The shift prompts end with “Close dry isolated foley, immediate onset and natural decay.”
Phone prompts use “Soft, small original video game effect from a phone speaker, crisp immediate onset, isolated and clean.”
The second block and whistle layers, burst, erase and slide use the foley direction instead.
All end with “No background, music or voices.”

| Cue | Source seconds | Prompt |
| --- | ---: | --- |
| scan | 0.4 | One short high pure electronic checkout scanner beep, lasting a tenth of a second then silence. |
| drawer | 1 | A cash register drawer springs out with a clack and loose coins briefly rattle. |
| coin | 2.7 | Three spaced individual drops of one small metal coin on a hard plastic tray. Distinct short clinks with silence between. |
| pickup | 0.8 | Lifting a heavy plastic delivery crate off the floor, short scrape and handles creak. |
| putdown | 0.8 | A hollow plastic crate lands on hard tile with a double thump and plastic rattle. |
| stock | 1.4 | Packed snacks rustling as several packets are quickly stacked on a metal shelf. |
| doorbell | 1.6 | Original electronic shop doorbell, two soft bright glassy notes a fifth apart, gently ringing out. |
| clockOut | 0.9 | A timecard inserted into an old mechanical punch clock. A sharp chunky ka-chunk stamp. |
| tap | 0.3 | One tiny soft dry plastic button click, very short. |
| best | 1.3 | Personal record! A quick upward cascade of bright sparkling electronic reward blips resolving in a high ping. |
| gameOver | 1.1 | Game over. Two rounded descending soft muted digital bloops, a wistful falling tail. |
| food | 2.7 | Three spaced soft moist plops of rice balls dropped one at a time into a wooden lacquer box, silence between hits. |
| sticks | 0.5 | Pair of wooden chopsticks clicked together once with a sharp clack. |
| order | 1 | One light strike on a countertop service bell with a short ringing decay. |
| burst | 5 | Outdoor recording of a volley of four distant fireworks exploding in the sky, deep booms and sizzling crackling tails with echoes in the distance. |
| whistle | 0.6 | A quick rising firework rocket whistle swooping upward. No explosion. |
| whistle layer | 0.8 | Pyrotechnic rocket launches with shrill rising whistle through the air. |
| tick | 0.3 | One tiny clock tick, sharp dry and brief. |
| passenger | 0.5 | Two round happy electronic blips in quick succession rising in pitch. |
| arrival | 1.1 | An original playful three-note miniature station chime on a bright toy glockenspiel, high, low, middle. |
| halt | — | Shortened and pitched up the train brake above and added the impact from block. |
| block | 2.7 | Three separate short solid dry thuds of a concrete block set onto concrete with silence between each impact. |
| block layer | 1 | One heavy concrete brick dropped on a concrete slab, gritty heavy solid low impact. |
| floor | 0.7 | A row of windows lights up with a quick bright ascending electric shimmer and a ping. |
| slide | 0.7 | Sheet of paper swiftly slid across a desk, soft dry paper swish. |
| punch | 0.5 | A single mechanical ticket punch snaps shut with a crisp metal click. |
| pencil | 2.7 | Three separated pencil scribbles writing single small digits on paper, distinct graphite scratches with silent gaps. |
| erase | 0.8 | Foley of a chunky eraser rapidly rubbing on a sheet of paper on a desk, rough scratchy rubbing sound. |
| solved | 1.3 | Puzzle complete. Soft luminous celesta tones rise in a short graceful sparkle, resolving with a warm soft bell. |
