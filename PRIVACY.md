# Privacy policy of Tassello for Android

*In force from 24 December 2026.*

The app shows the panels of robots that run [Tassello](https://github.com/AntoBrandi/tassello). It
connects to the robots you add, directly. **Its developer receives nothing**: there is no account, no
server of ours, no advertising, no analytics and no crash reports.

## What it keeps, on your phone only

- The robots you add: their names, their addresses, the username you signed in with, and when each last
  answered.
- For each, the key the robot gave your phone when you signed in, encrypted with a key of Android's
  Keystore that does not leave the phone. Your password is not kept.
- What a robot's panels remember between visits, such as a filter, and a copy of the code that draws
  them.

They are not in the phone's backups. Removing a robot from the app deletes what the app keeps of it,
and uninstalling the app deletes everything.

## What it sends, and to whom

- **To a robot you add**, and to no other: your username and password, or the code you scanned, once, to
  sign in; your phone's name, by which the robot lists it so that you can remove it there; then what you
  do in its panels. What a robot does with it is up to whoever runs the robot.
- **On your network**, the app looks for robots that announce themselves (mDNS), while its list is on the
  screen.

A robot reached by an address without `https://` is not encrypted: others on the same network could read
what is sent. The app says so before you sign in.

## Permissions

- **Devices on your local network** (Android 17 and later): to find robots and connect to them.
- **Camera**, only if you scan a robot's code: pictures are read on the phone, and neither kept nor sent.

A file leaves a robot for your phone, or your phone for a robot, only when you choose it.

## Children

The app is a tool for people who work with robots, and is not directed at children.

## Changes and questions

Changes to this policy are in [its history](https://github.com/AntoBrandi/tassello-mobile/commits/main/PRIVACY.md).
Ask at <https://github.com/AntoBrandi/tassello-mobile/issues>.
