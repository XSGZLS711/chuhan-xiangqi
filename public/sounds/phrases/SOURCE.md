# Quick-phrase voices

The friend room reads each quick phrase aloud (`lib/quick-chat.ts`, `phraseSound`):
`zh-<id>.mp3` in Chinese, `en-<id>.mp3` in English. Vietnamese has no voice yet.

We generated them ourselves with the open text-to-speech model Kokoro-82M v1.0
(Apache-2.0, https://github.com/hexgrad/kokoro), run through kokoro-onnx 0.6.1
(MIT, https://github.com/thewh1teagle/kokoro-onnx) with its int8 model, and the
Chinese text turned into phonemes by misaki 0.7.4 (Apache-2.0,
https://github.com/hexgrad/misaki). Voices: `zm_yunjian` for Chinese, `am_michael`
for English, at speed 1.0. Like our other artwork, the clips are covered by the
project's license (AGPL-3.0-or-later).

Each clip: silence trimmed at both ends, loudness-normalised (ffmpeg `loudnorm`,
I = −18 LUFS, TP = −2 dB), 24 kHz mono MP3 at 32 kbps. The text is the phrase
as written in `lib/locales/zh.ts` and `lib/locales/en.ts`; change a phrase there
and its clip has to be made again.
