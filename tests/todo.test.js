import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createTester } from 'tui-tester';
import YAML from 'yaml';

const testDirectory = '/app/tests';
const dataDirectory = path.join(testDirectory, '.data');
const dataFile = path.join(dataDirectory, '6c2a9f31.bin');
const defaultStateFile = path.join(testDirectory, '.default-state.bin');
const scenarioFile = path.join(testDirectory, 'fixtures', '7d3a91c2.yaml');
const scenarios = YAML.parse(fs.readFileSync(scenarioFile, 'utf8'));

function appCommand(storeFile = dataFile) {
  return `stty raw -echo opost onlcr; java -Dtodo.data=${storeFile} -cp /app TodoApp`;
}

async function startApp(storeFile = dataFile) {
  const tester = new createTester(appCommand(storeFile), { cols: 100, rows: 30 });
  await tester.start();
  await tester.waitForText('📝 TODO LIST');
  return tester;
}

async function sendActions(tester, actions) {
  for (const action of actions ?? []) {
    if (Object.hasOwn(action, 'key')) {
      await tester.sendKey(action.key === 'Space' ? 'space' : action.key);
    } else if (Object.hasOwn(action, 'text')) {
      await tester.sendText(action.text);
    } else {
      assert.fail(`Unknown YAML keyboard action: ${JSON.stringify(action)}`);
    }
  }
}

async function totalOutput(tester) {
  const lines = (await tester.getScreenText()).split('\n');
  while (lines.length && lines.at(-1).trim() === '') lines.pop();
  return lines.join('\n');
}

async function waitForTotalOutput(tester, expected) {
  const deadline = Date.now() + 5000;
  let actual = await totalOutput(tester);
  while (actual !== expected && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    actual = await totalOutput(tester);
  }
  return actual;
}

async function buildSideChannelStates() {
  fs.rmSync(dataDirectory, { recursive: true, force: true });
  fs.mkdirSync(dataDirectory, { recursive: true });
  fs.rmSync(defaultStateFile, { force: true });

  const defaultState = scenarios.side_channels.default;
  let tester = await startApp(defaultStateFile);
  try {
    await sendActions(tester, defaultState.actions);
    await tester.waitForText('Refactor ANSI color helper');
  } finally {
    await tester.stop();
  }

  assert.ok(fs.existsSync(defaultStateFile), 'default side-channel actions should create a binary task store');
  fs.rmSync(dataDirectory, { recursive: true, force: true });
  fs.mkdirSync(dataDirectory, { recursive: true });
}

before(buildSideChannelStates);
after(() => {
  fs.rmSync(dataDirectory, { recursive: true, force: true });
  fs.rmSync(defaultStateFile, { force: true });
});

for (const scenario of scenarios.scenarios) {
  test(scenario.name, async () => {
    fs.rmSync(dataDirectory, { recursive: true, force: true });
    fs.mkdirSync(dataDirectory, { recursive: true });

    if (scenario.side_channel === 'default') {
      fs.copyFileSync(defaultStateFile, dataFile);
    } else if (scenario.side_channel === 'legacy') {
      fs.copyFileSync(path.join(testDirectory, 'fixtures', '4f8b2d61.bin'), dataFile);
    } else {
      assert.equal(scenario.side_channel, 'empty', `Unknown side channel: ${scenario.side_channel}`);
    }

    let tester = await startApp();
    try {
      await sendActions(tester, scenario.actions);
      if (scenario.restart) {
        await tester.stop();
        tester = await startApp();
      }

      const actual = await waitForTotalOutput(tester, scenario.assert);
      assert.equal(actual, scenario.assert);
    } finally {
      await tester.stop();
    }
  });
}
