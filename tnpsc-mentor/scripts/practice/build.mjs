// Builds the public practice pages for every topic in server/content/practice/:
//   public/practicemcq-<slug>/index.html   the quiz
//   public/notespdf-<slug>/index.html      the notes + PDF download
//   node scripts/practice/build.mjs
//
// Static pages in the site's chrome (scripts/qbank/render.mjs). Neither page
// contains a question, an answer or the PDF: after sign-in the page fetches
// them from /api/practice/<slug>/… (server/src/routes/practice.ts), so a free
// account is required for the quiz and the download. nginx serves these files
// before the SPA (`try_files $uri $uri/index.html …`); after sign-in the SPA
// hands these paths back to the browser (StaticPageFallback in App.tsx).
// Add each new topic's two URLs to public/sitemap.xml.

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ORIGIN, APP_ORIGIN, APP_LOGIN, APP_REGISTER, page, esc, en, ta, both, one,
} from '../qbank/render.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const CONTENT = join(ROOT, 'server/content/practice')
const quizPath = (slug) => `/practicemcq-${slug}`
const notesPath = (slug) => `/notespdf-${slug}`
const HOME = { name: 'Home', path: '/' }

const CSS = `<style>
.pq-gate{background:var(--brand-soft);border-radius:var(--r-card);padding:22px;margin:20px 0}
.pq-gate h2{margin:0 0 6px;font-size:20px}
.pq-gate p{margin:0 0 14px;color:#4A3F7A}
.pq-gate .row{display:flex;flex-wrap:wrap;gap:10px}
.pq-wait{color:var(--ink2);margin:20px 0}
.pq-q{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);padding:16px 18px;margin:0 0 14px;
  box-shadow:var(--shadow-pill)}
.pq-q legend{float:left;width:100%;display:flex;gap:6px;padding:0;margin:0 0 10px;font-weight:700;line-height:1.5}
.pq-q legend+*{clear:both}
.pq-stem p{margin:0 0 6px}
.pq-stem table{border-collapse:collapse;margin:6px 0 10px;font-size:14.5px}
.pq-stem td{border:1px solid var(--line);padding:5px 10px;vertical-align:top}
.pq-opt{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);border-radius:12px;
  padding:10px 12px;margin:0 0 8px;cursor:pointer}
.pq-opt:hover{border-color:rgb(110 79 232 / .4)}
.pq-opt input{margin-top:5px;accent-color:var(--brand)}
.pq-opt b{min-width:1.4em}
.pq-opt.ok{border-color:var(--correct);background:var(--correct-soft)}
.pq-opt.bad{border-color:#E5484D;background:#FDECEC}
.pq-exp{margin:10px 0 0;padding:12px 14px;border-radius:12px;background:var(--gray-50);font-size:14.5px}
.pq-verdict{font-weight:700;margin:8px 0 0}
.pq-verdict.ok{color:var(--correct-ink)}
.pq-verdict.bad{color:#C0392B}
.pq-score{background:var(--card);border:2px solid var(--brand);border-radius:var(--r-card);padding:18px;margin:0 0 16px;text-align:center}
.pq-score b{display:block;font-size:34px;color:var(--brand);font-family:'Plus Jakarta Sans',sans-serif}
.pq-src{display:inline-block;margin:0 0 8px;padding:2px 10px;border-radius:999px;background:var(--brand-soft,#efeafe);color:var(--brand);font-size:12px;font-weight:600}
.pq-saved{margin:8px 0 0;font-size:13px;color:var(--ink2)}
.pq-actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:6px 0 20px}
.pq-slides{display:grid;gap:14px;margin:18px 0}
.pq-slides img{width:100%;height:auto;border-radius:14px;border:1px solid var(--line)}
.pq-next{display:block;background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);padding:16px 18px;margin:18px 0;font-weight:700}
.pq-msg{color:#C0392B;margin:8px 0 0}
</style>`

