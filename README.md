# Tassello for Android

The robots around, how they are, and their [Tassello](https://github.com/AntoBrandi/tassello)
panels, drawn natively. The app connects to each robot directly, and holds none of its widgets:
each robot serves its own.

**In the making.** What there is: the list of robots, and signing in on them, with tests. Not yet:
the Android side (what reaches the robots, keeps their keys and finds them on the network), so the
app does not run on a phone; scanning a robot's code with the camera; the panels.

What a robot does for the app is in Tassello's `docs/mobile.md`.

## How it is made

| | |
|---|---|
| `src/contract/mobile.ts` | What the app and the robots agree on: a copy of Tassello's `src/shared/mobile.ts` |
| `src/robots/` | The phone's robots: kept, added, asked how they are. No React in it |
| `src/screens/`, `src/App.tsx` | What is on the screen |
| `src/native/connection.ts` | How robots are reached: the rules the Android side follows, which alone holds the keys |
| `src/native/NativeTassello.ts` | The Android side's interface, from which React Native generates its own |
| `test/` | The same rules on Node, against a real Tassello |

## Working on it

```bash
npm install
npm test                  # the app's own tests
npm run typecheck && npm run lint
npm run test:robot        # against real robots, over HTTP and HTTPS: with ROS 2 sourced
npm run sync-contract     # after a change to Tassello's src/shared/mobile.ts
```

The last two take Tassello from `../tassello`, or from the folder in `TASSELLO`.

Building the app takes JDK 17 and the Android SDK (platform 37). It is for Android 10 and later.

## Licence

[Apache-2.0](LICENSE)
