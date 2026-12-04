const filters = document.querySelector('#filters');
const status = document.querySelector('#status');
const list = document.querySelector('#workouts');
const template = document.querySelector('#workout-card');
const clear = document.querySelector('#clear-filters');
const muscleOptions = ['грудные мышцы', 'ноги', 'спина'];
const equipmentOptions = ['фитнес-лента', 'кроссовки'];

const equipmentTags = workout => workout.equipment_tags ?? workout.equipment ?? [];
const sortedValues = values => [...new Set(values)].sort((a, b) => a.localeCompare(b, 'ru'));
const normalize = value => value.toLowerCase().replaceAll('ё', 'е');
const words = value => normalize(value).match(/[\p{L}\p{N}]+/gu) ?? [];

function addChoices(parent, name, title, options) {
  const fieldset = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = title;

  const choices = document.createElement('div');
  choices.className = 'choices';
  for (const option of sortedValues(options)) {
    const label = document.createElement('label');
    label.className = 'choice';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = name;
    input.value = option;
    const text = document.createElement('span');
    text.textContent = option;
    label.append(input, text);
    choices.append(label);
  }
  fieldset.append(legend, choices);
  parent.append(fieldset);
}

function addOptions(select, values) {
  for (const [value, label] of values) {
    select.add(new Option(label, value));
  }
}

function formatTime(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function displayRow(card, field, value) {
  const element = card.querySelector('[data-field="' + field + '"]');
  element.textContent = value;
  if (element.hasAttribute('hidden')) element.hidden = !value;
  const row = card.querySelector('[data-row="' + field + '"]');
  if (row) row.hidden = !value;
}

function makeCard(workout) {
  const card = template.content.firstElementChild.cloneNode(true);
  const duration = workout.duration_seconds ? formatTime(workout.duration_seconds)
    : workout.main_seconds ? formatTime(workout.main_seconds) + ' · основная часть' : '';
  displayRow(card, 'week', 'Неделя ' + workout.week);
  displayRow(card, 'title', workout.title);
  displayRow(card, 'duration', duration);
  displayRow(card, 'format', workout.format_note ?? '');
  displayRow(card, 'focus', workout.focus_note ?? (workout.focus ?? []).join(', '));
  displayRow(card, 'equipment', (workout.equipment ?? []).join(', '));
  displayRow(card, 'features', [...(workout.modes ?? []), ...(workout.features ?? [])].join(', '));

  const difficulty = workout.difficulty;
  if (difficulty) {
    displayRow(card, 'difficulty', [difficulty.value + '/' + difficulty.max, difficulty.condition].filter(Boolean).join(' · '));
  }

  const primary = card.querySelector('[data-field="primary"]');
  const href = workout.primary_url ?? (workout.path ? '../' + workout.path : null);
  if (href) {
    primary.href = href;
    primary.setAttribute('aria-label', 'Открыть тренировку «' + workout.title + '»');
    primary.hidden = false;
  } else {
    card.querySelector('[data-field="unavailable"]').hidden = false;
  }

  const alternatives = card.querySelector('[data-field="alternates"]');
  for (const { href, label } of workout.alternate_links ?? []) {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = label;
    alternatives.append(link);
  }
  alternatives.hidden = !alternatives.childElementCount;
  return card;
}

function durationGroup(seconds) {
  if (seconds == null) return '';
  if (seconds < 1800) return 'short';
  if (seconds < 2700) return 'medium';
  return 'long';
}

function matches(workout, query) {
  const exactFields = {
    week: String(workout.week),
    type: workout.type,
    duration: durationGroup(workout.duration_seconds),
    difficulty: String(workout.difficulty?.value ?? ''),
  };
  const groups = {
    focus: workout.focus ?? [],
    equipment: equipmentTags(workout),
    modes: workout.modes ?? [],
    features: workout.features ?? [],
  };
  const searchable = normalize([
    workout.title, workout.type, 'неделя ' + workout.week, workout.focus_note, workout.format_note,
    ...(workout.equipment ?? []), ...Object.values(groups).flat(),
  ].filter(Boolean).join(' '));

  return Object.entries(exactFields).every(([key, value]) => !query.get(key) || query.get(key) === value)
    && Object.entries(groups).every(([key, options]) => query.getAll(key).every(value => options.includes(value)))
    && words(query.get('query')).filter(word => word !== 'и' && word !== 'с').every(word => searchable.includes(word));
}

function compareWorkouts(first, second, order) {
  const byWeek = first.week - second.week;
  if (!order) return byWeek;

  const a = first.difficulty?.value;
  const b = second.difficulty?.value;
  if (a == null || b == null) return Number(a == null) - Number(b == null) || byWeek;
  return (order === 'easy' ? a - b : b - a) || byWeek;
}

function initialize(workouts) {
  const quick = document.querySelector('#quick-filters');
  const advanced = document.querySelector('#advanced-filters');

  addOptions(document.querySelector('#week'), workouts.map(({ week }) => [week, 'Неделя ' + week]));
  addChoices(quick, 'focus', 'Мышцы', [...muscleOptions, ...workouts.flatMap(workout => workout.focus ?? [])]);
  addChoices(quick, 'equipment', 'Инвентарь', [...equipmentOptions, ...workouts.flatMap(equipmentTags)]);
  addChoices(advanced, 'modes', 'Режимы', ['динамика', 'статика', 'пружинки']);
  addChoices(advanced, 'features', 'Особенности', ['ускорения', ...workouts.flatMap(workout => workout.features ?? [])]);

  const typeLabel = document.createElement('label');
  typeLabel.htmlFor = 'type';
  typeLabel.textContent = 'Тип';
  const type = document.createElement('select');
  type.id = type.name = 'type';
  addOptions(type, [['', 'Любой'], ...sortedValues([
    'силовая', 'кардио', 'смешанная', ...workouts.map(workout => workout.type),
  ]).map(value => [value, value])]);
  typeLabel.append(type);
  advanced.prepend(typeLabel);

  const cards = workouts.map(workout => ({ workout, element: makeCard(workout) }));
  const plural = new Intl.PluralRules('ru');
  let currentOrder;

  function render() {
    const query = new FormData(filters);
    const order = query.get('sort');
    if (order !== currentOrder) {
      cards.sort((a, b) => compareWorkouts(a.workout, b.workout, order));
      list.replaceChildren(...cards.map(({ element }) => element));
      currentOrder = order;
    }

    let count = 0;
    for (const { workout, element } of cards) {
      const visible = matches(workout, query);
      element.hidden = !visible;
      if (visible) count += 1;
    }

    const label = { one: 'тренировка', few: 'тренировки', many: 'тренировок' }[plural.select(count)];
    status.textContent = count ? count + ' ' + label : 'По этим фильтрам тренировок нет';
    clear.hidden = ![...query.values()].some(value => value.trim());
  }

  filters.addEventListener('input', render);
  filters.addEventListener('submit', event => event.preventDefault());
  // The browser restores control defaults after dispatching the reset event.
  filters.addEventListener('reset', () => setTimeout(render, 0));
  filters.hidden = false;
  render();
}

try {
  const response = await fetch('./workouts.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error('Workout index HTTP ' + response.status);
  initialize(await response.json());
} catch (error) {
  status.textContent = 'Каталог не загрузился. Обновите страницу и попробуйте ещё раз.';
  console.error(error);
}
