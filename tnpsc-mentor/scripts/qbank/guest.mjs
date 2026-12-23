// Guest practice (build-docs/features/guest-practice.md): the "free test"
// buttons on paper and subject pages, and the one runner page they open,
// /questions/practise/?set=<set key>. The page holds no question: the runner
// draws 20 from /api/guest/quiz (server/src/routes/guest.ts), which counts the
// visitor's 3 free tests, and grades them at /api/guest/grade.

import { BASE, APP_ORIGIN, APP_REGISTER, APP_LOGIN, ORIGIN, page, esc, en, ta, both, one } from './render.mjs'

export const GUEST_PATH = `${BASE}/practise/`
// The API origin is baked in; a local build points it at the local server.
const API = process.env.QBANK_API_ORIGIN || APP_ORIGIN
const GUEST_TESTS = 3
const GUEST_SIZE = 20

const href = (set) => `${GUEST_PATH}?set=${encodeURIComponent(set)}`

/**
 * The "take a free test" block for a listing page. `choices` is one
 * { set, label, labelTa, count } per button; sets with too few questions are dropped.
 */
export function guestCta(choices) {
  const live = choices.filter((c) => c.count >= 10)
  if (!live.length) return ''
  return `<section class="gt-cta">
<div><b>${both(`Take a free ${GUEST_SIZE}-question test`, `இலவச ${GUEST_SIZE} வினாத் தேர்வு எழுதுங்க`)}</b>
<span>${both(`Your first ${GUEST_TESTS} tests need no sign-up. Score and explanations at the end.`, `முதல் ${GUEST_TESTS} தேர்வுகளுக்குப் பதிவு தேவையில்லை. முடிவில் மதிப்பெண்ணும் விளக்கங்களும்.`)}</span></div>
<div class="gt-btns">${live
    .map((c, i) => `<a class="btn ${i ? 'btn-ghost' : 'btn-brand'}" href="${esc(href(c.set))}">${one(c.label, c.labelTa)}</a>`)
    .join('')}</div>
</section>`
}

export const GUEST_CSS = `.gt-cta{display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between;
  background:var(--brand-soft);border-radius:var(--r-card);padding:18px 20px;margin:18px 0}
.gt-cta b{display:block;font-size:17px;margin:0 0 4px}
.gt-cta span{color:#4A3F7A;font-size:14.5px}
.gt-btns{display:flex;flex-wrap:wrap;gap:8px}
`

const CSS = `<link rel="stylesheet" href="${BASE}/katex/katex.min.css">
<style>
.gt-bar[hidden]{display:none}
.gt-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;background:var(--brand-soft);
  border-radius:var(--r-card);padding:14px 18px;margin:16px 0}
.gt-q{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);padding:16px 18px;margin:0 0 14px}
.gt-q legend{float:left;width:100%;padding:0;margin:0 0 10px;font-weight:700;line-height:1.5}
.gt-q legend+*{clear:both}
.gt-q p{margin:0 0 6px;white-space:pre-line}
.gt-fig{max-width:100%;height:auto;margin:6px 0 10px;border-radius:8px}
.gt-opt{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:0 0 8px;cursor:pointer}
.gt-opt input{margin-top:5px;accent-color:var(--brand)}
.gt-opt img{max-width:160px;height:auto;display:block}
.gt-opt.ok{border-color:var(--correct);background:var(--correct-soft)}
.gt-opt.bad{border-color:#E5484D;background:#FDECEC}
.gt-verdict{font-weight:700;margin:8px 0 0}
.gt-verdict.ok{color:var(--correct-ink)}
.gt-verdict.bad{color:#C0392B}
.gt-exp{margin:10px 0 0;padding:12px 14px;border-radius:12px;background:var(--gray-50);font-size:14.5px;overflow-x:auto}
.gt-score{background:var(--card);border:2px solid var(--brand);border-radius:var(--r-card);padding:18px;margin:0 0 16px;text-align:center}
.gt-score b{display:block;font-size:34px;color:var(--brand)}
.gt-actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:6px 0 20px}
.gt-msg{color:#C0392B;margin:8px 0 0}
.gt-signup{background:var(--brand-soft);border-radius:var(--r-card);padding:22px;margin:20px 0}
.gt-signup h2{margin:0 0 6px;font-size:20px}
.gt-signup p{margin:0 0 14px;color:#4A3F7A}
.gt-signup .row{display:flex;flex-wrap:wrap;gap:10px}
.gt-signup .btn,.gt-actions .btn{white-space:normal}
</style>`

