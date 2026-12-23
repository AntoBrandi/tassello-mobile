# Tassello for Android

The robots around, how they are, and their [Tassello](https://github.com/AntoBrandi/tassello)
panels, drawn natively. The app connects to each robot directly, and holds none of its widgets:
each robot serves its own.

**In the making.** What there is: the list of robots, with how each is; adding one, found on the
phone's network, by its address, or by the code on its page; and their panels, with the widgets
their Tassello draws on phones, its plugins' too.

What a robot does for the app is in Tassello's `docs/mobile.md`.

## How it is made

| | |
|---|---|
| `src/contract/mobile.ts` | What the app and the robots agree on: a copy of Tassello's `src/shared/mobile.ts` |
| `src/robots/` | The phone's robots: kept, added, asked how they are. No React in it |
| `src/screens/`, `src/App.tsx` | What is on the screen |
| `src/native/connection.ts` | How robots are reached: the rules the Android side follows, which alone holds the keys |
| `src/native/NativeTassello.ts` | The Android side's interface, from which React Native generates its own |
| `android/app/src/main/java/` | The Android side: `RobotClient` (reaching robots, certificates, proofs), `KeyVault` (their keys, encrypted by the phone's Keystore), `RobotSockets` (through the network a robot is on), `Discovery` (mDNS), `ScanActivity` (a robot's code) |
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

Building the app takes JDK 17 (`JAVA_HOME`) and the Android SDK (`ANDROID_HOME`): platform 37,
build tools 37.0.0, NDK 28.2.13676358, CMake 3.22.1. It is for Android 10 and later.

```bash
cd android
./gradlew :app:testDebugUnitTest      # the Android side's tests
./gradlew :app:assembleRelease        # app/build/outputs/apk/release/app-release.apk
adb install -r app/build/outputs/apk/release/app-release.apk
```

`-PreactNativeArchitectures=arm64-v8a` builds for today's phones only, `x86_64` for the emulator:
sooner, and smaller. From the emulator, the computer is at `10.0.2.2`; it does not hear the robots
announced on the computer's network. The release build is signed with the public debug key: for
trying it, not for giving it out.

## Licence

[Apache-2.0](LICENSE)