/** Shown until the script finds a session; also what a visitor without JS sees. */
function gate(path, kind) {
  const what = kind === 'quiz'
    ? ['Log in to take this quiz', 'இந்த வினாடி வினாவை எழுத உள்நுழையுங்கள்']
    : ['Log in to download the notes', 'குறிப்புகளைப் பதிவிறக்க உள்நுழையுங்கள்']
  return `<div class="pq-gate" id="pq-gate">
<h2>${both(what[0], what[1])}</h2>
<p>${both('It’s free. A TNPSC Mentors account is all you need.', 'இலவசம். TNPSC Mentors கணக்கு இருந்தால் போதும்.')}</p>
<div class="row">
<a class="btn btn-brand btn-lg" href="${esc(APP_LOGIN)}">${one('Log in', 'உள்நுழை')}</a>
<a class="btn btn-ghost btn-lg" href="${esc(APP_REGISTER)}">${one('Create a free account', 'இலவசக் கணக்கு தொடங்குங்க')}</a>
</div>
</div>
<p class="pq-wait" id="pq-wait" hidden>${one('Checking your sign-in…', 'உள்நுழைவைச் சரிபார்க்கிறது…')}</p>`
}

/** Finds the session (the refresh cookie on the app host, as the archive's explanation unlock does), then hands the token to `run`. */
const session = (slug, run) => `<script>(function(){
var API=${JSON.stringify(APP_ORIGIN)},SLUG=${JSON.stringify(slug)};
var gate=document.getElementById('pq-gate'),wait=document.getElementById('pq-wait');
gate.hidden=true;wait.hidden=false;
function signedOut(){wait.hidden=true;gate.hidden=false;}
function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function pair(tag,enT,taT,cls){var w=el(tag,cls);w.appendChild(el('span','l-en',enT));
  if(taT){var t=el('span','l-ta tamil',taT);t.lang='ta';w.appendChild(t);}return w;}
fetch(API+'/api/auth/refresh',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:'{}'})
 .then(function(r){return r.ok?r.json():null;})
 .then(function(s){if(!s||!s.access_token)return signedOut();wait.hidden=true;(${run})(s.access_token);})
 .catch(signedOut);
})();</script>`

// ─── Quiz ────────────────────────────────────────────────────────────────────

