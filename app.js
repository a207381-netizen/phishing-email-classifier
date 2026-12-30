const $ = id => document.getElementById(id);
const subject = $('subject'), body = $('text'), result = $('result');
const initial = result.innerHTML;
const sample = 'Hi team, please review the agenda for our meeting tomorrow and bring your project notes.';
const addition = ' Click here to verify your account and password immediately.';
let pending;
function reset() {
  pending?.abort(); pending=null; document.getElementById("submit").disabled=false;
  result.className = '';
  result.innerHTML = initial;
  $('error').textContent = '';
  $('count').textContent = Array.from(body.value).length.toLocaleString() + ' / 60,000';
}
for (const input of [subject, body]) input.oninput = reset;
$('clear').onclick = () => {subject.value = body.value = ''; reset(); body.focus()};
for (const id of ['original','changed']) {
  $(id).onclick = () => {
    subject.value = 'Project meeting';
    body.value = sample + (id === 'changed' ? addition : '');
    reset();
    $('form').requestSubmit();
  };
}
function add(parent, tag, text, cls='') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = cls;
  parent.append(node);
  return node;
}
function fmt(n) {
  return (n > 0 ? '+' : '') + (n && Math.abs(n)<0.0005 ? n.toExponential(2) : n.toFixed(3));
}
const cutoff = 2.04;
const levels = ['Strongly leans legitimate', 'Slightly leans legitimate',
                'Slightly leans phishing', 'Strongly leans phishing'];
