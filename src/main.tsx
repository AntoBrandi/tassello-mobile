// The app on a phone: with the native module.

import { useEffect, useState } from 'react';

import { App } from './App';
import { networkAccess } from './native/access';
import { connection, discovery, openDemo, openPanels, phoneName, scan, storage } from './native/robots';
import { RobotList } from './robots/robot_list';

export function Main() {
  const [list] = useState(() => new RobotList(connection, storage, phoneName()));
  useEffect(() => {
    void list.load();
  }, [list]);
  return <App list={list} discovery={discovery} access={networkAccess} scan={scan} openPanels={openPanels} openDemo={openDemo} />;
}
