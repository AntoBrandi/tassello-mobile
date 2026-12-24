# Releasing the app

A version tag builds the app on GitHub, signed, and drafts a release with it. Google Play gets the
bundle of the same build.

## Once: the key

Android installs an update only if it is signed with the key of what is installed. The same key signs
the app on GitHub and on Google Play, so a phone takes its updates from either. **Whoever loses it can
update neither; whoever has it can sign as you**: keep a copy off the computer, and its password
elsewhere.

```bash
keytool -genkeypair -keystore tassello.keystore -storetype PKCS12 -alias tassello \
  -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 tassello.keystore      # the ANDROID_KEYSTORE secret
```

On GitHub, Settings, Environments, make **release**, allow only tags `v*` to use it, and give it three
secrets: `ANDROID_KEYSTORE`, `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS` (`tassello`).

To build a signed app on a computer, the same in the environment: `TASSELLO_KEYSTORE` (the file),
`TASSELLO_KEYSTORE_PASSWORD`, `TASSELLO_KEY_ALIAS`.

## Each version

1. In `package.json`, the `version`, and in its `config`, `tassello`: the released Tassello
   (`v2.1.0`) whose panels the demo robot shows. `npm run sync-contract -- --check` against it.
2. `fastlane/metadata/android/en-US/changelogs/<code>.txt`, at most 500 characters: Android's code for
   1.2.3 is `1002003`.
3. Commit, then `git tag v1.2.3 && git push origin v1.2.3`.
4. Install the APK of the draft release on a phone, over the version before. Then publish the release.
5. Give Google Play the `google-play` file of the workflow's run (`app-release.aab`).

## Once: Google Play

The listing's texts and pictures are in `fastlane/metadata/android/en-US`. What the forms ask:

| | |
|---|---|
| App signing | **Use your own key** (from a Java keystore), before the first upload: Google's own would make the two channels' apps strangers to each other |
| Category | Tools |
| Privacy policy | `https://github.com/AntoBrandi/tassello-mobile/blob/main/PRIVACY.md` |
| App access | All of it without signing in: **Try a demo robot**, on the first screen. Say so to the reviewers: a robot of their own they do not have |
| Ads | None |
| Content rating | A utility; no content of others, nothing sold |
| Target audience | 18 and over |
| Data safety | See below |
| Permissions | Camera: to scan a robot's code. Local network: to find robots and connect to them |

**Data safety.** Nothing reaches the developer or a third party. What a user types goes to the robot they
added, which they or their company run, as with a client for any self-hosted server. On that ground the
answer is that no data is collected or shared. The form is the developer's own declaration: read
Google's definitions before giving it.

A personal account made after 13 November 2023 first runs a **closed test**: at least 12 testers, opted
in for 14 days in a row, then asks for production. Google asks what the testers did and said: keep note
of it.

Android asks for a **verified developer** for apps from outside Google Play as well: the account that
verifies its identity there registers `io.github.antobrandi.tassello` with this key.
