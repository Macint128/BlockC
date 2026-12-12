import test from 'node:test';
import assert from 'node:assert/strict';
import { isTrustedNavigation, normalizeDeploymentUrl, parseBridgeMessage, safeFilename, utf8Length } from '../src/security.ts';

const deployment = 'https://blockc.example.com/editor';

test('accepts a deployed HTTPS URL and strips fragment', () => {
  assert.equal(normalizeDeploymentUrl(' https://blockc.example.com/editor#secret '), deployment);
});
test('rejects unsafe schemes, credentials, localhost and IP targets', () => {
  for (const url of ['http://blockc.example.com', 'javascript:alert(1)', 'file:///test', 'https://user:pass@blockc.example.com', 'https://localhost', 'https://host.local', 'https://127.0.0.1', 'https://192.168.1.2', 'https://[::1]', 'https://server']) {
    assert.throws(() => normalizeDeploymentUrl(url), url);
  }
});
test('only exact HTTPS origin can navigate or send native messages', () => {
  assert.equal(isTrustedNavigation('https://blockc.example.com/project?id=1', deployment), true);
  for (const url of ['http://blockc.example.com', 'https://blockc.example.com.evil.test', 'https://other.example.com', 'https://blockc.example.com:444', 'data:text/html,hi', 'about:blank', 'file:///etc/passwd', 'https://x@blockc.example.com']) {
    assert.equal(isTrustedNavigation(url, deployment), false, url);
  }
});
test('exports are plain source, never executable messages', () => {
  assert.deepEqual(parseBridgeMessage(JSON.stringify({type: 'blockc:export', filename: '../../main.c', content: 'int main(void) { return 0; }'})), {
    type: 'blockc:export', filename: 'main.c', content: 'int main(void) { return 0; }',
  });
  assert.equal(parseBridgeMessage('{"type":"execute","content":"evil"}'), null);
  assert.equal(parseBridgeMessage('null'), null);
  assert.throws(() => parseBridgeMessage('{"type":"blockc:export","filename":"x.c","content":0}'));
  assert.throws(() => parseBridgeMessage('{broken'));
});
test('filenames cannot escape the temporary export directory', () => {
  assert.equal(safeFilename('..\\..\\run.js'), 'run.js');
  assert.equal(safeFilename(''), 'blockc-source.c');
  assert.equal(safeFilename('program.exe'), 'program.exe.txt');
  assert.equal(safeFilename('<script>.c'), '_script_.c');
});
test('UTF-8 byte limit counts Korean and astral Unicode correctly', () => {
  assert.equal(utf8Length('A가😀'), 8);
  assert.throws(() => parseBridgeMessage(JSON.stringify({ type: 'blockc:export', filename: 'big.c', content: '가'.repeat(349526) })));
});
test('status metadata is bounded and ignores non-string values', () => {
  assert.deepEqual(parseBridgeMessage(JSON.stringify({ type: 'blockc:status', status: 'ready', message: 'x'.repeat(300), content: 'ignored' })), {
    type: 'blockc:status', status: 'ready', message: 'x'.repeat(240),
  });
});
