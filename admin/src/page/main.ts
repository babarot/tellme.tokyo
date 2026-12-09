// The editor's page: the list of posts (#/), the editor of one
// (#/edit/<path>) and a new post (#/new). Plain TypeScript; the layout
// follows the blog's.
import type { EditorView } from '@codemirror/view';
import { ApiError, createPost, getPost, listPosts, postIn, savePost, type PostEntry, type PostFile } from './api';
import { newPostText, postPath, SLUG, today } from '../api/new-post';
import { dropDraft, readDraft, writeDraft } from './drafts';
import { createEditor, setText } from './editor';
import type { PreviewMessage } from '../preview/protocol';

const main = document.querySelector('main')!;
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stateOf = (p: PostEntry) => (p.hidden ? 'hidden' : p.draft ? 'draft' : 'published');
const slugOf = (path: string) => path.split('/').at(-2) ?? '';
// "https://raw.githubusercontent.com/<owner>/<repo>/<branch>/"
const branchOf = (file: PostFile) => file.raw.split('/').at(-2) ?? '';

// --- list ---------------------------------------------------------------

let posts: { branch: string; posts: PostEntry[] } | undefined;
const list = { q: '', filter: 'all' };

async function loadPosts(): Promise<boolean> {
  if (posts) return true;
  main.innerHTML = '<p class="empty">読み込み中…</p>';
  try {
    posts = await listPosts();
    return true;
  } catch (e) {
    main.innerHTML = `<p class="empty">一覧を読めなかった: ${esc(String((e as Error).message))}</p>`;
    return false;
  }
}

async function showList() {
  document.body.classList.remove('editing');
  if (!(await loadPosts()) || !posts) return;
  main.innerHTML = `
    <div class="toolbar">
      <label class="find">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="7" cy="7" r="5"/><path d="m11 11 3.5 3.5" stroke-linecap="round"/></svg>
        <input class="search" type="search" placeholder="タイトルかパスで絞り込む" aria-label="絞り込み" value="${esc(list.q)}">
      </label>
      <a class="plus" href="#/new" aria-label="新規作成" title="新規作成">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M8 2.5v11M2.5 8h11"/></svg>
      </a>
    </div>
    <div class="filters"></div>
    <ul class="posts"></ul>
    <div class="foot">${posts.posts.length} 本 · ${esc(posts.branch)}</div>`;
  const input = main.querySelector<HTMLInputElement>('.search')!;
  input.addEventListener('input', () => ((list.q = input.value), drawRows()));
  drawRows();
}

function drawRows() {
  const all = posts!.posts;
  const q = list.q.toLowerCase();
  const rows = all.filter((p) => (list.filter === 'all' || stateOf(p) === list.filter) && (!q || p.title.toLowerCase().includes(q) || p.path.includes(q)));
  const count = (s: string) => all.filter((p) => s === 'all' || stateOf(p) === s).length;
  const filters = main.querySelector('.filters')!;
  filters.innerHTML = (
    [
      ['all', 'すべて'],
      ['published', '公開'],
      ['draft', 'draft'],
      ['hidden', 'hidden'],
    ] as const
  )
    .map(([k, label]) => `<button data-filter="${k}" aria-pressed="${list.filter === k}">${label} ${count(k)}</button>`)
    .join('');
  filters.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => ((list.filter = b.dataset.filter!), drawRows())));
  main.querySelector('.posts')!.outerHTML = rows.length
    ? `<ul class="posts">${rows
        .map((p) => {
          const state = stateOf(p);
          return `<li><a href="#/edit/${esc(p.path)}"><time>${esc(p.date)}</time><span class="t">${esc(p.title)}${state !== 'published' ? `<span class="label ${state}">${state}</span>` : ''}</span></a></li>`;
        })
        .join('')}</ul>`
    : '<p class="empty posts">該当する記事はない</p>';
}

// --- new post -----------------------------------------------------------

