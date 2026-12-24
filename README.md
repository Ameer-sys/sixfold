# SIXFOLD

One person, six powers. A webcam app where you switch between superpowers with your voice and your hands. Say "ignite" and you catch fire. The louder you get, the hotter it burns.

**Live:** https://ameer-sys.github.io/sixfold/

![Six powers: Ember, Volt, Tide, Geode, Aurora and Eclipse](preview.jpg)

> **Flashing light warning:** this app flashes, and Volt flashes the most.

## Powers

| Power | Say | Hold for 0.8 s | Key |
|---|---|---|---|
| Ember | "ignite" | 1 finger | 1 |
| Volt | "thunder" | 2 fingers | 2 |
| Tide | "flood" | 3 fingers | 3 |
| Geode | "harden" | 4 fingers, thumb tucked | 4 |
| Aurora | "fly" | both palms open, arms wide | 5 |
| Eclipse | "eclipse" | both palms open, above your head | 6 |
| Burst | "unleash" | fist, then open your hand | Space |
| Power down | "power down" | two fists together | 0 |

Press R to record a clip with sound.

Voice commands need Chrome or Edge. Brave blocks the speech service, but gestures and keys still work there.

## How it works

- **Tracking:** MediaPipe finds up to two hands and separates you from the background, on your device.
- **Fire:** a WebGL2 shader simulation carries heat upward from your outline and hands.
- **Rendering:** each power is a shader that relights the room and draws effects in front of or behind you.
- **Voice:** the Web Speech API listens for trigger words. Microphone volume sets the intensity.
- **Sound:** every effect is synthesized with Web Audio.

It is one HTML file with no build step.

## Run it locally

```bash
git clone https://github.com/Ameer-sys/sixfold.git
cd sixfold
python -m http.server 8000
```

Open http://localhost:8000 in Chrome or Edge. To change the voice words, edit the `POWERS` list in `index.html`.

## Privacy

Video is processed on your device. In Chrome, voice commands use the browser's speech service, which sends audio to Google.
