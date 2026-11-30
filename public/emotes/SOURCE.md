# Emotes

The twelve pictures are Microsoft's Fluent Emoji, 3D style, from
https://github.com/microsoft/fluentui-emoji (`assets/<name>/3D/*_3d.png`, the default skin tone
where there is a choice).

License: MIT, Copyright (c) Microsoft Corporation. The full text is in `LICENSE-fluentui-emoji.txt`
in this directory.

Each was scaled from 256 to 128 px (Lanczos) and saved as lossy WebP at quality 85 with ffmpeg:
`ffmpeg -i in.png -vf scale=128:128:flags=lanczos -c:v libwebp -quality 85 out.webp`.

| File | Fluent Emoji |
|---|---|
| smile.webp | Grinning squinting face |
| thumbs.webp | Thumbs up |
| think.webp | Thinking face |
| sweat.webp | Grinning face with sweat |
| shock.webp | Face screaming in fear |
| cry.webp | Loudly crying face |
| angry.webp | Pouting face |
| cool.webp | Smiling face with sunglasses |
| clap.webp | Clapping hands |
| rose.webp | Rose |
| sleep.webp | Sleeping face |
| tea.webp | Teacup without handle |