const QUIZ_RUN = `function(TOKEN){
var box=document.getElementById('pq-quiz');
fetch(API+'/api/practice/'+SLUG+'/quiz',{headers:{Authorization:'Bearer '+TOKEN}})
 .then(function(r){if(!r.ok)throw r;return r.json();})
 .then(render)
 .catch(function(){box.appendChild(pair('p','Could not load the quiz. Please refresh the page.','வினாடி வினாவை ஏற்ற முடியவில்லை. பக்கத்தைப் புதுப்பிக்கவும்.','pq-msg'));});
function stem(lines,lang){var d=el('div','pq-stem '+(lang==='ta'?'l-ta tamil':'l-en'));if(lang==='ta')d.lang='ta';var tb=null;
  lines.forEach(function(l){
    if(l.indexOf('\\t')>=0){if(!tb){tb=el('table');d.appendChild(tb);}var tr=el('tr');
      l.split(/\\t+/).forEach(function(c){if(c.trim())tr.appendChild(el('td',null,c.trim()));});tb.appendChild(tr);}
    else{tb=null;d.appendChild(el('p',null,l));}});
  return d;}
var STARTED=Date.now();
function render(t){
  STARTED=Date.now();
  var qs=t.questions,form=el('form');form.noValidate=true;
  qs.forEach(function(q){
    var fs=el('fieldset','pq-q');fs.id='q'+q.n;
    var lg=el('legend'),w=el('div');lg.appendChild(el('span',null,q.n+'.'));
    w.appendChild(stem(q.en.stem.slice(0,1),'en'));w.appendChild(stem(q.ta.stem.slice(0,1),'ta'));lg.appendChild(w);fs.appendChild(lg);
    if(q.source)fs.appendChild(el('p','pq-src',q.source));
    if(q.en.stem.length>1)fs.appendChild(stem(q.en.stem.slice(1),'en'));
    if(q.ta.stem.length>1)fs.appendChild(stem(q.ta.stem.slice(1),'ta'));
    ['A','B','C','D'].forEach(function(k){
      var lab=el('label','pq-opt');lab.dataset.k=k;var inp=el('input');inp.type='radio';inp.name='q'+q.n;inp.value=k;
      lab.appendChild(inp);lab.appendChild(el('b',null,k+')'));lab.appendChild(pair('span',q.en.options[k],q.ta.options[k]));fs.appendChild(lab);});
    form.appendChild(fs);});
  var acts=el('div','pq-actions'),sub=el('button','btn btn-brand btn-lg');sub.type='submit';
  sub.appendChild(pair('span','Submit answers','விடைகளைச் சமர்ப்பி'));acts.appendChild(sub);
  var msg=el('p','pq-msg');msg.hidden=true;acts.appendChild(msg);form.appendChild(acts);
  var confirmed=false;
  form.addEventListener('submit',function(e){e.preventDefault();
    var left=qs.filter(function(q){return !form.querySelector('input[name=q'+q.n+']:checked');}).length;
    if(left&&!confirmed){confirmed=true;msg.textContent='';msg.appendChild(pair('span',
      left+' unanswered. Press Submit again to finish anyway.',left+' வினாக்களுக்கு விடையளிக்கவில்லை. முடிக்க மீண்டும் சமர்ப்பி அழுத்தவும்.'));msg.hidden=false;return;}
    grade(form,qs,acts);});
  box.appendChild(form);}
function grade(form,qs,acts){
  var score=0;
  qs.forEach(function(q){
    var fs=document.getElementById('q'+q.n),pick=form.querySelector('input[name=q'+q.n+']:checked'),got=pick&&pick.value;
    if(got===q.answer)score++;
    fs.querySelectorAll('.pq-opt').forEach(function(lab){lab.querySelector('input').disabled=true;
      if(lab.dataset.k===q.answer)lab.classList.add('ok');else if(lab.dataset.k===got)lab.classList.add('bad');});
    fs.appendChild(got===q.answer?pair('p','Correct','சரி','pq-verdict ok')
      :pair('p',(got?'Wrong':'Not answered')+'. Correct answer: '+q.answer,(got?'தவறு':'விடையளிக்கவில்லை')+'. சரியான விடை: '+q.answer,'pq-verdict bad'));
    if(q.en.explanation){var ex=el('div','pq-exp');ex.appendChild(pair('p',q.en.explanation,q.ta.explanation));fs.appendChild(ex);}});
  var s=el('div','pq-score');s.appendChild(el('b',null,score+' / '+qs.length));
  s.appendChild(pair('span','Your score','உங்கள் மதிப்பெண்'));box.insertBefore(s,box.firstChild);
  acts.textContent='';var again=el('button','btn btn-ghost btn-lg');again.type='button';
  again.appendChild(pair('span','Take it again','மீண்டும் எழுது'));again.onclick=function(){box.textContent='';render({questions:qs});window.scrollTo(0,box.offsetTop-80);};
  acts.appendChild(again);s.scrollIntoView({behavior:'smooth',block:'center'});
  save(form,qs,s);}
// Records the attempt in the app (history, Insights, streak). The token is from page load, so a 401 after a long sitting gets one fresh token and a retry.
function save(form,qs,s){
  var answers={};qs.forEach(function(q){var p=form.querySelector('input[name=q'+q.n+']:checked');if(p)answers[q.n]=p.value;});
  if(!Object.keys(answers).length)return;
  var body=JSON.stringify({answers:answers,time_taken_seconds:Math.round((Date.now()-STARTED)/1000)});
  var note=el('p','pq-saved');s.appendChild(note);
  function post(){return fetch(API+'/api/practice/'+SLUG+'/submit',{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+TOKEN},body:body});}
  post().then(function(r){if(r.status!==401)return r;
      return fetch(API+'/api/auth/refresh',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:'{}'})
        .then(function(x){return x.ok?x.json():null;}).then(function(x){if(!x||!x.access_token)return r;TOKEN=x.access_token;return post();});})
   .then(function(r){note.appendChild(r.ok?pair('span','Saved to your TNPSC Mentors progress','உங்கள் TNPSC Mentors முன்னேற்றத்தில் சேமிக்கப்பட்டது')
      :pair('span','Could not save this attempt to your progress','இந்த முயற்சியை உங்கள் முன்னேற்றத்தில் சேமிக்க முடியவில்லை'));})
   .catch(function(){note.appendChild(pair('span','Could not save this attempt to your progress','இந்த முயற்சியை உங்கள் முன்னேற்றத்தில் சேமிக்க முடியவில்லை'));});}
}`