const RUN = `<script src="${BASE}/katex/katex.min.js" defer></script>
<script src="${BASE}/katex/auto-render.min.js" defer></script>
<script>(function(){
var API=__API__,ORIGIN=__ORIGIN__,LABELS=__LABELS__,LIMIT=${GUEST_TESTS};
var SET=new URLSearchParams(location.search).get('set')||'';
var box=document.getElementById('gt'),bar=document.getElementById('gt-bar'),signup=document.getElementById('gt-signup');
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;}
// No Tamil (English-section questions): the English stays visible in every language mode.
function pair(t,e,ta,c){var w=el(t,c);w.appendChild(el('span',ta?'l-en':null,e));if(ta){var s=el('span','l-ta tamil',ta);s.lang='ta';w.appendChild(s);}return w;}
function say(e,ta){box.textContent='';box.appendChild(pair('p',e,ta,'gt-msg'));}
function track(ev){try{(window.dataLayer=window.dataLayer||[]).push({event:ev,guest_set:SET});}catch(_){}}
function math(n){if(window.renderMathInElement)try{renderMathInElement(n,{throwOnError:false,delimiters:[
  {left:'$$',right:'$$',display:true},{left:'\\\\[',right:'\\\\]',display:true},{left:'\\\\(',right:'\\\\)',display:false}]});}catch(_){}}
function api(path,body){return fetch(API+'/api/guest/'+path,{method:body?'POST':'GET',credentials:'include',
  headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined})
  .then(function(r){return r.json().catch(function(){return {};}).then(function(j){j.status=r.status;return j;});});}
function showSignup(why){box.textContent='';bar.hidden=true;signup.hidden=false;
  if(why){var p=document.getElementById('gt-why');p.textContent='';p.appendChild(why);}
  var h=signup.querySelector('h2');h.tabIndex=-1;h.focus();}
var lab=LABELS[SET];
if(!lab)return say('This test link is not valid. Pick a paper or subject to practise.','இந்தத் தேர்வு இணைப்பு சரியில்லை. ஒரு வினாத்தாளையோ பாடத்தையோ தேர்ந்தெடுங்கள்.');
document.getElementById('gt-set').appendChild(pair('span',lab[0],lab[1]));
var left=0;
// A signed-in visitor practises in the app (credits, history), never on the guest path.
fetch(API+'/api/auth/refresh',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:'{}'})
 .then(function(r){return r.ok?r.json():null;}).catch(function(){return null;})
 .then(function(s){
  if(s&&s.access_token){box.textContent='';var p=pair('p','You are signed in. Practise full papers with your progress saved in the app.','நீங்கள் உள்நுழைந்துள்ளீர்கள். செயலியில் முழு வினாத்தாள்களை எழுதுங்கள்; முன்னேற்றம் சேமிக்கப்படும்.');
    var a=el('a','btn btn-brand btn-lg');a.href=ORIGIN+'/test-arena/pyq';a.appendChild(pair('span','Open previous-year tests','முந்தைய ஆண்டு தேர்வுகளைத் திற'));
    box.appendChild(p);box.appendChild(a);return;}
  return api('status').then(function(st){
    if(st.status!==200)return say('Could not load the test. Please refresh the page.','தேர்வை ஏற்ற முடியவில்லை. பக்கத்தைப் புதுப்பிக்கவும்.');
    left=st.left;if(left<=0)return showSignup();
    setBar();box.textContent='';var b=el('button','btn btn-brand btn-lg');b.type='button';
    b.appendChild(pair('span','Start the test (${GUEST_SIZE} questions)','தேர்வைத் தொடங்கு (${GUEST_SIZE} வினாக்கள்)'));b.onclick=start;box.appendChild(b);});
 }).catch(function(){say('Could not load the test. Please refresh the page.','தேர்வை ஏற்ற முடியவில்லை. பக்கத்தைப் புதுப்பிக்கவும்.');});
function setBar(){var t=document.getElementById('gt-left');t.textContent='';
  t.appendChild(pair('b',left+' of '+LIMIT+' free tests left',LIMIT+' இலவசத் தேர்வுகளில் '+left+' மீதம்'));bar.hidden=false;}
function start(){say('Loading questions…','வினாக்கள் ஏற்றப்படுகின்றன…');box.firstChild.className='';
  api('quiz',{set:SET}).then(function(d){
    if(d.status===402)return showSignup();
    if(d.status===400&&d.error==='guest_cookie')return showSignup(pair('span','Your browser blocked the cookie that counts free tests, so please sign up to practise.','இலவசத் தேர்வுகளைக் கணக்கிடும் cookie-ஐ உங்கள் browser தடுத்துள்ளது; பயிற்சிக்கு பதிவு செய்யுங்கள்.'));
    if(d.status===429)return say('Too many free tests from this network today. Create a free account to keep practising.','இன்று இந்த இணையத்திலிருந்து அதிக இலவசத் தேர்வுகள். தொடர்ந்து பயிற்சி செய்ய இலவசக் கணக்கு தொடங்குங்க.');
    if(d.status!==200||!d.questions)return say('Could not load the test. Please try again.','தேர்வை ஏற்ற முடியவில்லை. மீண்டும் முயலவும்.');
    left=d.left;setBar();track('guest_test_start');render(d);
  }).catch(function(){say('Could not load the test. Please try again.','தேர்வை ஏற்ற முடியவில்லை. மீண்டும் முயலவும்.');});}
function render(d){box.textContent='';var form=el('form');form.noValidate=true;
  d.questions.forEach(function(q,i){var fs=el('fieldset','gt-q');fs.id='q-'+q.id;var lg=el('legend');
    lg.appendChild(pair('p',(i+1)+'. '+(q.question_text||''),q.question_text_ta?(i+1)+'. '+q.question_text_ta:''));fs.appendChild(lg);
    (Array.isArray(q.images)?q.images:[]).forEach(function(u){var im=el('img','gt-fig');im.src=u;im.alt='Figure for question '+(i+1);im.loading='lazy';fs.appendChild(im);});
    var oi=q.option_images&&typeof q.option_images==='object'?q.option_images:{};
    ['A','B','C','D','E'].forEach(function(k){var lk=k.toLowerCase(),txt=q['option_'+lk];if((txt==null||txt==='')&&!oi[k])return;
      var lb=el('label','gt-opt');lb.dataset.k=k;var inp=el('input');inp.type='radio';inp.name=q.id;inp.value=k;lb.appendChild(inp);
      lb.appendChild(el('b',null,k+')'));var w=el('span');if(txt)w.appendChild(pair('span',txt,q['option_'+lk+'_ta']));
      if(oi[k]){var im=el('img');im.src=oi[k];im.alt='Option '+k;im.loading='lazy';w.appendChild(im);}lb.appendChild(w);fs.appendChild(lb);});
    form.appendChild(fs);});
  var acts=el('div','gt-actions'),sub=el('button','btn btn-brand btn-lg');sub.type='submit';
  sub.appendChild(pair('span','Submit answers','விடைகளைச் சமர்ப்பி'));acts.appendChild(sub);var msg=el('p','gt-msg');msg.hidden=true;acts.appendChild(msg);form.appendChild(acts);
  var confirmed=false;
  form.addEventListener('submit',function(e){e.preventDefault();
    var answers={},n=0;d.questions.forEach(function(q){var p=form.querySelector('input[name="'+q.id+'"]:checked');if(p){answers[q.id]=p.value;n++;}});
    var miss=d.questions.length-n;
    if(miss&&!confirmed){confirmed=true;msg.textContent='';msg.appendChild(pair('span',miss+' unanswered. Press Submit again to finish anyway.',miss+' வினாக்களுக்கு விடையளிக்கவில்லை. முடிக்க மீண்டும் சமர்ப்பி அழுத்தவும்.'));msg.hidden=false;return;}
    sub.disabled=true;
    api('grade',{attempt:d.attempt,answers:answers}).then(function(g){
      if(g.status===410)return say('This test expired (3 hours). Start a new one.','இந்தத் தேர்வு காலாவதியானது (3 மணி நேரம்). புதியதைத் தொடங்குங்கள்.');
      if(g.status!==200){sub.disabled=false;msg.textContent='';msg.appendChild(pair('span','Could not submit. Please try again.','சமர்ப்பிக்க முடியவில்லை. மீண்டும் முயலவும்.'));msg.hidden=false;return;}
      track('guest_test_done');result(form,acts,g,answers);});});
  box.appendChild(form);math(form);window.scrollTo(0,box.offsetTop-80);}
function result(form,acts,g,answers){
  g.results.forEach(function(r){var fs=document.getElementById('q-'+r.id);if(!fs)return;var got=answers[r.id];
    fs.querySelectorAll('.gt-opt').forEach(function(lb){lb.querySelector('input').disabled=true;
      if(lb.dataset.k===r.answer)lb.classList.add('ok');else if(lb.dataset.k===got)lb.classList.add('bad');});
    fs.appendChild(got===r.answer?pair('p','Correct','சரி','gt-verdict ok')
      :pair('p',(got?'Wrong':'Not answered')+'. Correct answer: '+r.answer,(got?'தவறு':'விடையளிக்கவில்லை')+'. சரியான விடை: '+r.answer,'gt-verdict bad'));
    if(r.explanation||r.explanation_ta){var ex=el('div','gt-exp');ex.appendChild(pair('p',r.explanation||r.explanation_ta,r.explanation_ta));fs.appendChild(ex);math(ex);}});
  var s=el('div','gt-score');s.appendChild(el('b',null,g.correct+' / '+g.total));s.appendChild(pair('span','Your score','உங்கள் மதிப்பெண்'));
  box.insertBefore(s,box.firstChild);acts.textContent='';
  if(left>0){var again=el('button','btn btn-brand btn-lg');again.type='button';
    again.appendChild(pair('span','Take another test ('+left+' free left)','இன்னொரு தேர்வு ('+left+' இலவசம் மீதம்)'));again.onclick=start;acts.appendChild(again);
    var reg=el('a','btn btn-ghost btn-lg');reg.href=${JSON.stringify(APP_REGISTER)};reg.appendChild(pair('span','Create a free account','இலவசக் கணக்கு தொடங்குங்க'));acts.appendChild(reg);}
  else{track('guest_limit_hit');signup.hidden=false;acts.appendChild(signup);}
  s.scrollIntoView({behavior:'smooth',block:'center'});}
})();</script>`