async function showNew() {
  document.body.classList.remove('editing');
  if (!(await loadPosts()) || !posts) return;
  const year = today().slice(0, 4);
  const years = [...new Set([year, ...posts.posts.map((p) => p.path.split('/')[2])])].sort().reverse();
  main.innerHTML = `
    <form class="new">
      <h1>新しい記事</h1>
      <div class="row">
        <label>年<select class="year">${years.map((y) => `<option${y === year ? ' selected' : ''}>${esc(y)}</option>`).join('')}</select></label>
        <label>slug<input class="slug mono" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
      </div>
      <span class="where hint"></span>
      <label>タイトル<input class="title" autocomplete="off" required></label>
      <pre class="fm"></pre>
      <div class="actions"><button class="btn primary" type="submit">作成して編集する</button><a class="link" href="#/">やめる</a></div>
      <span class="failed err" hidden></span>
    </form>`;
  const form = main.querySelector<HTMLFormElement>('form.new')!;
  const field = <T extends HTMLElement>(name: string) => form.querySelector<T>(`.${name}`)!;
  const [yearIn, slugIn, titleIn] = [field<HTMLSelectElement>('year'), field<HTMLInputElement>('slug'), field<HTMLInputElement>('title')];
  const where = field<HTMLSpanElement>('where');
  const submit = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const failed = field<HTMLSpanElement>('failed');
  // where the post would go and whether it can: checked against GitHub as
  // the year and slug are typed, the last answer winning
  let taken: string | null = null;
  let asked = 0;
  const draw = () => {
    const slug = slugIn.value.trim();
    field<HTMLPreElement>('fm').textContent = newPostText({ title: titleIn.value.trim() || '（タイトル）', slug: slug || '（slug）', date: today() }).trimEnd();
    const ok = SLUG.test(slug);
    where.className = `where ${taken ? 'err' : 'hint'}`;
    where.textContent = !slug
      ? 'content/post/<年>/<slug>/index.mdx を作る'
      : !ok
        ? 'slug は英小文字か数字で始め、英小文字、数字、-、_、. だけにする'
        : taken
          ? `content/post/${yearIn.value}/${slug}/ には既に記事がある（${taken}）。`
          : `${postPath(yearIn.value, slug)} を作る`;
    submit.disabled = !ok || !!taken || !titleIn.value.trim();
  };
  const check = async () => {
    const slug = slugIn.value.trim();
    taken = null;
    draw();
    if (!SLUG.test(slug)) return;
    const mine = ++asked;
    const answer = await postIn(yearIn.value, slug).catch(() => ({ existing: null }));
    if (mine !== asked) return;
    taken = answer.existing;
    draw();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  slugIn.addEventListener('input', () => (clearTimeout(timer), (taken = null), draw(), (timer = setTimeout(check, 300))));
  yearIn.addEventListener('change', () => void check());
  titleIn.addEventListener('input', draw);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    failed.hidden = true;
    const [year, slug, title] = [yearIn.value, slugIn.value.trim(), titleIn.value.trim()];
    try {
      const made = await createPost({ year, slug, title, message: `Add the post ${slug}` });
      posts = undefined; // the list shows it next time
      location.hash = `#/edit/${made.path}`;
    } catch (err) {
      failed.hidden = false;
      failed.textContent = `作れなかった: ${err instanceof ApiError && err.status === 409 ? 'このフォルダには既に記事がある' : (err as Error).message}`;
      submit.disabled = false;
      void check();
    }
  });
  draw();
  slugIn.focus();
}

// --- editor -------------------------------------------------------------

type Session = { file: PostFile; text: string; saved: string; view?: EditorView; preview?: HTMLIFrameElement; previewReady?: boolean };
let session: Session | undefined;

