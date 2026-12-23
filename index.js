import { AppRegistry } from 'react-native';

import { name } from './app.json';

// Two engines run this bundle: the app's, and the one of the robot whose panels
// are shown (RobotEngine.kt), which has not the app's native module
AppRegistry.registerComponent(name, () => require('./src/main').Main);
AppRegistry.registerComponent('Panels', () => require('./src/panels/main').Panels);