function band(score) {
  if (score <= -cutoff) return 0;
  if (score <= 0) return 1;
  if (score < cutoff) return 2;
  return 3;
}
function showBand(parent, score) {
  const index = band(score);
  const panel = add(parent,'div','','band');
  add(panel,'strong','Level '+(index+1)+' of 4 · '+levels[index]);
  const scale = add(panel,'div','','scale');
  scale.setAttribute('aria-hidden','true');
  for (let i=0; i<4; i++) add(scale,'span',String(i+1),i===index?'active':'');
  const link=add(panel,'a','How the four levels work');
  link.href='#levels';
  link.onclick=()=>{ $('levels').open=true; };
}
function checks(hits) {
  const section=add(result,'section','','checks');
  add(section,'h3','What to review');
  add(section,'small','English phrase rules only. These checks do not affect the score.');
  if (!hits.some(h=>!h[2])) add(section,'p','No matching risk phrases. Other risks may still be present.');
  for (const [label,quote,context] of hits) {
    const row=add(section,'div','',context?'row context':'row risk');
    add(row,'span',label);
    add(row,'b','“'+quote+'”');
  }
  if(hits.some(h=>!h[2])) add(section,'small','Check the wording in context. A warning can mention the same phrases.');
}
function show(d) {
  result.replaceChildren();
  result.className = d.label;
  if (d.label === 'insufficient') {
    add(result,'h2','Not enough information');
    add(result,'p','Enter a fuller body with at least two different recognised words, including a content word.');
    checks(d.hits);
    return;
  }
  const phishing = d.label === 'phishing';
  const title=add(result,'h2',phishing ? 'Likely phishing' : 'Likely legitimate');
  add(title,'span','Score  '+fmt(d.score),'score');
  showBand(result,d.score);
  add(result,'h3','Why this result?');
  const top = phishing ? d.high : d.low;
  const distinct = top.filter(([term], i) => !top.slice(0,i).some(([other]) => other.split(" ").includes(term) || term.split(" ").includes(other)));
  const names = distinct.slice(0,2).map(([name])=>'“'+name+'”').join(' and ');
  const reason = names ? names+' moved the score '+(phishing?'up':'down')+'. ' : '';
  add(result,'p',reason+'Including all terms and the starting score, the total was '+(phishing?'above zero (phishing).':d.score===0?'zero (legitimate).':'below zero (legitimate).'));
  if(d.short) add(result,'p','Short message. Important context may be missing.');
  const grid = add(result,'div','','signals');
  for (const [title,items,cls] of [['Toward legitimate',d.low,'low'],['Toward phishing',d.high,'high']]) {
    const col = add(grid,'div','',cls);
    add(col,'strong',title);
    if (!items.length) add(col,'div','No highlights');
    for (const [name,n] of items) add(add(col,'div',name,'row'),'b',fmt(n));
  }
  add(result,'small','Selected model terms. Common words still count in the full score.');
  checks(d.hits);
  const more = add(result,'details','');
  add(more,'summary','Full calculation and all model terms');
  for (const [key,val] of [['Starting score',d.bias],['Terms containing “subject” or “body”',d.markers],['Other negative contributions',d.negative],['Other positive contributions',d.positive],['Final score',d.score]]) {
    add(add(more,'div',key,'row'),'b',fmt(val));
  }
  add(more,'p','Each contribution equals TF-IDF × the weight learned by logistic regression. Add every contribution to the starting score. A positive total predicts phishing. Scores are rounded, not percentages.');
  add(more,'p','The summary gives word pairs 1.5× priority for selection only. The values shown are unchanged. Common words reflect patterns in training data and cannot prove intent.');
  const full=add(more,'div','','allterms');
  full.tabIndex=0;
  for (const [name,n] of d.parts) add(add(full,'div',name,'row'),'b',fmt(n));
  add(result,'small','Text only. Sender, links and attachments remain unverified.','limit');
}
$('form').onsubmit = async event => {
  event.preventDefault();
  if ($('submit').disabled) return;
  reset();
  if (!body.value.trim()) { $('error').textContent='Enter the email body first.'; return; }
  if (Array.from(subject.value).length>500) return $('error').textContent='Subject exceeds 500 characters.';
  if (Array.from(body.value).length>60000) return $('error').textContent='Body exceeds 60,000 characters.';
  const controller=pending=new AbortController();
  const timer=setTimeout(()=>controller.abort(),20000);
  $('submit').disabled=true;
  result.textContent='Analysing the message…';
  try {
    const response=await fetch('/api/classify',{method:'POST',signal:controller.signal,
      headers:{'Content-Type':'application/json'},body:JSON.stringify({subject:subject.value,body:body.value})});
    const data=await response.json();
    if (pending!==controller) return;
    if (!response.ok) throw new Error(data.error);
    show(data);
  } catch(e) {
    if(pending!==controller) return;
    const timedOut=controller.signal.aborted;
    reset();
    $('error').textContent=timedOut?'Request timed out after 20 seconds. Please try again.':e.message;
  } finally {
    clearTimeout(timer);
    if(pending===controller){pending=null;$('submit').disabled=false;}
  }
};

