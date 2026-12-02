# Move sound

`move.mp3` is one knock cut from "Chess Pieces Move (Close)" by JJTaynos:
https://freesound.org/people/JJTaynos/sounds/733927/

License: Creative Commons 0 (public domain). No attribution is required; it is credited here anyway.

Taken from the high-quality preview (48 kHz mono MP3), the knock at 35.685 s:
a 0.35 s cut starting 3 ms before the impact, high-passed at 80 Hz to remove room
rumble, faded out over the last 0.15 s, peak-normalised to −1 dBFS, and encoded
as 96 kbps mono MP3. The game varies its pitch and level slightly on every move.

# Called 「吃」 and 「将军」

`calls/capture.mp3` (「吃」) and `calls/check.mp3` (「将军」) are ours: generated with the
open text-to-speech model CosyVoice 2 (CosyVoice2-0.5B, Apache-2.0,
https://github.com/FunAudioLLM/CosyVoice) on its instruct mode, with the instruction
「像武侠片里的大侠一样，霸气十足地说」 and a voice prompt we made with Kokoro-82M
(Apache-2.0, voice `zm_052` of v1.1-zh). Like our other artwork, they are covered by the
project's license (AGPL-3.0-or-later). Lucian picked them by ear from a set of candidates
(B4 of the second round).

Each clip: silence trimmed at both ends, loudness-normalised (ffmpeg `loudnorm`,
I = −18 LUFS, TP = −2 dB), 24 kHz mono MP3 at 48 kbps. The game plays them through
Web Audio as the piece lands, never through the system voice, so they mix with the
player's music instead of pausing it.
