import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const catalogFields = [
  'week', 'date', 'title', 'type', 'focus', 'focus_note', 'equipment', 'equipment_tags',
  'modes', 'features', 'difficulty', 'format_note', 'path', 'primary_url', 'alternate_links',
];

function readWorkout(week, path) {
  const workout = JSON.parse(readFileSync(new URL(path + 'workout.json', root), 'utf8'));
  if (week !== 'week' + workout.week || !workout.title || !workout.type) {
    throw new Error('Invalid workout metadata in ' + path);
  }
  if (workout.path && (workout.path !== path || !existsSync(new URL(path + 'index.html', root)))) {
    throw new Error('Missing workout page for ' + path);
  }
  return Object.fromEntries(catalogFields.filter(key => workout[key] != null).map(key => [key, workout[key]]));
}

const workouts = readdirSync(root, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && /^week[1-9]\d*$/.test(entry.name))
  .flatMap(({ name }) => {
    const path = name + '/';
    const children = readdirSync(new URL(path, root), { withFileTypes: true })
      .filter(entry => entry.isDirectory() && existsSync(new URL(path + entry.name + '/workout.json', root)));
    return [readWorkout(name, path), ...children.map(entry => readWorkout(name, path + entry.name + '/'))];
  })
  .sort((first, second) => first.week - second.week);

const output = new URL('./workouts.json', import.meta.url);
const contents = JSON.stringify(workouts, null, 2) + '\n';

if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== contents) {
    throw new Error('Run node catalog/build-index.mjs to update ' + fileURLToPath(output));
  }
} else {
  writeFileSync(output, contents);
}
