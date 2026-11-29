import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { createTester } from 'tui-tester';

const dataDirectory = '/app/tests/.data';
const dataFile = `${dataDirectory}/6c2a9f31.bin`;
const appCommand = `stty raw -echo opost onlcr; java -Dtodo.data=${dataFile} -cp /app TodoApp`;

async function startApp({ resetStore = true } = {}) {
  if (resetStore) {
    fs.rmSync(dataDirectory, { recursive: true, force: true });
    fs.mkdirSync(dataDirectory, { recursive: true });
  }

  const tester = new createTester(appCommand, { cols: 100, rows: 30 });
  await tester.start();
  await tester.waitForText('📝 TODO LIST');
  return tester;
}

async function withApp(run) {
  const tester = await startApp();
  try {
    await run(tester);
  } finally {
    await tester.stop();
  }
}

async function enter(tester, text) {
  await tester.sendText(text);
  await tester.sendKey('Enter');
}

async function key(tester, value) {
  await tester.sendKey(value === 'Space' ? 'space' : value);
}

test('renders an empty list with zero counts', async () => {
  await withApp(async (tester) => {
    await tester.waitForText('[All]');
    await tester.waitForText('(no tasks yet)');
    await tester.waitForText('0 pending • 0 completed');
    await tester.waitForText('Space: Toggle');
    const emptyRow = (await tester.getScreenText()).split('\n').find((line) => line.includes('(no tasks yet)'));
    assert.equal(emptyRow.length, 60);
    assert.equal(emptyRow.at(-1), '│');
    const summaryRow = (await tester.getScreenText()).split('\n').find((line) => line.includes('0 pending • 0 completed'));
    assert.equal(summaryRow.length, 60);
    assert.equal(summaryRow.at(-1), '│');
  });
});

test('opens and closes the keyboard help menu', async () => {
  await withApp(async (tester) => {
    await key(tester, '?');
    await tester.waitForText('KEYBOARD SHORTCUTS');
    await tester.waitForText('Press ? or Esc to return to list');
    const helpRows = (await tester.getScreenText()).split('\n').filter((line) => line.includes('│'));
    assert.ok(helpRows.length >= 7);
    assert.ok(helpRows.every((line) => Array.from(line).length === 60 && line.at(-1) === '│'), JSON.stringify(helpRows));

    await tester.sendKey('Escape');
    await tester.waitForText('📝 TODO LIST');
    await tester.waitForText('?: Help');
  });
});

test('shows the inline task and input tips in a compact framed mode', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await enter(tester, 'Existing task');
    await key(tester, 'a');
    await tester.sendText('Prepare release notes for v1.2');
    await tester.waitForText('Prepare release notes for v1.2');
    await tester.waitForText('Enter: Save • Esc: Cancel');
    const lines = (await tester.getScreenText()).split('\n');
    const inputIndex = lines.findIndex((line) => line.includes('New task: Prepare release notes for v1.2'));
    assert.ok(inputIndex > 0, JSON.stringify(lines));
    assert.match(lines[inputIndex - 1], /Existing task/);
    assert.equal(lines[inputIndex + 1].includes('Enter: Save • Esc: Cancel'), true);
    assert.match(lines[inputIndex + 2], /^└─+┘$/);
    assert.doesNotMatch(lines.join('\n'), /pending • .*completed/);
    for (const row of lines.slice(inputIndex, inputIndex + 2)) {
      assert.equal(Array.from(row).length, 60);
      assert.equal(row.at(-1), '│');
    }
  });
});

test('adds a task with pending status and medium priority', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await tester.waitForText('New task:');
    await enter(tester, 'Write release notes');
    await tester.waitForText('> [ ] [MED] Write release notes');
    await tester.waitForText('1 pending • 0 completed');
    const taskRow = (await tester.getScreenText()).split('\n').find((line) => line.includes('Write release notes'));
    assert.equal(taskRow.length, 60);
    assert.equal(taskRow.at(-1), '│');
  });
});

test('removes the last typed character when adding a task', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await tester.waitForText('New task:');
    await tester.sendText('Write releasx');
    await tester.sendKey('Backspace');
    await tester.sendText('e notes');
    await tester.sendKey('Enter');
    await tester.waitForText('> [ ] [MED] Write release notes');
  });
});

test('adds a task with the n shortcut', async () => {
  await withApp(async (tester) => {
    await key(tester, 'n');
    await tester.waitForText('New task:');
    await enter(tester, 'Prepare demo');
    await tester.waitForText('> [ ] [MED] Prepare demo');
  });
});

test('toggles completion with Space and Enter and updates counts', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await enter(tester, 'Review pull request');

    await key(tester, 'Space');
    await tester.waitForText('> [x] [MED] Review pull request');
    await tester.waitForText('0 pending • 1 completed');

    await tester.sendKey('Enter');
    await tester.waitForText('> [ ] [MED] Review pull request');
    await tester.waitForText('1 pending • 0 completed');
  });
});

test('edits the selected task title', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await enter(tester, 'Old title');
    await key(tester, 'e');
    await tester.waitForText('Edit task: Old title');
    await enter(tester, ' revised');
    await tester.waitForText('> [ ] [MED] Old title revised');
  });
});

