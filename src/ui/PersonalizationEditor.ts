import {
  defaults,
  languages,
  layouts,
  limits,
  maxBytes,
  parseCard,
  sizes,
  themes,
  type Personalization,
} from '../personalization/config';
import { decorationThemes, palettes } from '../scene/decorations/DecorationTheme';
import { canvas, renderCard } from '../greeting/GreetingRenderer';
import { download } from '../photography/ScreenshotService';
import type { Engine } from '../core/Engine';
import './personal.css';

export function editor(
  root: HTMLElement,
  store: Personalization,
  engine: () => Engine | undefined,
  commit: (message: string) => void,
  signal: AbortSignal,
) {
  const dialog = document.createElement('dialog');
  dialog.id = 'personal';
  dialog.setAttribute('aria-labelledby', 'personal-title');
  dialog.innerHTML =
    '<h2 id="personal-title">A Christmas Just for You</h2><div class="spread"><div><img alt="Greeting preview"><div id="swatches"></div><output role="status"></output></div><div class="pages"></div></div><footer></footer>';

  const pages = dialog.querySelector<HTMLElement>('.pages')!;
  const status = dialog.querySelector('output')!;
  const image = dialog.querySelector('img')!;
  let draft = store.draft();
  let scene: HTMLCanvasElement | undefined;
  let frame = 0;
  function preview() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!scene) return;
      const [w, h] = draft.size.split('x').map(Number);
      const ratio = 864 / Math.max(w, h);
      const ctx = canvas(Math.round(w * ratio), Math.round(h * ratio));
      try {
        const small = renderCard(ctx, draft, scene, draft.theme !== store.current.theme) < 0.019;
        image.src = ctx.canvas.toDataURL();
        image.alt = [draft.title, draft.recipient, draft.body, draft.sender, draft.pet].join(' ');
        status.textContent = small
          ? 'Shorten your letter for easier reading.'
          : 'Color study · Apply to see the scene in 3D';
      } catch {
        status.textContent = 'Please shorten your letter.';
      } finally {
        ctx.canvas.width = 0;
      }
      const swatches = dialog.querySelector<HTMLElement>('#swatches')!;
      swatches.replaceChildren(draft.theme + ' ');
      for (const color of [
        ...palettes[draft.lights].bulbs.slice(0, 3),
        ...palettes[draft.ornaments].ornaments.slice(0, 3),
      ]) {
        const dot = document.createElement('i');
        dot.style.background = '#' + color.toString(16).padStart(6, '0');
        swatches.append(dot);
      }
    });
  }
  function build() {
    pages.replaceChildren();
    function group(title: string, open = false) {
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = title;
      details.open = open;
      details.append(summary);
      pages.append(details);
      return details;
    }
    function field(
      group: HTMLElement,
      obj: Record<string, unknown>,
      key: string,
      label: string,
      options?: readonly string[],
    ) {
      const row = document.createElement('label');
      const count = document.createElement('small');
      const value = obj[key];
      const el = options
        ? document.createElement('select')
        : ['body', 'ending'].includes(key)
          ? document.createElement('textarea')
          : document.createElement('input');
      el.dataset.edit = key;
      if (el instanceof HTMLSelectElement) for (const o of options!) el.add(new Option(o, o));
      if (el instanceof HTMLInputElement) {
        if (typeof value === 'boolean') {
          el.type = 'checkbox';
          el.checked = value;
        }
        if (key === 'date' || key === 'color') el.type = key;
        if (typeof value === 'number') {
          el.type = 'range';
          el.min = '0';
          el.max = key === 'snow' ? '1' : '3';
          el.step = key === 'snow' ? '.01' : '1';
        }
      }
      if (!(el instanceof HTMLSelectElement) && limits[key]) el.maxLength = limits[key];
      el.value = String(value);
      const update = () => {
        if (limits[key]) count.textContent = el.value.length + ' / ' + limits[key];
        if (typeof value === 'number') count.textContent = el.value;
      };
      update();
      el.oninput = () => {
        session++;
        obj[key] =
          typeof value === 'boolean'
            ? (el as HTMLInputElement).checked
            : typeof value === 'number'
              ? Number(el.value)
              : el.value;
        if (key === 'theme') {
          const [palette, , , snow] = themes[draft.theme];
          draft.ornaments = draft.lights = palette;
          draft.snow = snow;
          for (const id of ['lights', 'ornaments', 'snow']) {
            const other = pages.querySelector<HTMLInputElement>('[data-edit=' + id + ']')!;
            other.value = id === 'snow' ? String(snow) : palette;
            other.dispatchEvent(new Event('input'));
          }
        }
        if (key === 'layout') {
          draft.size =
            draft.layout === 'Romantic Portrait'
              ? '1080x1920'
              : draft.layout === 'Minimal Gold'
                ? '1080x1080'
                : '1920x1080';
          pages.querySelector<HTMLSelectElement>('[data-edit=size]')!.value = draft.size;
        }
        update();
        preview();
      };
      el.setAttribute('aria-label', label);
      row.append(label, count, el);
      group.append(row);
    }
    const letter = group('01   ·   Your letter', true);
    for (const key of ['recipient', 'sender', 'pet', 'title', 'subtitle', 'body', 'signature', 'date', 'language'])
      field(letter, draft, key, key[0].toUpperCase() + key.slice(1), key === 'language' ? languages : undefined);
    const design = group('02   ·   Paper & winter light');
    field(design, draft, 'layout', 'Layout', layouts);
    field(design, draft, 'size', 'PNG', sizes);
    field(design, draft, 'theme', 'Scene', Object.keys(themes));
    for (const key of ['lights', 'ornaments', 'snow', 'cat', 'cottage', 'aurora', 'music', 'effects'])
      field(
        design,
        draft,
        key,
        key[0].toUpperCase() + key.slice(1),
        ['lights', 'ornaments'].includes(key) ? decorationThemes : undefined,
      );
    field(group('03   ·   Film finale'), draft, 'ending', 'Closing words');
    draft.gifts.forEach((gift, i) => {
      const giftGroup = group('0' + (4 + i) + '   ·   Gift ' + (i + 1));
      for (const key of ['name', 'title', 'body', 'signature', 'color', 'order'])
        field(
          giftGroup,
          gift,
          key,
          key === 'order' ? 'Unlock order (0 = free)' : key[0].toUpperCase() + key.slice(1),
        );
    });
    preview();
  }
  function action(label: string, run: () => void) {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = () => {
      try {
        run();
      } catch (e) {
        status.textContent = e instanceof Error ? e.message : 'Unavailable';
      }
    };
    dialog.querySelector('footer')!.append(button);
  }
  for (const save of [true, false])
    action(save ? 'Save & apply' : 'Apply', () => {
      const ok = store.apply(draft, save);
      dialog.close();
      commit(
        ok ? (save ? 'Saved on this device' : 'Applied for this session') : 'Storage unavailable · session only',
      );
    });
  action('Cancel', () => dialog.close());
  action('Defaults', () => {
    session++;
    draft = structuredClone(defaults);
    build();
  });
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.json';
  file.hidden = true;
  dialog.append(file);
  let session = 0;
  file.onchange = async () => {
    const item = file.files?.[0];
    file.value = '';
    if (!item) return;
    cancelAnimationFrame(frame);
    const token = ++session;
    try {
      if (item.size > maxBytes) throw Error();
      const imported = parseCard(new TextDecoder('utf-8', { fatal: true }).decode(await item.arrayBuffer()));
      if (token !== session) return;
      draft = imported;
      build();
    } catch {
      if (token === session) status.textContent = 'Invalid card · check fields and 16 KB limit.';
    }
  };
  action('Import', () => file.click());
  action('Export JSON', () =>
    download(
      new Blob([JSON.stringify(parseCard(JSON.stringify(draft)), null, 2)], { type: 'application/json' }),
      'christmas-letter.json',
    ),
  );
  action('Clear local data', () => {
    if (!confirm('Remove the saved letter from this browser and reset the scene preferences?')) return;
    if (!store.clear()) {
      status.textContent = 'Storage unavailable';
      return;
    }
    dialog.close();
    commit('Local letter removed');
  });
  dialog.addEventListener('close', () => {
    session++;
    cancelAnimationFrame(frame);
    dialog.remove();
    if (scene) scene.width = 0;
    scene = undefined;
    image.removeAttribute('src');
    image.alt = '';
    pages.replaceChildren();
    draft = store.draft();
  });
  root.querySelector('#personalize')!.addEventListener(
    'click',
    () => {
      draft = store.draft();
      try {
        scene = engine()?.photograph(720, 720).canvas;
      } catch {
        scene = canvas(1, 1).canvas;
      }
      root.append(dialog);
      build();
      dialog.showModal();
    },
    { signal },
  );
  signal.addEventListener('abort', () => {
    dialog.close();
    dialog.remove();
  });
}
