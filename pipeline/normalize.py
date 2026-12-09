"""Name -> domain candidate generation. No external services."""
import re

ENTITY = {'LLC','L','L','C','INC','INCORPORATED','CORP','CORPORATION','CO','COMPANY','LTD','LIMITED',
          'LLP','LP','PLLC','PC','PA','PLC','PLLC','DBA','THE'}
GENERIC = {'TRUCKING','TRANSPORT','TRANSPORTATION','TRANSPORTS','LOGISTICS','FREIGHT','CARRIER',
           'CARRIERS','HAULING','HAULERS','EXPRESS','SERVICES','SERVICE','DELIVERY','DISPATCH',
           'ENTERPRISES','ENTERPRISE','GROUP','HOLDINGS','SOLUTIONS','SUPPLY','CHAIN','COMPANY'}
STOP = {'AND','OF','THE','A','AN','&'}

def tokens(name, amp=''):
    """amp=' AND ' treats & as the word AND; amp='' merges it into the neighbours (S&F -> SF)."""
    s = (name or '').upper().replace('&', amp)
    s = re.sub(r'[^A-Z0-9 ]',' ', s)
    out = []
    for t in s.split():
        if t in ENTITY: continue
        out.append(t)
    return out

def _j(toks, maxlen=30):
    s = ''.join(toks).lower()
    return s if 3 <= len(s) <= maxlen else None

def candidates(legal, dba=None, existing_domain=None):
    """Return ordered list of (domain, kind) guesses. kind explains the guess."""
    cands = []
    def add(label, kind):
        if not label: return
        label = re.sub(r'[^a-z0-9-]','',label.lower()).strip('-')
        if len(label) < 3 or len(label) > 40: return
        if label not in [c[0] for c in cands]:
            cands.append((label, kind))
    for src, tag, amp in ((legal,'legal',' AND '), (dba,'dba',' AND '), (legal,'legal',''), (dba,'dba','')):
        if not src: continue
        toks = tokens(src, amp)
        if not toks: continue
        core = [t for t in toks if t not in GENERIC] or toks
        add(_j(toks), tag+':full')
        add(_j(core), tag+':core')
        add('-'.join(toks).lower(), tag+':hyphen')
        if _j(core): add(_j(core)+'llc', tag+':core+llc')
        if len(toks) > 1:
            add(_j(toks[:2]), tag+':first2')
        if len(core) > 1:
            add(_j(core[:2]), tag+':core-first2')
        acro = ''.join(t[0] for t in toks if t not in STOP)
        if len(acro) >= 3:
            add(acro.lower(), tag+':acronym')
    if existing_domain:
        label = existing_domain.split('.')[0].lower()
        add(label.replace('-',''), 'existing:dehyphen')
        add(re.sub(r'^(the|my|go|get|we|our)','',label.replace('-','')), 'existing:deprefix')
        add(re.sub(r'(llc|inc|co|corp)$','',label.replace('-','')), 'existing:desuffix')
        add(re.sub(r'\d+$','',label.replace('-','')), 'existing:detrail')
    return cands

FREE_MAIL = {'gmail.com','googlemail.com','yahoo.com','ymail.com','hotmail.com','outlook.com','live.com',
             'msn.com','aol.com','icloud.com','me.com','mac.com','mail.com','gmx.com','gmx.net',
             'protonmail.com','proton.me','yandex.com','zoho.com','att.net','comcast.net','verizon.net',
             'sbcglobal.net','bellsouth.net','cox.net','charter.net','earthlink.net','rocketmail.com',
             'gmaill.com','gmai.com','gmail.co','yahoo.co','outlok.com'}

def email_kind(email):
    e = (email or '').strip().lower()
    if '@' not in e: return ('none','')
    dom = e.split('@')[-1].strip()
    return ('free' if dom in FREE_MAIL else 'own', dom)
