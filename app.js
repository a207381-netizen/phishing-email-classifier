const form = document.querySelector('#form');
const text = document.querySelector('#text');
const subject = document.querySelector('#subject');
const submit = document.querySelector('#submit');
const clear = document.querySelector('#clear');
const result = document.querySelector('#result');
const error = document.querySelector('#error');
const count = document.querySelector('#count');

const REQUEST_TIMEOUT_MS = 20_000;
let activeRequest = null;
let hasOutcome = false;

function showMessage(heading, description) {
  result.className = '';
  result.replaceChildren();
  for (const [tag, content] of [['h2', heading], ['p', description]]) {
    const node = document.createElement(tag);
    node.textContent = content;
    result.append(node);
  }
}

function setBusy(busy) {
  submit.disabled = busy;
  clear.disabled = busy;
  submit.textContent = busy ? 'Classifying…' : 'Classify email';
  if (!busy) {
    const arrow = document.createElement('span');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = ' →';
    submit.append(arrow);
  }
}

function inputChanged() {
  count.textContent = `${text.value.length.toLocaleString()} / 50,000`;
  const invalidatesResult = hasOutcome || activeRequest !== null;
  if (activeRequest) {
    const previousRequest = activeRequest;
    activeRequest = null;
    clearTimeout(previousRequest.timer);
    previousRequest.controller.abort();
    setBusy(false);
  }
  error.textContent = '';
  hasOutcome = false;
  if (invalidatesResult) {
    showMessage('Text changed', 'The email text has changed. Select Classify email to check the updated text.');
  }
}

text.addEventListener('input', inputChanged);
subject.addEventListener('input', inputChanged);

text.addEventListener('invalid', () => {
  showMessage('No result yet', 'Please enter the email body before requesting a classification.');
  error.textContent = 'Please enter the email body first.';
  hasOutcome = true;
});

clear.addEventListener('click', () => {
  if (activeRequest) return;
  subject.value = '';
  text.value = '';
  count.textContent = '0 / 50,000';
  error.textContent = '';
  hasOutcome = false;
  showMessage('Ready when you are', 'Your classification will appear here after you submit the email text.');
  text.focus();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (activeRequest) return;
  error.textContent = '';
  if (!text.value.trim()) {
    showMessage('No result yet', 'Please enter the email body before requesting a classification.');
    error.textContent = 'Please enter the email body first.';
    hasOutcome = true;
    return;
  }

  const request = {controller: new AbortController(), timer: null, timedOut: false};
  activeRequest = request;
  hasOutcome = false;
  setBusy(true);
  showMessage('Checking your text…', 'Please wait for the classification.');
  request.timer = setTimeout(() => {
    request.timedOut = true;
    request.controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch('/api/classify', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({subject: subject.value, body: text.value}),
      signal: request.controller.signal
    });
    const data = await response.json();
    // An older response must never replace the state of a newer input or request.
    if (activeRequest !== request) return;
    if (!response.ok) throw new Error(data.error || 'Classification failed.');

    const views = {
      phishing: ['!', 'Classified as phishing', 'The model found patterns associated with phishing emails. Verify the request through a trusted channel before taking action.'],
      legitimate: ['✓', 'Classified as legitimate', 'The model classified this text as legitimate. This does not confirm the sender’s identity or the safety of links and attachments.'],
      insufficient: ['○', 'Not enough information', 'The model could not recognise enough vocabulary to classify this text. Try a complete email subject and body.']
    };
    const view = views[data.label];
    if (!view) throw new Error('Unexpected response.');
    result.className = data.label;
    result.replaceChildren();
    for (const [tag, content, className] of [['div', view[0], 'result-icon'], ['h2', view[1], ''], ['p', view[2], '']]) {
      const node = document.createElement(tag);
      node.textContent = content;
      if (className) node.className = className;
      result.append(node);
    }
    if (data.short) {
      const note = document.createElement('p');
      note.textContent = 'This text is very short. Important context may be missing.';
      result.append(note);
    }
    hasOutcome = true;
  } catch (failure) {
    if (activeRequest !== request) return;
    error.textContent = request.timedOut
      ? 'The request timed out after 20 seconds. Please try again.'
      : failure.message || 'Could not connect. Check that the application is running.';
    showMessage('No result yet', 'Please correct the error and try again.');
    hasOutcome = true;
  } finally {
    clearTimeout(request.timer);
    if (activeRequest === request) {
      activeRequest = null;
      setBusy(false);
    }
  }
});