/** The runner page. `labels` maps every set key to [English, Tamil] names. */
export function guestRunnerPage(labels) {
  return page({
    title: 'Free TNPSC practice test (20 questions) | TNPSC Mentors',
    description: 'Take a free 20-question TNPSC previous-year practice test in Tamil and English, with your score and explanations at the end.',
    path: GUEST_PATH,
    noindex: true,
    crumbs: [{ name: 'Home', path: '/' }, { name: 'Free practice test', path: GUEST_PATH }],
    body: `${CSS}
<section class="hero">
<p class="eyebrow" id="gt-set"></p>
<h1>${en('Free practice test')}${ta('இலவசப் பயிற்சித் தேர்வு')}</h1>
<p class="lede">${both(
      `${GUEST_SIZE} questions from real TNPSC papers, in Tamil and English. Answer, submit, then see your score and an explanation for every question.`,
      `உண்மையான TNPSC வினாத்தாள்களிலிருந்து ${GUEST_SIZE} வினாக்கள், தமிழ் மற்றும் ஆங்கிலத்தில். விடையளித்துச் சமர்ப்பித்தால், மதிப்பெண்ணும் ஒவ்வொரு வினாவுக்கும் விளக்கமும் கிடைக்கும்.`,
    )}</p>
</section>
<div class="gt-bar" id="gt-bar" hidden><span id="gt-left"></span>
<span>${both('No sign-up needed for these.', 'இவற்றுக்குப் பதிவு தேவையில்லை.')}</span></div>
<div id="gt"><noscript>${both('Turn on JavaScript to take the test.', 'தேர்வு எழுத JavaScript-ஐ இயக்குங்கள்.')}</noscript></div>
<section class="gt-signup" id="gt-signup" hidden aria-labelledby="gt-signup-h">
<h2 id="gt-signup-h">${both(`You have used your ${GUEST_TESTS} free tests`, `உங்கள் ${GUEST_TESTS} இலவசத் தேர்வுகளையும் எழுதிவிட்டீர்கள்`)}</h2>
<p id="gt-why">${both('Create a free account to keep practising. Your scores and weak topics are saved, and you get free credits every day.', 'தொடர்ந்து பயிற்சி செய்ய இலவசக் கணக்கு தொடங்குங்க. உங்கள் மதிப்பெண்களும் பலவீனமான பகுதிகளும் சேமிக்கப்படும்; ஒவ்வொரு நாளும் இலவச credits கிடைக்கும்.')}</p>
<div class="row">
<a class="btn btn-brand btn-lg" href="${esc(APP_REGISTER)}">${one('Create a free account', 'இலவசக் கணக்கு தொடங்குங்க')}</a>
<a class="btn btn-ghost btn-lg" href="${esc(APP_LOGIN)}">${one('Log in', 'உள்நுழை')}</a>
</div>
</section>
${RUN.replace('__API__', JSON.stringify(API)).replace('__ORIGIN__', JSON.stringify(ORIGIN)).replace('__LABELS__', JSON.stringify(labels).replace(/</g, '\\u003c'))}`,
  })
}
