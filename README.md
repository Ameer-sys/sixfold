# SIXFOLD

A webcam body scanner made of 875,000 particles. It finds you, rebuilds you as a hologram, and goes down to the bone: X-ray, skeleton, brain. You control it with your hands.

**Live:** https://ameer-sys.github.io/sixfold/

![One body as an X-ray and as a skeleton](preview.jpg)

> The skeleton and brain are reference anatomy fitted to your body. They are not an image of your own insides, and nothing here is medical advice.

## Controls

| Do this | What happens |
|---|---|
| Pinch thumb and index finger on a button | Turns that view on. Pinch again to go back |
| Pinch a panel's title bar and move | Moves the panel |
| Pinch the depth rail and raise your hand | Goes deeper |
| Scroll up, or Up arrow | Goes deeper |
| Keys 1 to 6, 0, S, R | Six buttons, camera, scan again, record |
| Say "hologram", "x-ray", "skeleton", "brain", "deeper", "go back", "scan me" | Same, by voice (Chrome or Edge) |

A mouse works for everything too.

## How it works

- **One connected body:** 725,000 bone particles share one rig. Particles in the neck and lower back follow two joints at once, so the spine bends instead of splitting.
- **Facing:** the torso turns in 3D from body tracking. When the tracker confuses left and right behind you, the app keeps the answer that motion allows.
- **X-ray:** particle density adds up along your line of sight, the way a radiograph forms.
- **Hologram:** a second particle field samples the live picture inside your outline.
- **Identify:** readings follow whatever is moving. It names body parts, gestures, direction, nearby objects and other people. Every value is measured from the video.
- **Pulse:** estimated from small colour changes in the skin. It stays blank when the signal is weak.

Built with React, Vite, raw WebGL2 shaders and MediaPipe. No server code.

## Run it locally

```bash
git clone https://github.com/Ameer-sys/sixfold.git
cd sixfold
npm install
npm run dev
```

## Privacy

Video is processed on your device. In Chrome, voice commands send audio to Google's speech service.

## Credits

See [CREDITS.md](CREDITS.md).