async function showEditor(path: string) {
  document.body.classList.add('editing');
  main.innerHTML = '<p class="empty">読み込み中…</p>';
  let file: PostFile;
  try {
    file = await getPost(path);
  } catch (e) {
    main.innerHTML = `<p class="empty">記事を読めなかった: ${esc(String((e as Error).message))}</p><p><a class="link" href="#/">← 一覧</a></p>`;
    return;
  }
  const s: Session = (session = { file, text: file.text, saved: file.text });
  main.innerHTML = `
    <div class="ed">
      <div class="ed-top">
        <a class="link" href="#/">← 一覧</a>
        <span class="path">${esc(path)}</span>
        <span class="status"></span>
      </div>
      <div class="banner-slot"></div>
      <div class="ed-body">
        <div class="cm-host"></div>
        <div class="pv"></div>
        <button class="fab" type="button"></button>
      </div>
      <div class="ed-bottom">
        <input class="message" value="Update the post ${esc(slugOf(path))}" aria-label="コミットメッセージ">
        <button class="btn primary save" type="button">保存</button>
      </div>
    </div>`;
  s.view = createEditor(main.querySelector('.cm-host')!, file.text, (text) => edited(s, text), () => void save(s));
  main.querySelector('.save')!.addEventListener('click', () => void save(s));
  main.querySelector('.fab')!.addEventListener('click', () => togglePreview(s));
  drawFab(false);

  const draft = readDraft(path);
  if (draft && draft.text !== file.text) {
    const stale = draft.sha !== file.sha;
    const at = new Date(draft.at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    banner(
      stale ? 'danger' : '',
      stale
        ? `<strong>保存していない下書きがあるが、そのあと GitHub 側でこの記事が変更されている。</strong>復元してそのまま保存すると競合になる。`
        : `保存していない下書きがある（${at}）。`,
      [
        // the draft's sha comes back with it: a save then fails with 409 when
        // GitHub changed since the draft was made, as the banner says
        ['復元する', () => ((s.file = { ...s.file, sha: draft.sha }), setText(s.view!, draft.text), banner())],
        ['捨てる', () => (dropDraft(path), banner())],
      ],
    );
  }
  status(s);
}

function edited(s: Session, text: string) {
  s.text = text;
  if (text === s.saved) dropDraft(s.file.path);
  else writeDraft(s.file.path, { text, sha: s.file.sha, at: Date.now() });
  status(s);
  schedulePreview(s);
}

function status(s: Session) {
  const el = main.querySelector('.status');
  if (el) el.textContent = s.text === s.saved ? '' : '未保存の変更あり（下書きはブラウザに保存済み）';
}

async function save(s: Session) {
  const button = main.querySelector<HTMLButtonElement>('.save')!;
  const message = main.querySelector<HTMLInputElement>('.message')!.value.trim();
  if (!message || button.disabled || s.text === s.saved) return;
  button.disabled = true;
  try {
    const text = s.text;
    const saved = await savePost({ path: s.file.path, text, sha: s.file.sha, message });
    s.file = { ...s.file, sha: saved.sha, text };
    s.saved = text;
    if (s.text === text) dropDraft(s.file.path);
    posts = undefined; // the list reads the new title or date next time
    banner('ok', `${esc(branchOf(s.file))} にコミットした（${saved.commit.slice(0, 7)}）。数分でサイトに反映される。`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      banner(
        'danger',
        '<strong>保存できなかった。</strong>開いたあとに GitHub 側でこの記事が変更されている。編集中の内容はブラウザに残してある。',
        [['GitHub の最新版を別タブで開く', () => open(githubUrl(s.file), '_blank')]],
      );
    } else {
      banner('danger', `<strong>保存できなかった。</strong>${esc(String((e as Error).message))}`);
    }
  } finally {
    button.disabled = false;
    status(s);
  }
}

// The post on github.com, at the head of the branch
function githubUrl(file: PostFile): string {
  const [owner, repo, branch] = new URL(file.raw).pathname.split('/').filter(Boolean);
  return `https://github.com/${owner}/${repo}/blob/${branch}/${file.path}`;
}

function banner(kind = '', html = '', buttons: [string, () => void][] = []) {
  const slot = main.querySelector('.banner-slot');
  if (!slot) return;
  slot.innerHTML = html ? `<div class="banner ${kind}"><span class="msg">${html}</span></div>` : '';
  for (const [label, run] of buttons) {
    const b = document.createElement('button');
    b.className = 'btn';
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', run);
    slot.querySelector('.banner')!.append(b);
  }
}

// --- preview ------------------------------------------------------------

const EYE =
  '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6S1.5 10 1.5 10Z"/><circle cx="10" cy="10" r="2.5"/></svg>';
const PEN =
  '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 3.5l3 3L7 16H4v-3l9.5-9.5Z"/></svg>';

function drawFab(previewing: boolean) {
  const fab = main.querySelector<HTMLButtonElement>('.fab')!;
  fab.innerHTML = previewing ? PEN : EYE;
  fab.ariaLabel = fab.title = previewing ? '編集に戻る' : 'プレビュー';
}

function togglePreview(s: Session) {
  const ed = main.querySelector('.ed')!;
  const previewing = ed.classList.toggle('show-pv');
  drawFab(previewing);
  if (!previewing) return s.view?.focus();
  if (!s.preview) {
    s.preview = document.createElement('iframe');
    s.preview.title = 'プレビュー';
    s.preview.src = '/preview/';
    main.querySelector('.pv')!.append(s.preview);
  } else {
    renderPreview(s);
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
function schedulePreview(s: Session) {
  if (!s.previewReady) return;
  clearTimeout(timer);
  timer = setTimeout(() => renderPreview(s), 300);
}

function renderPreview(s: Session) {
  if (!s.previewReady || !main.querySelector('.ed.show-pv')) return;
  const message: PreviewMessage = { type: 'render', path: s.file.path, text: s.text, raw: s.file.raw };
  s.preview!.contentWindow!.postMessage(message, location.origin);
}

addEventListener('message', (e: MessageEvent<PreviewMessage>) => {
  if (e.origin !== location.origin || e.data?.type !== 'ready' || !session?.preview || e.source !== session.preview.contentWindow) return;
  session.previewReady = true;
  renderPreview(session);
});

// --- routing ------------------------------------------------------------

function route() {
  const edit = location.hash.match(/^#\/edit\/(.+)$/);
  session = undefined;
  if (edit) void showEditor(decodeURIComponent(edit[1]));
  else if (location.hash === '#/new') void showNew();
  else void showList();
}

addEventListener('hashchange', route);
addEventListener('beforeunload', (e) => {
  if (session && session.text !== session.saved) e.preventDefault();
});
route();