test('edits a prefilled title at the arrow-key cursor position', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await enter(tester, 'Old title');
    await key(tester, 'e');
    await tester.waitForText('Edit task: Old title');

    await tester.sendKey('Home');
    await tester.sendKey('Right');
    await tester.sendKey('Right');
    await tester.sendKey('Right');
    await tester.sendText(' new');
    await tester.sendKey('Left');
    await tester.sendKey('Right');
    await tester.sendKey('Up');
    await tester.sendKey('Down');
    await tester.sendKey('Enter');
    await tester.waitForText('> [ ] [MED] Old new title');
  });
});

test('removes the last typed character when editing a task', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await enter(tester, 'Old title');
    await key(tester, 'e');
    await tester.waitForText('Edit task: Old title');
    await tester.sendKey('Backspace');
    await tester.sendText('!');
    await tester.sendKey('Enter');
    await tester.waitForText('> [ ] [MED] Old titl!');
  });
});

test('cycles priority through medium, high, low, and medium', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await enter(tester, 'Rotate priority');

    await key(tester, 'p');
    await tester.waitForText('[HIGH] Rotate priority');
    await key(tester, 'p');
    await tester.waitForText('[LOW] Rotate priority');
    await key(tester, 'p');
    await tester.waitForText('[MED] Rotate priority');
  });
});

test('confirms deletion of the selected task with d', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await enter(tester, 'Remove me');
    await key(tester, 'd');
    await tester.waitForText('Delete "Remove me"? (y/N)');
    await tester.waitForText('y: Confirm • n/Esc: Cancel');
    await tester.sendText('y');
    await tester.waitForText('(no tasks yet)');
    assert.doesNotMatch(await tester.getScreenText(), /Remove me/);
  });
});

test('cancels deletion of the selected task with n', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await enter(tester, 'Backspace target');
    await tester.sendKey('Backspace');
    await tester.waitForText('Delete "Backspace target"? (y/N)');
    await tester.sendText('n');
    await tester.waitForText('Backspace target');
    assert.match(await tester.getScreenText(), /Backspace target/);
  });
});

test('filters tasks by pending, done, and all views', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await enter(tester, 'Completed item');
    await key(tester, 'Space');
    await key(tester, 'a');
    await enter(tester, 'Pending item');

    await key(tester, 'Tab');
    await tester.waitForText('[Pending]');
    await tester.waitForText('Pending item');
    assert.doesNotMatch(await tester.getScreenText(), /Completed item/);

    await key(tester, 'Tab');
    await tester.waitForText('[Done]');
    await tester.waitForText('Completed item');
    assert.doesNotMatch(await tester.getScreenText(), /Pending item/);

    await key(tester, 'Tab');
    await tester.waitForText('[All]');
    await tester.waitForText('Pending item');
    await tester.waitForText('Completed item');
  });
});

test('searches titles without regard to case and clears the search', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await enter(tester, 'Write release notes');
    await key(tester, 'a');
    await enter(tester, 'Fix login');

    await key(tester, '/');
    await tester.waitForText('Search:');
    await enter(tester, 'RELEASE');
    await tester.waitForText('Write release notes');
    assert.doesNotMatch(await tester.getScreenText(), /Fix login/);

    await key(tester, '/');
    await enter(tester, 'missing');
    await tester.waitForText('(no tasks yet)');

    await key(tester, '/');
    await enter(tester, '');
    await tester.waitForText('Write release notes');
    await tester.waitForText('Fix login');
  });
});

test('moves the selection with j, k, and arrow keys within list bounds', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await enter(tester, 'First');
    await key(tester, 'a');
    await enter(tester, 'Second');

    await key(tester, 'k');
    await tester.waitForText('> [ ] [MED] First');
    await tester.sendKey('Down');
    await tester.waitForText('> [ ] [MED] Second');
    await tester.sendKey('Up');
    await tester.waitForText('> [ ] [MED] First');
    await key(tester, 'j');
    await tester.waitForText('> [ ] [MED] Second');
  });
});

test('clears completed tasks and preserves pending tasks', async () => {
  await withApp(async (tester) => {
    await key(tester, 'a');
    await enter(tester, 'Completed');
    await key(tester, 'Space');
    await key(tester, 'a');
    await enter(tester, 'Still pending');

    await key(tester, 'c');
    await tester.waitForText('Still pending');
    assert.doesNotMatch(await tester.getScreenText(), /Completed/);
    await tester.waitForText('1 pending • 0 completed');
  });
});

test('persists tasks across process restarts', async () => {
  let tester = await startApp();
  try {
    await key(tester, 'a');
    await enter(tester, 'Persist this task');
    await tester.stop();

    tester = await startApp({ resetStore: false });
    await tester.waitForText('> [ ] [MED] Persist this task');
  } finally {
    await tester.stop();
  }
});

test('loads an empty list from an unexpected serialized object', async () => {
  fs.rmSync(dataDirectory, { recursive: true, force: true });
  fs.mkdirSync(dataDirectory, { recursive: true });
  fs.copyFileSync('/app/tests/fixtures/4f8b2d61.bin', dataFile);

  const tester = await startApp({ resetStore: false });
  try {
    await tester.waitForText('(no tasks yet)');
  } finally {
    await tester.stop();
  }
});
