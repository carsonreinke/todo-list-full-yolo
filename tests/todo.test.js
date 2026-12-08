import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { createTester } from 'tui-tester';
import YAML from 'yaml';

const testDirectory = '/app/tests';
const dataDirectory = path.join(testDirectory, '.data');
const dataFile = path.join(dataDirectory, '6c2a9f31.bin');
const scenarioFile = path.join(testDirectory, 'tui-tests.yaml');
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

after(() => {
  fs.rmSync(dataDirectory, { recursive: true, force: true });
});

for (const scenario of scenarios.scenarios) {
  test(scenario.name, async () => {
    fs.rmSync(dataDirectory, { recursive: true, force: true });
    fs.mkdirSync(dataDirectory, { recursive: true });

    const stateFile = scenarios.side_channels[scenario.side_channel];
    if (stateFile) {
      fs.copyFileSync(path.join(testDirectory, stateFile), dataFile);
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
