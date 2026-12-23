// Being allowed to reach devices on the phone's networks: from Android 17 on,
// the user says so, once. Without it robots seem not to answer.

import { Linking, PermissionsAndroid, Platform } from 'react-native';

export interface NetworkAccess {
  granted(): Promise<boolean>;
  // Asks the user; where Android asks no more, opens the app's settings
  ask(): Promise<boolean>;
}

const PERMISSION = 'android.permission.ACCESS_LOCAL_NETWORK' as Parameters<typeof PermissionsAndroid.check>[0];

export const networkAccess: NetworkAccess = {
  granted: async () => Number(Platform.Version) < 37 || PermissionsAndroid.check(PERMISSION),
  async ask() {
    const answer = await PermissionsAndroid.request(PERMISSION);
    if (answer === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
      await Linking.openSettings();
    }
    return answer === PermissionsAndroid.RESULTS.GRANTED;
  },
};
