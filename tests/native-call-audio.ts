import assert from 'node:assert/strict';
import { prepareCallAudio } from '../src/services/nativeCallAudio.ts';

const outcome: string[] = [];
let unlock!: () => void;
const call = prepareCallAudio(
  async () => { await new Promise<void>(resolve => { unlock = resolve; }); outcome.push('start'); },
  async () => { outcome.push('stop'); },
  10,
);
await call.ready;
assert.equal(outcome.length, 0);
call.stop();
call.stop();
unlock();
await new Promise<void>(resolve => setImmediate(resolve));
assert.deepEqual(outcome, ['start', 'stop']);
const failed = prepareCallAudio(() => Promise.reject(Error('bridge unavailable')), async () => {outcome.push('cleanup');});
await failed.ready;
failed.stop();
await new Promise<void>(resolve => setImmediate(resolve));
assert.deepEqual(outcome, ['start','stop','cleanup']);
console.log('PASS: delayed/rejected native audio setup does not block capture or leak call routing');
