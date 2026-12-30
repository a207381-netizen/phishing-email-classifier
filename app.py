"""Hosted email text classification academic demonstration, Python 3.12."""
import os
import json
import re
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import joblib
from explanation import highlights, indicators, COMMON

ROOT = Path(__file__).resolve().parent
MODEL = joblib.load(ROOT / 'phishing_subject_body_v3.joblib')
HOST, PORT = '0.0.0.0', int(os.environ.get('PORT', '8767'))
ORIGIN = os.environ.get('RENDER_EXTERNAL_URL', f'http://127.0.0.1:{PORT}').rstrip('/')
TF = MODEL.named_steps['tfidf']
LR = MODEL.named_steps['classifier']
TERMS = TF.get_feature_names_out()


def classify(subject, body):
    # Web input guard only. Never change tokens passed to the saved pipeline.
    tokens = set(TF.build_tokenizer()(body.lower())).intersection(TF.vocabulary_)
    if len(tokens) < 2 or not tokens.difference(COMMON, {'subject', 'body'}):
        return {'label': 'insufficient', 'hits': indicators(subject, body)}
    text = ' '.join(('Subject: '+subject+' Body: '+body).split())
    x = TF.transform([text])
    parts = sorted(((str(TERMS[i]), float(value * LR.coef_[0, i]))
                    for i, value in zip(x.indices, x.data)), key=lambda pair: pair[1])
    # Keep the training format in the calculation but separate its field markers.
    words, markers = [], []
    for term, impact in parts:
        target = markers if {'subject', 'body'}.intersection(term.split()) else words
        target.append((term, impact))
    score = float(LR.decision_function(x)[0])
    return dict(label='phishing' if score > 0 else 'legitimate', short=len(body) < 50,
                score=score, bias=float(LR.intercept_[0]), markers=sum(v for _, v in markers),
                negative=sum(v for _, v in words if v < 0),
                positive=sum(v for _, v in words if v > 0),
                low=highlights(words, -1), high=highlights(words, 1),
                hits=indicators(subject, body), parts=parts)

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Do not record submitted email content.

    def reply(self, status, data, content_type='application/json; charset=utf-8'):
        payload = data if isinstance(data, bytes) else json.dumps(data).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        files = {'/': ('index.html', 'text/html; charset=utf-8'), '/style.css': ('style.css', 'text/css; charset=utf-8'), '/app.js': ('app.js', 'text/javascript; charset=utf-8')}
        if self.path == '/examples.json':
            return self.reply(200, (ROOT / 'examples.json').read_bytes())
        if self.path == '/evaluation.json':
            return self.reply(200, (ROOT / 'evaluation.json').read_bytes())
        if self.path == '/health':
            return self.reply(200, {'status': 'ok'})
        if self.path not in files:
            return self.reply(404, {'error': 'Page not found.'})
        name, mime = files[self.path]
        self.reply(200, (ROOT / name).read_bytes(), mime)

    def do_POST(self):
        if self.path != '/api/classify':
            return self.reply(404, {'error': 'Endpoint not found.'})
        if self.headers.get('Origin') not in (None, ORIGIN):
            return self.reply(403, {'error': 'Request origin is not allowed.'})
        if self.headers.get('Content-Type','').split(';')[0].strip().lower() != 'application/json':
            return self.reply(415, {'error': 'Please submit JSON.'})
        self.connection.settimeout(15)
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 250_000:
                return self.reply(413, {'error': 'Please submit a shorter email.'})
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict) or not isinstance(data.get('body'), str) or not isinstance(data.get('subject',''), str):
                raise ValueError()
            if len(data.get('subject', '')) > 500:
                return self.reply(400, {'error': 'Subject exceeds 500 characters.'})
            if len(data['body']) > 60_000:
                return self.reply(400, {'error': 'Body exceeds 60,000 characters.'})
            body = ' '.join(data['body'].split())
            subject = ' '.join(data.get('subject', '').split())
            if not body:
                return self.reply(400, {'error': 'Please enter the email body first.'})
            return self.reply(200, classify(subject, body))
        except (ValueError, UnicodeError, TypeError):
            return self.reply(400, {'error': 'The submitted text could not be read.'})
        except Exception:
            return self.reply(500, {'error': 'Classification failed. Please try again.'})


if __name__ == '__main__':
    local = os.environ.get('LOCAL_DEMO') == '1'
    server = ThreadingHTTPServer(('127.0.0.1' if local else HOST, PORT), Handler)
    if local:
        webbrowser.open(ORIGIN)
    print(f'Email classification prototype: {ORIGIN}', flush=True)
    print('Keep this window open. Press Ctrl+C to stop.', flush=True)
    # Browser opening is intentionally disabled on the hosted server.
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()



