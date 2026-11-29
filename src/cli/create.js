// motion-kit create: a new film folder that a person, or any AI assistant, can work in.
//
// The folder holds the film page (copied from a template), AGENTS.md (the guide every coding
// assistant reads: Codex, Cursor, Copilot, Windsurf, Cline, Gemini CLI and Claude Code through
// CLAUDE.md and GEMINI.md), a START-HERE.md for the person, and a package.json with scripts.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const KIT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const KIT_VERSION = JSON.parse(fs.readFileSync(path.join(KIT_DIR, 'package.json'), 'utf8')).version;
export const KIT_NAME = JSON.parse(fs.readFileSync(path.join(KIT_DIR, 'package.json'), 'utf8')).name;

export const TEMPLATES = {
  film: 'any size: a film described as scenes in film.json (hook, problem, reveal, features, finale). `make` builds it with voice and sound. The quickest way to a finished film.',
  starter: '16:9, 6 s: a light studio, one hero object, a headline. The cleanest place to start.',
  'app-explainer': '16:9, 12 s: a phone app explained in three steps, with taps and narration.',
  'product-film': '16:9, 8 s: a phone rises in a light studio; its screen counts up; a button is tapped.',
  'kinetic-reel': '9:16, 7 s: big type, a glowing orb with rings, a number that rolls in.',
  'personal-intro': '9:16, 8 s: a person: name and role, skills, three pieces of work, a button.',
  'talking-reel': '9:16: your own phone video, captions on your words, a title, a name card, punch-ins, an end card. Add your clip with footage.',
};
const ALIASES = { described: 'film', scenes: 'film', blank: 'starter', explainer: 'app-explainer', product: 'product-film', reel: 'kinetic-reel', intro: 'personal-intro', footage: 'talking-reel', talking: 'talking-reel' };

export function templateName(name = 'film') {
  const t = ALIASES[name] || name;
  if (!TEMPLATES[t]) throw new Error(`No template "${name}". Choose one of: ${Object.keys(TEMPLATES).join(', ')}.`);
  return t;
}

/** The guide every AI assistant reads (the same text the MCP server serves). */
export function guideText(topic = 'agents') {
  const file = { agents: 'AGENTS.md', custom: 'CUSTOM.md', api: 'API.md' }[String(topic).toLowerCase()];
  if (!file) throw new Error(`No guide "${topic}". Choose: agents (the short way), custom (hand-written films), api (every function on one page).`);
  return fs.readFileSync(path.join(KIT_DIR, 'guide', file), 'utf8');
}

const START_HERE = (name, template) => `# ${name}

A film made with motion-kit, started from the "${template}" template. A described film is \`film/film.json\` (its scenes, words and colours); a hand-written one is the page \`film/index.html\`.

## Make it yours with an AI assistant

1. Open this folder in any AI assistant that can work with files: Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI, Windsurf, Cline and others. They read \`AGENTS.md\` here, which tells them how to make the film.
2. Say what you want, in your own words. For example:
   > Make a 20-second film for my bakery's new ordering app. Warm colours. Show ordering a cake in two taps. End on "Order at mybakery.in".
3. It asks a few questions, shows you key frames, gives you a preview link, and renders the video into \`out/\`.

Using a chat app instead (Claude Desktop, or any app that supports MCP)? See "Three ways to use it", point 2, in the motion-kit README.

## Or do it yourself

\`\`\`
npm run make       # a described film (film/film.json) to a finished video with sound, in out/
npm run preview    # watch the film in your browser; it updates when you save
npm run check      # find mistakes, with the fix for each
npm run draft      # a quick, small video in out/draft.mp4
npm run render     # the 1080p video in out/film.mp4
\`\`\`

Keep this folder out of OneDrive, Dropbox or iCloud while rendering: syncing locks the growing video file.
`;

/**
 * Creates a film folder. Returns { dir, page, template, files, installed }.
 * from: what package.json depends on (default: this kit's version from npm).
 */
export function createFilm(dir, { template = 'film', install = true, from = null, log = () => {} } = {}) {
  const t = templateName(template);
  const root = path.resolve(dir);
  if (fs.existsSync(root) && fs.readdirSync(root).length) throw new Error(`${root} already exists and is not empty. Choose a new folder name.`);
  const name = path.basename(root).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[._-]+|[._-]+$/g, '') || 'my-film';
  const filmDir = path.join(root, 'film');
  fs.mkdirSync(filmDir, { recursive: true });
  fs.cpSync(path.join(KIT_DIR, 'examples', t), filmDir, { recursive: true });

  const files = {
    'AGENTS.md': guideText(),
    'guide/API.md': guideText('api'),
    'guide/CUSTOM.md': guideText('custom'),
    // Claude Code and Gemini CLI read their own file names; both import AGENTS.md
    'CLAUDE.md': '@AGENTS.md\n',
    'GEMINI.md': '@./AGENTS.md\n',
    '.github/copilot-instructions.md': 'Read AGENTS.md in the project root and follow it: it explains how to make, check and render films with motion-kit.\n',
    'START-HERE.md': START_HERE(path.basename(root), t),
    '.gitignore': 'node_modules/\nout/\nframes/\n*.parts/\n*.tmp.mp4\n.mk-sfx/\n.make.json\n',
    'package.json': JSON.stringify({
      name,
      private: true,
      type: 'module',
      scripts: {
        make: 'motion-kit make film',
        'make:draft': 'motion-kit make film --preset draft',
        preview: 'motion-kit preview film/index.html',
        check: 'motion-kit check film/index.html',
        stills: 'motion-kit stills film/index.html --at 1,3,5 --out frames',
        draft: 'motion-kit render film/index.html --preset draft --out out/draft.mp4',
        render: 'motion-kit render film/index.html --preset standard --out out/film.mp4',
        doctor: 'motion-kit doctor --bench',
      },
      dependencies: { [KIT_NAME]: from || `^${KIT_VERSION}` },
    }, null, 2) + '\n',
  };
  for (const [rel, text] of Object.entries(files)) {
    const f = path.join(root, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  fs.mkdirSync(path.join(root, 'out'), { recursive: true });

  if (/[\\/](OneDrive[^\\/]*|Dropbox|iCloud ?Drive|Google Drive)[\\/]/i.test(root + path.sep)) {
    log(`Note: ${root} is in a cloud-synced folder. Syncing can lock a video while it renders: render the final outside it (see START-HERE.md).`);
  }
  let installed = false;
  if (install) {
    log('Installing motion-kit in the folder (a minute the first time)...');
    const r = spawnSync('npm', ['install', '--no-fund', '--no-audit'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
    installed = r.status === 0;
    if (!installed) log('npm install did not finish. Run "npm install" in the folder before rendering.');
  }
  return { dir: root, page: path.join(filmDir, 'index.html'), template: t, files: Object.keys(files), installed };
}
