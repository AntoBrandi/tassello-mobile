# Tassello for Android

The robots around, how they are, and their [Tassello](https://github.com/AntoBrandi/tassello)
panels, drawn natively. The app connects to each robot directly, and holds none of its widgets:
each robot serves its own.

## Getting it

Download the `.apk` of the [latest release](https://github.com/AntoBrandi/tassello-mobile/releases/latest)
on the phone and open it: Android asks to allow the browser to install apps. It is for Android 10 and
later, and for robots with Tassello 2.1.0 or later.

- **Add a robot**: found on the phone's network, by its address, or by the code on its page (the
  account menu, **Phones…**), which signs in too.
- **Its panels** are there as on its page, with Tassello's widgets, and those of plugins that have
  them for phones.
- **Without a robot**, *Try a demo robot* shows a simulated one, which the app holds.

What a robot does for the app is in Tassello's `docs/mobile.md`.

## Known limits

- **Large Collada models hold a panel up** while the Robot Viewer opens. A robot's `.dae` files are
  read in one go, and nothing else runs meanwhile, a joystick on the same panel included: 2.4 s on the
  emulator for the RealSense D435's, of 15.8 MB. Binary STL files are read a little at a time: prefer
  them, or lighter models. To do: have the robot convert these files to a lighter format.

## How it is made

| | |
|---|---|
| `src/contract/mobile.ts` | What the app and the robots agree on: a copy of Tassello's `src/shared/mobile.ts` |
| `src/robots/` | The phone's robots: kept, added, asked how they are. No React in it |
| `src/screens/`, `src/App.tsx` | What is on the screen |
| `src/native/connection.ts` | How robots are reached: the rules the Android side follows, which alone holds the keys |
| `src/native/NativeTassello.ts` | The Android side's interface, from which React Native generates its own |
| `android/app/src/main/java/` | The Android side: `RobotClient` (reaching robots, certificates, proofs), `KeyVault` (their keys, encrypted by the phone's Keystore), `RobotSockets` (through the network a robot is on), `Discovery` (mDNS), `ScanActivity` (a robot's code) |
| `scripts/demo.mjs` | Puts the demo robot in the app: Tassello's own panels, and a robot made up for them |
| `test/` | The same rules on Node, against a real Tassello |

## Working on it

```bash
npm install
npm test                  # the app's own tests
npm run typecheck && npm run lint
npm run test:robot        # against real robots, over HTTP and HTTPS: with ROS 2 sourced
npm run sync-contract     # after a change to Tassello's src/shared/mobile.ts
npm run demo              # puts the demo robot in the app, before building it
```

The last three take Tassello from `../tassello`, or from the folder in `TASSELLO`: built, with
`npm run build:node` for the robots and `npm run build:mobile` for the demo. An app built without
the demo does not offer it.

Building the app takes JDK 17 (`JAVA_HOME`) and the Android SDK (`ANDROID_HOME`): platform 37,
build tools 37.0.0, NDK 28.2.13676358, CMake 3.22.1. It is for Android 10 and later.

```bash
cd android
./gradlew :app:testDebugUnitTest      # the Android side's tests
./gradlew :app:assembleRelease        # app/build/outputs/apk/release/app-release.apk
adb install -r app/build/outputs/apk/release/app-release.apk
```

`-PreactNativeArchitectures=arm64-v8a` builds for today's phones only, `x86_64` for the emulator:
sooner, and smaller. `package.json`'s version is the app's, and its `config.tassello` the Tassello that the
workflows on GitHub build the demo robot of. From the emulator, the computer is at `10.0.2.2`; it does not hear the robots
announced on the computer's network. The release build is signed with the public debug key, for
trying it, unless it is given another: [docs/release.md](docs/release.md) says how versions are made.

## Privacy

The app talks to your robots and to nobody else: [PRIVACY.md](PRIVACY.md).

## Licence

[Apache-2.0](LICENSE)
