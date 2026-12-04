import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const catalogFields = [
  'week', 'title', 'type', 'focus', 'focus_note', 'equipment', 'equipment_tags',
  'modes', 'features', 'difficulty', 'duration_seconds', 'main_seconds',
  'format_note', 'path', 'primary_url', 'alternate_links',
];

const workouts = readdirSync(root, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && /^week[1-9]\d*$/.test(entry.name))
  .map(({ name }) => {
    const workout = JSON.parse(readFileSync(new URL(name + '/workout.json', root), 'utf8'));
    if (name !== 'week' + workout.week || !workout.title || !workout.type) {
      throw new Error('Invalid workout metadata in ' + name);
    }
    if (workout.path && (workout.path !== name + '/' || !existsSync(new URL(name + '/index.html', root)))) {
      throw new Error('Missing workout page for ' + name);
    }
    return Object.fromEntries(catalogFields.filter(key => workout[key] != null).map(key => [key, workout[key]]));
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
