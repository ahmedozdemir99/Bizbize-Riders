import { isRidersAndroid, ridersAndroid } from './androidPush';

type AudioPlugin = {
  startCallAudio(options: { key: string; video: boolean }): Promise<void>;
  stopCallAudio(options: { key: string }): Promise<void>;
};
const nativeAudio = ridersAndroid as typeof ridersAndroid & AudioPlugin;

export function beginNativeCallAudio(video: boolean) {
  if (!isRidersAndroid()) return { ready: Promise.resolve(), stop() {} };
  const key = globalThis.crypto.randomUUID();
  const start = () => nativeAudio.startCallAudio({ key, video });
  const stop = () => nativeAudio.stopCallAudio({ key });
  return prepareCallAudio(start, stop);
}

// The media setup can fall back to Android's default route if the native
// bridge is slow or unavailable. A late start still gets cleaned up by stop().
export function prepareCallAudio(
  start: () => Promise<unknown>,
  stop: () => Promise<unknown>,
  waitMs = 400,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const started = Promise.resolve().then(start).catch(() => {});
  const ready = Promise.race([
    started,
    new Promise<void>(resolve => { timer = setTimeout(resolve, waitMs); }),
  ]).finally(() => clearTimeout(timer));
  let released = false;
  return { ready, stop() {
    if (released) return;
    released = true;
    void started.then(stop).catch(() => {});
  } };
}
