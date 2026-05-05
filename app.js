/* iwan4bar Practice PWA */
const STATE_KEY = 'iwan4bar.state.v1';
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const App = {
  questions: [],
  byId: new Map(),
  tags: new Set(),
  state: { progress: {}, starred: {}, mistakes: {} },
  session: null,
  current: null,

  async init() {
    this.loadState();
    try {
      const res = await fetch('questions.json', { cache: 'force-cache' });
      const data = await res.json();
      this.questions = data.map((q, i) => ({ ...q, idx: q.idx ?? i, tag: extractTag(q.question) }));
      this.questions.forEach(q => {
        this.byId.set(q.idx, q);
        if (q.tag) this.tags.add(q.tag);
      });
    } catch (e) {
      $('#screen-loading').innerHTML = '<div class="card">Could not load questions.json. Make sure it\'s in the same folder.</div>';
      console.error(e);
      return;
    }
    this.populateFilters();
    this.bind();
    this.show('home');
    this.renderStats();
    this.registerSW();
  },

  loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (raw) Object.assign(this.state, JSON.parse(raw));
    } catch {}
  },
  saveState() {
    localStorage.setItem(STATE_KEY, JSON.stringify(this.state));
  },

  populateFilters() {
    const sel = $('#filter-tag');
    const tags = Array.from(this.tags).sort();
    for (const t of tags) {
      const opt = document.createElement('option');
      opt.value = t; opt.textContent = t;
      sel.appendChild(opt);
    }
  },

  bind() {
    $$('.mode').forEach(b => b.addEventListener('click', () => this.start(b.dataset.mode)));
    $('#btn-reset').addEventListener('click', () => {
      if (confirm('Reset all progress, mistakes and stars?')) {
        this.state = { progress: {}, starred: {}, mistakes: {} };
        this.saveState();
        this.renderStats();
      }
    });
    $('#btn-quit').addEventListener('click', () => this.show('home'));
    $('#btn-result-back').addEventListener('click', () => this.show('home'));
    $('#btn-skip').addEventListener('click', () => this.next());
    $('#btn-submit').addEventListener('click', () => this.submit());
    $('#btn-next').addEventListener('click', () => this.next());
    $('#btn-star').addEventListener('click', () => this.toggleStar());
    document.addEventListener('keydown', (e) => {
      if ($('#screen-quiz').classList.contains('hidden')) return;
      if (e.key === 'Enter') {
        if (!$('#btn-next').classList.contains('hidden')) this.next();
        else this.submit();
      }
    });
  },

  start(mode) {
    let pool = this.questions.slice();
    const tag = $('#filter-tag').value;
    const type = $('#filter-type').value;
    const order = $('#filter-order').value;
    const limit = parseInt($('#filter-limit').value, 10);

    if (tag) pool = pool.filter(q => q.tag === tag);
    if (type) pool = pool.filter(q => q.type === type);
    if (mode === 'mistakes') pool = pool.filter(q => this.state.mistakes[q.idx]);
    if (mode === 'starred') pool = pool.filter(q => this.state.starred[q.idx]);

    if (pool.length === 0) {
      alert('No questions match this selection.');
      return;
    }

    if (order === 'shuffle') shuffle(pool);
    if (limit > 0) pool = pool.slice(0, limit);

    this.session = {
      mode,
      questions: pool,
      cursor: 0,
      results: [], // {idx, correct, picked}
      revealed: false,
      reveal: mode === 'practice' || mode === 'mistakes' || mode === 'starred',
    };
    this.show('quiz');
    this.render();
  },

  render() {
    const s = this.session;
    if (!s) return;
    if (s.cursor >= s.questions.length) return this.finish();
    const q = s.questions[s.cursor];
    this.current = q;
    s.revealed = false;

    $('#q-progress').textContent = `Q ${s.cursor + 1} / ${s.questions.length}`;
    $('#q-tag').textContent = q.tag || '';
    $('#q-tag').classList.toggle('hidden', !q.tag);
    $('#q-type').textContent = q.type;
    $('#btn-star').classList.toggle('starred', !!this.state.starred[q.idx]);
    $('#q-text').textContent = stripBlank(q.question);

    const form = $('#q-form');
    form.innerHTML = '';
    if (q.type === 'BLANK') {
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'blank-input';
      inp.placeholder = 'Type your answer';
      inp.autocomplete = 'off';
      inp.spellcheck = false;
      form.appendChild(inp);
      const hint = document.createElement('div');
      hint.className = 'blank-hint';
      hint.textContent = 'Tip: matching is case-insensitive and ignores punctuation.';
      form.appendChild(hint);
      setTimeout(() => inp.focus(), 30);
    } else {
      const inputType = q.type === 'MSQ' ? 'checkbox' : 'radio';
      q.options.forEach((opt) => {
        const lab = document.createElement('label');
        lab.className = 'opt';
        lab.innerHTML = `<input type="${inputType}" name="opt" value="${opt.id}"><span class="otext"></span>`;
        lab.querySelector('.otext').textContent = opt.text;
        form.appendChild(lab);
      });
    }
    $('#q-feedback').classList.add('hidden');
    $('#btn-next').classList.add('hidden');
    $('#btn-submit').classList.remove('hidden');
    $('#btn-skip').classList.toggle('hidden', s.mode === 'exam');
  },

  submit() {
    const s = this.session;
    if (!s || s.revealed) return;
    const q = this.current;
    let picked, isCorrect;

    if (q.type === 'BLANK') {
      const val = $('.blank-input').value.trim();
      if (!val) { alert('Type an answer or click Skip.'); return; }
      picked = [val];
      const expected = q.correct
        .map(id => (q.options.find(o => o.id === id) || {}).text || '')
        .filter(Boolean);
      isCorrect = expected.some(t => normalize(t) === normalize(val));
    } else {
      const sel = Array.from($('#q-form').querySelectorAll('input:checked')).map(i => i.value);
      if (!sel.length) { alert('Pick at least one option.'); return; }
      picked = sel;
      isCorrect = setEq(sel, q.correct);
      // visual reveal
      $$('#q-form .opt').forEach(lab => {
        const id = lab.querySelector('input').value;
        lab.classList.add('disabled');
        if (q.correct.includes(id)) lab.classList.add('correct');
        else if (sel.includes(id)) lab.classList.add('wrong');
      });
    }

    s.results.push({ idx: q.idx, correct: isCorrect, picked });
    s.revealed = true;
    this.recordResult(q, isCorrect);

    if (s.reveal) {
      const fb = $('#q-feedback');
      fb.classList.remove('hidden');
      if (isCorrect) {
        fb.className = 'feedback good';
        fb.textContent = 'Correct.';
      } else {
        fb.className = 'feedback bad';
        const correctTexts = q.correct
          .map(id => (q.options.find(o => o.id === id) || {}).text || id)
          .join(' / ');
        fb.textContent = 'Incorrect. Correct answer: ' + correctTexts;
      }
      $('#btn-submit').classList.add('hidden');
      $('#btn-next').classList.remove('hidden');
    } else {
      this.next();
    }
    this.renderStats();
  },

  recordResult(q, isCorrect) {
    const p = this.state.progress[q.idx] || { seen: 0, right: 0, wrong: 0 };
    p.seen += 1;
    if (isCorrect) {
      p.right += 1;
      delete this.state.mistakes[q.idx];
    } else {
      p.wrong += 1;
      this.state.mistakes[q.idx] = true;
    }
    this.state.progress[q.idx] = p;
    this.saveState();
  },

  next() {
    const s = this.session;
    if (!s) return;
    if (!s.revealed && s.mode !== 'exam') {
      // skip without recording
    } else if (!s.revealed && s.mode === 'exam') {
      // exam mode: must submit; treat empty as skip-record
      s.results.push({ idx: this.current.idx, correct: false, picked: [] });
    }
    s.cursor += 1;
    if (s.cursor >= s.questions.length) return this.finish();
    this.render();
  },

  finish() {
    const s = this.session;
    const total = s.results.length;
    const right = s.results.filter(r => r.correct).length;
    const wrong = total - right;
    const pct = total ? Math.round((right / total) * 100) : 0;

    $('#result-summary').innerHTML = `
      <div class="stat"><b>${total}</b><span>Answered</span></div>
      <div class="stat"><b>${right}</b><span>Correct</span></div>
      <div class="stat"><b>${wrong}</b><span>Wrong</span></div>
      <div class="stat"><b>${pct}%</b><span>Score</span></div>
    `;
    const list = $('#result-list');
    list.innerHTML = '';
    s.results.forEach((r) => {
      const q = this.byId.get(r.idx);
      const div = document.createElement('div');
      div.className = 'result-item ' + (r.correct ? 'good' : 'bad');
      const pickedText = (r.picked || []).map(p => {
        if (q.type === 'BLANK') return p;
        return (q.options.find(o => o.id === p) || {}).text || p;
      }).join(' | ');
      const correctText = q.correct.map(id => (q.options.find(o => o.id === id) || {}).text || id).join(' | ');
      div.innerHTML = '<div class="q"></div><div class="a"></div>';
      div.querySelector('.q').textContent = stripBlank(q.question);
      div.querySelector('.a').textContent = (r.correct ? 'Your answer: ' : 'Your answer: ') + (pickedText || '(none)') + (r.correct ? '' : ' — Correct: ' + correctText);
      list.appendChild(div);
    });
    this.show('result');
  },

  toggleStar() {
    if (!this.current) return;
    const idx = this.current.idx;
    if (this.state.starred[idx]) delete this.state.starred[idx];
    else this.state.starred[idx] = true;
    this.saveState();
    $('#btn-star').classList.toggle('starred', !!this.state.starred[idx]);
  },

  show(name) {
    $$('.screen').forEach(s => s.classList.add('hidden'));
    const id = name === 'home' ? 'screen-home'
      : name === 'quiz' ? 'screen-quiz'
      : name === 'result' ? 'screen-result' : 'screen-loading';
    $('#' + id).classList.remove('hidden');
  },

  renderStats() {
    const total = this.questions.length;
    const seen = Object.keys(this.state.progress).length;
    const mistakes = Object.keys(this.state.mistakes).length;
    const starred = Object.keys(this.state.starred).length;
    $('#stats').textContent = `${seen}/${total} seen · ${mistakes} to review · ${starred} starred`;
  },

  registerSW() {
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }
};

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function setEq(a, b) {
  if (a.length !== b.length) return false;
  const sa = new Set(a);
  return b.every(x => sa.has(x));
}
function normalize(s) {
  return (s || '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '').trim();
}
function extractTag(text) {
  const m = (text || '').match(/^\s*\(([^)]+)\)/);
  return m ? m[1].trim() : '';
}
function stripBlank(text) {
  return (text || '').replace(/<blank[^>]*>\s*<\/blank>/gi, '_____');
}

document.addEventListener('DOMContentLoaded', () => App.init());
