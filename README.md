# SIXFOLD

A webcam scanner you control with your hands. It scans you, maps your body, then goes deeper: X-ray, skeleton, brain, and real photographic cross-sections, all fitted to you live.

**Live:** https://ameer-sys.github.io/sixfold/

![The skeleton and brain layers](preview.jpg)

> The anatomy comes from published medical scans fitted to your body. It is not an image of your own insides, and it is not medical advice. The Section layer shows photographs of real donated human anatomy.

## Controls

| Do this | What happens |
|---|---|
| Pinch thumb and index finger on a button | Turns that view on. Pinch it again to go back |
| Pinch a panel's title bar and move | Moves the panel |
| Pinch the depth rail and move up | Goes deeper |
| Scroll up, or Up arrow | Goes deeper |
| Keys 1 to 6, 0, S, R | Six buttons, surface, scan again, record |
| Say "x-ray", "skeleton", "brain", "section", "deeper", "go back", "scan me" | Same, by voice (Chrome or Edge) |

A mouse works for everything too.

## How it works

- **Tracking:** four MediaPipe models run on your device: 478 face points, 33 body points, 21 points per hand, and a person mask.
- **X-ray:** a WebGL2 shader marches rays through a real CT volume and adds up absorption along each ray, the way a radiograph forms.
- **Skeleton and brain:** the same rays stop at the bone or brain surface, which is lit using the volume's gradient.
- **Hands and arms:** individual bone models are attached to your tracked joints.
- **Section:** a cutting plane moves through a colour volume built from photographed anatomy.
- **Numbers:** every value shown is measured from the video. Distance uses iris size. Pulse is estimated from small colour changes in the skin, and stays blank when the signal is weak.

No build step and no server code.

## Run it locally

```bash
git clone https://github.com/Ameer-sys/sixfold.git
cd sixfold
python -m http.server 8000
```

Open http://localhost:8000 in Chrome or Edge. The first version of this project, six elemental powers, is on the `v1-powers` branch.

## Privacy

Video never leaves your device. In Chrome, voice commands send audio to Google's speech service.

## Data credits

See [CREDITS.md](CREDITS.md).