function quizPage(t) {
  const path = quizPath(t.slug)
  const n = t.questions.length
  const hasExp = t.questions.every((q) => q.en.explanation)
  return page({
    title: `${t.title}: TNPSC Practice MCQ (${n} Questions) | TNPSC Mentors`,
    description: `Free TNPSC practice quiz on ${t.title}: ${n} exam-style questions in English and Tamil, with answers${hasExp ? ' and explanations' : ''}. Log in with a free account to attempt it.`,
    path,
    crumbs: [HOME, { name: `${t.title}: Practice MCQ`, path }],
    body: `${CSS}
<section class="hero">
<p class="eyebrow">${both(`Free practice quiz · ${n} questions`, `இலவசப் பயிற்சி · ${n} வினாக்கள்`)}</p>
<h1>${en(esc(`${t.title}: Practice MCQ`))}${ta(esc(`${t.title_ta}: பயிற்சி வினாக்கள்`))}</h1>
<p class="lede">${hasExp ? both(
      'TNPSC-style questions in English and Tamil: statements, match the following, assertion-reason and chronology. Answer all, submit, then see your score with an explanation for every question.',
      'ஆங்கிலம் மற்றும் தமிழில் TNPSC பாணி வினாக்கள்: கூற்றுகள், பொருத்துக, கூற்று-காரணம், காலவரிசை. அனைத்துக்கும் விடையளித்து சமர்ப்பித்தால், ஒவ்வொரு வினாவுக்கும் விளக்கத்துடன் மதிப்பெண் கிடைக்கும்.',
    ) : both(
      'TNPSC-style questions in English and Tamil, many from past TNPSC exams. Answer all, submit, then see your score and the correct answer for every question.',
      'ஆங்கிலம் மற்றும் தமிழில் TNPSC பாணி வினாக்கள், பல முந்தைய TNPSC தேர்வுகளிலிருந்து. அனைத்துக்கும் விடையளித்து சமர்ப்பித்தால், ஒவ்வொரு வினாவுக்கும் சரியான விடையுடன் மதிப்பெண் கிடைக்கும்.',
    )}</p>
</section>
${gate(path, 'quiz')}
<div id="pq-quiz"></div>
<a class="pq-next" href="${notesPath(t.slug)}">${both(`Study first: ${t.title} notes (PDF) →`, `முதலில் படிக்க: ${t.title_ta} குறிப்புகள் (PDF) →`)}</a>
${session(t.slug, QUIZ_RUN)}`,
  })
}

// ─── Notes ───────────────────────────────────────────────────────────────────

const NOTES_RUN = `function(TOKEN){
var btn=document.getElementById('pq-dl'),msg=document.getElementById('pq-dlmsg');btn.hidden=false;
btn.addEventListener('click',function(){
  btn.disabled=true;msg.hidden=true;
  fetch(API+'/api/practice/'+SLUG+'/notes.pdf',{headers:{Authorization:'Bearer '+TOKEN}})
   .then(function(r){if(!r.ok)throw r;return r.blob();})
   .then(function(b){var u=URL.createObjectURL(b),a=el('a');a.href=u;a.download='TNPSCMentors-'+SLUG+'-notes.pdf';
     document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u);},60000);})
   .catch(function(){msg.hidden=false;})
   .then(function(){btn.disabled=false;});});
}`

