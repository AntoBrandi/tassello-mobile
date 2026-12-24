// The robot, as its code sees it: MobileHost (src/contract/mobile.ts), over
// what the engine has of it (RobotModule.kt)

import { MOBILE_CONTRACT, type MobileHost, type MobileSocketListener, type MobileTransfer } from '../contract/mobile';
import Robot from '../native/NativeRobot';

export function robotHost(robot: MobileHost['robot']): MobileHost {
  const listeners = new Map<number, MobileSocketListener>();
  let last = 0;
  Robot.onSocket(({ id, kind, data, code }) => {
    const listener = listeners.get(id);
    if (!listener) {
      return;
    }
    switch (kind) {
      case 'open':
        listener.opened();
        break;
      case 'text':
        listener.text(data);
        break;
      case 'frame':
        for (let frame = Robot.takeFrame(id); frame; frame = Robot.takeFrame(id)) {
          listener.bytes(frame);
        }
        break;
      case 'closed':
        listeners.delete(id);
        Robot.disconnect(id);
        listener.closed(code, data);
        break;
    }
  });
  const progresses = new Map<number, (bytes: number) => void>();
  Robot.onTransfer(({ id, bytes }) => progresses.get(id)?.(bytes));
  const transfer = <T>(progress: (bytes: number) => void, start: (id: number) => Promise<T>): MobileTransfer<T> => {
    const id = ++last;
    progresses.set(id, progress);
    return { result: start(id).finally(() => progresses.delete(id)), cancel: () => Robot.cancel(id) };
  };
  return {
    contract: MOBILE_CONTRACT,
    robot,
    request: (method, path, body) => Robot.request(method, path, body),
    async bytes(path) {
      const { status, file } = await Robot.bytes(path);
      return { status, body: Robot.takeFile(file) ?? new ArrayBuffer(0) };
    },
    save: (path, name, progress) => transfer(progress, (id) => Robot.save(id, path, name)),
    saveText: (text, name) => Robot.saveText(text, name),
    pick: async () => [...(await Robot.pick())],
    readText: (file) => Robot.readText(file.id),
    upload: (file, path, progress) => transfer(progress, (id) => Robot.upload(id, file.id, path)),
    random: (size) => Robot.random(size),
    kept: (key) => Robot.kept(key),
    keep: (key, text) => Robot.keep(key, text),
    copy: (text) => Robot.copy(text),
    paste: () => Robot.paste(),
    open(path, listener) {
      const id = ++last;
      listeners.set(id, listener);
      Robot.connect(id, path);
      return {
        send: (text) => Robot.send(id, text),
        close() {
          listeners.delete(id);
          Robot.disconnect(id);
        },
      };
    },
    openUrl: (url) => Robot.openUrl(url),
    close: () => Robot.close(),
    // Once it is on the screen
    drawn: () => requestAnimationFrame(() => requestAnimationFrame(() => Robot.drawn())),
  };
}
