import re
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS

# Display preferences only. The fitted vectorizer still processes every term.
COMMON = ENGLISH_STOP_WORDS | set("hi hello regards dear thanks thank please hey sincerely best ve ll don just".split())
RULES = [
    ("Account verification", r"\b(?:verify|confirm|validate) (?:your |the |my )?(?:account|identity|login)\b"),
    ("Sensitive information", r"\b(?:passwords?|passcodes?|one[- ]time (?:codes?|passwords?)|credit card|bank details|login credentials)\b"),
    ("Urgent language", r"\b(?:immediately|urgently|urgent|right now|within \d+ hours?|as soon as possible)\b"),
    ("Link prompt", r"\b(?:click here|(?:click|follow|open|visit) (?:the |this |our )?(?:link|url|button))\b"),
    ("Payment request", r"\b(?:send|transfer|wire) (?:the |your )?(?:funds|money|payment)\b"),
    ("Meeting context", r"\b(?:meeting (?:tomorrow|today|agenda|on \w+)|project meeting|team meeting)\b"),
    ("Project context", r"\bproject (?:notes|report|update|plan|timeline|agenda)\b")
]

def indicators(subject, body):
    hits = []
    for title, pattern in RULES:
        match = re.search(pattern, body, re.I) or re.search(pattern, subject, re.I)
        if match:
            hits.append([title, match.group(), title.endswith("context")])
    return hits


def highlights(words, sign):
    choices = []
    for term, value in words:
        tokens = term.split()
        if sign * value <= 0 or (tokens[-1] in COMMON and term != "click here"):
            continue
        if len(tokens) > 1 and tokens[0] in COMMON and tokens[0] not in {"your","my","our"}:
            continue
        choices.append((term, value))
    # Prefer informative pairs to isolated words of similar strength.
    return sorted(choices, key=lambda p: abs(p[1]) * (1.5 if " " in p[0] else 1), reverse=True)[:3]