let chosen='1572';
let worked;
function showExample(id) {
  chosen=id;
  for (const option of document.querySelectorAll('[data-case]')) {
    option.setAttribute('aria-pressed', String(option.dataset.case === id));
  }
  $('reveal').setAttribute('aria-expanded','false');
  $('truth').hidden=true;
  $('reveal').textContent='Check known label';
  $('truth').textContent='';
  if (!worked) return;
  const c=worked.cases.find(item=>item.id===id);
  const f=worked.features[id];
  const impact=f.value*f.weight;
  const total=f.bias+impact+f.remaining;
  if (Math.abs(total-c.score)>1e-8 || Number(total>0)!==c.pred) throw new Error('Score mismatch');
  $('token').textContent='“'+f.term+'”';
  $('tfvalue').textContent='TF-IDF '+f.value.toFixed(4)+' × weight '+fmt(f.weight)+' = '+fmt(impact);
  $('dec').textContent='Score '+fmt(c.score);
  $('total').textContent='Intercept '+fmt(f.bias)+' + selected term ('+fmt(impact)+') + remaining terms ('+fmt(f.remaining)+')';
  $('prediction').textContent=c.pred===1?'Phishing':'Legitimate';
  $('caseLevel').replaceChildren();
  showBand($('caseLevel'),c.score);
  $('example').hidden=false;
  $('exampleError').hidden=true;
}
for(const button of document.querySelectorAll('[data-case]')) {
  button.onclick=()=>showExample(button.dataset.case);
}
document.addEventListener('click',e=>{
  const a=e.target.closest('a[data-record]');
  if(a) showExample(a.dataset.record);
});
$('reveal').onclick=()=>{
  const c=worked.cases.find(x=>x.id===chosen);
  const panel=$('truth');
  panel.hidden=!panel.hidden;
  const ok=c.actual===c.pred;
  panel.className=ok?'good':'miss';
  panel.textContent='Record '+chosen+' · Known label: '+(c.actual?'phishing':'legitimate')+' · '+(ok?'Correct prediction':'Missed phishing email');
  $('reveal').setAttribute('aria-expanded',String(!panel.hidden));
  $('reveal').textContent=panel.hidden?'Check known label':'Hide known label';
};
function route(){
  const links=document.querySelectorAll('nav a');
  const current=Array.from(links).find(a=>a.hash===location.hash)||links[0];
  for(const link of links){
    $(link.hash.slice(1)).hidden=link!==current;
    if(link===current) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  document.title=current.textContent+' · Phishing Email Classification';
  if(location.hash==='#levels') $('levels').scrollIntoView();
  else window.scrollTo(0,0);
}
window.addEventListener('hashchange',route);
route();

async function evaluation(){
  const response=await fetch('/evaluation.json');
  if(!response.ok) throw new Error();
  const {matrix,cases,sha256}=await response.json();
  const [[tn,fp],[fn,tp]]=matrix;
  const total=tn+fp+fn+tp;
  const labels=['Legitimate','Phishing'];
  $('lead').textContent=(tn+tp)+' of '+total+' emails classified correctly · '+fn+' missed phishing emails · '+fp+' false alarms';
  for(const [title,num,den] of [['Accuracy',tn+tp,total],['Precision',tp,tp+fp],['Recall',tp,tp+fn],['F1-score',2*tp,2*tp+fp+fn]]){
    const stat=add($('metrics'),'div',title);
    const percent=100*num/den;
    add(stat,'b',percent.toFixed(2)+'%');
    add(stat,'span',num+' / '+den);
    if(title==='Accuracy'){
      $('accuracy').textContent=percent.toFixed(2)+'%';
      $('project').value=percent;
    }
  }
  matrix.forEach((row,i)=>{
    const tr=add($('matrix'),'tr','');
    add(tr,'td',labels[i]);
    row.forEach((n,j)=>add(tr,'td',String(n),i===j?'good':n?'miss':''));
  });
  for(const c of cases){
    const tr=add($('cases'),'tr','');
    const cell=add(tr,'td','');
    if (['90','1572','2235'].includes(c.id)) {
      const link=add(cell,'a',c.id);
      link.href='#information';
      link.dataset.record=c.id;
    } else cell.textContent=c.id;
    add(tr,'td',labels[c.actual]);
    add(tr,'td',labels[c.pred],c.actual===c.pred?'good':'miss');
    add(tr,'td',fmt(c.score)+' · L'+(band(c.score)+1));
  }
  $('hash').textContent='SHA-256 '+sha256;
  $('explainMetrics').textContent='Precision checks the '+(tp+fp)+' alerts: '+tp+' were correct. Recall checks all '+(tp+fn)+' labelled phishing messages: '+fn+' received a legitimate prediction.';
  $('evidence').hidden=false;
  try {
    const data=await (await fetch('/examples.json')).json();
    if(data.sha256!==sha256) throw new Error('Wrong model');
    worked={features:data.features,cases};
    showExample(chosen);
  } catch {
    $('example').hidden=true;
    $('exampleError').hidden=false;
    $('exampleError').textContent='Worked examples unavailable. Check the model files and reload.';
  }
}
evaluation().catch(()=>{$('exampleError').textContent='Test records unavailable. Reload to retry.';$('lead').textContent='Saved results unavailable. Reload to try again.'});