function notesPage(t) {
  const path = notesPath(t.slug)
  const mb = (t.pdf_bytes / 1e6).toFixed(1)
  const slides = Array.from({ length: t.preview_slides }, (_, i) =>
    `<img src="${path}/slide-${i + 1}.webp" width="1280" height="720" alt="${esc(`${t.title} notes, slide ${i + 1}`)}"${i ? ' loading="lazy"' : ''}>`,
  ).join('\n')
  return page({
    title: `${t.title}: TNPSC Notes PDF (Tamil & English) | TNPSC Mentors`,
    description: `${t.title} study notes for TNPSC in Tamil and English: ${t.pdf_pages} slides as a PDF. Log in with a free account to download.`,
    path,
    crumbs: [HOME, { name: `${t.title}: Notes PDF`, path }],
    body: `${CSS}
<section class="hero">
<p class="eyebrow">${both(`Notes PDF · ${t.pdf_pages} slides · ${mb} MB`, `குறிப்புகள் PDF · ${t.pdf_pages} பக்கங்கள் · ${mb} MB`)}</p>
<h1>${en(esc(`${t.title}: Notes PDF`))}${ta(esc(`${t.title_ta}: குறிப்புகள் PDF`))}</h1>
<p class="lede">${both(
      'Exam-focused notes in Tamil and English, one topic per slide. Preview the first slides below; log in to download the full PDF.',
      'தமிழ் மற்றும் ஆங்கிலத்தில் தேர்வுக்கான குறிப்புகள், ஒவ்வொரு பக்கத்திலும் ஒரு தலைப்பு. முதல் சில பக்கங்களைக் கீழே பாருங்கள்; முழு PDF-ஐப் பதிவிறக்க உள்நுழையுங்கள்.',
    )}</p>
</section>
${gate(path, 'notes')}
<div class="pq-actions">
<button type="button" class="btn btn-brand btn-lg" id="pq-dl" hidden>${one(`Download PDF (${mb} MB)`, `PDF பதிவிறக்கு (${mb} MB)`)}</button>
<p class="pq-msg" id="pq-dlmsg" hidden>${both('The download failed. Please try again.', 'பதிவிறக்கம் தோல்வியடைந்தது. மீண்டும் முயலவும்.')}</p>
</div>
<h2 class="sec">${both(`Preview: first ${t.preview_slides} of ${t.pdf_pages} slides`, `முன்னோட்டம்: ${t.pdf_pages} பக்கங்களில் முதல் ${t.preview_slides}`)}</h2>
<div class="pq-slides">
${slides}
</div>
${t.questions.length ? `<a class="pq-next" href="${quizPath(t.slug)}">${both(`Test yourself: ${t.title} practice MCQ →`, `உங்களைச் சோதியுங்கள்: ${t.title_ta} பயிற்சி வினாக்கள் →`)}</a>` : ''}
${session(t.slug, NOTES_RUN)}`,
  })
}

// ─── Write ───────────────────────────────────────────────────────────────────

const topics = readdirSync(CONTENT).filter((f) => f.endsWith('.json'))
for (const f of topics) {
  const t = JSON.parse(readFileSync(join(CONTENT, f), 'utf8'))
  const pages = t.questions.length ? [[quizPath(t.slug), quizPage(t)]] : [] // notes-only topics have no quiz page
  for (const [path, html] of [...pages, [notesPath(t.slug), notesPage(t)]]) {
    // The questions must never ship in the public page.
    for (const q of t.questions) {
      for (const secret of [q.en.stem[0], q.ta.stem[0], q.en.explanation].filter(Boolean)) {
        if (html.includes(esc(secret)) || html.includes(secret)) throw new Error(`${path}: Q${q.n} leaked into the page`)
      }
    }
    const dir = join(ROOT, 'public', path.slice(1))
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'index.html'), html)
    console.log(`${ORIGIN}${path}`)
  }
}
