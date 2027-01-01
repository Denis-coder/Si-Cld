import re,datetime,calendar,json,os
KEYS=['name','type','sn','year','range','cls','place','object','dept','inst','interval','date','kind']
RX=re.compile(r'манометр|термометр\s+биметалл|термоманометр',re.I)
def s(v):
    if v is None: return ''
    if isinstance(v,datetime.datetime): return v.strftime('%d.%m.%Y')
    if isinstance(v,float) and v.is_integer(): v=int(v)
    return re.sub(r'\s+',' ',str(v)).strip()
def group(r): return 'm' if re.search(r'термоманометр|манометр',r['name'],re.I) else 't'
def eom(y,m):  # конец месяца m (1-based, может выходить за 12)
    y+= (m-1)//12; m=(m-1)%12+1
    return datetime.date(y,m,calendar.monthrange(y,m)[1])
def kind_of(r):
    k=(r.get('kind') or '').strip().lower()[:1]
    return 'К' if k in ('к','k') else 'П' if k in ('п','p') else ''
_mode=[None]
def load_mode():
    if _mode[0] is None:
        try: _mode[0]=json.load(open('data/config.json',encoding='utf-8')).get('intervalMode','rules')
        except Exception: _mode[0]='rules'
    return _mode[0]
def addm(y,m0,k):   # (год, месяц 0..11) + k месяцев
    t=y*12+m0+k; return t//12,t%12
def interval(r,mode=None):
    # 'table' — столбец «Межповерочный интервал» (если пуст — как по правилам)
    # 'rules' — все манометры и термоманометры 12 мес., все термометры 24 мес. (П или К — не важно)
    mode=mode or load_mode()
    if mode=='table':
        try:
            t=int(r.get('interval') or 0)
            if t>0: return t
        except ValueError: pass
    return 24 if re.search(r'термометр',r.get('name',''),re.I) else 12
def due(r,mode=None):
    """Первый день, когда СИ уже НЕ годен. 4К25 (12 мес.) -> 01.10.2026; 25ДЯУ: манометр -> 01.01.2026, термометр -> 01.01.2027.
    Форматы: 4К25, 3К25дяу, 25ДЯУ3к, дяу253к, 25ДЯУ (только год), дд.мм.гггг, мм.гггг"""
    raw=re.sub(r'[\\\s]','',r.get('date') or '')
    if not raw: return None
    iv=interval(r,mode)
    m=re.match(r'^(\d{1,2})\.(\d{1,2})\.(\d{4})$',raw)
    if m:
        y,mo=addm(int(m[3]),int(m[2])-1,iv); d=min(int(m[1]),calendar.monthrange(y,mo+1)[1]); return datetime.date(y,mo+1,d)+datetime.timedelta(days=1)
    m=re.match(r'^(\d{1,2})\.(\d{4})$',raw)
    if m: y,mo=addm(int(m[2]),int(m[1])-1,iv+1); return datetime.date(y,mo+1,1)
    t=re.sub(r'[-_.,/]','',raw.lower())
    for pat,qi,yi in ((r'^([1-4])[кk](\d{2})(?:дяу)?$',1,2),(r'^(\d{2})дяу([1-4])[кk]$',2,1),(r'^дяу(\d{2})([1-4])[кk]$',2,1)):
        m=re.match(pat,t)
        if m: y,mo=addm(2000+int(m[yi]),(int(m[qi])-1)*3,iv); return datetime.date(y,mo+1,1)
    m=re.match(r'^(?:(\d{2})дяу|дяу(\d{2}))$',t)
    if m: y,mo=addm(2000+int(m[1] or m[2]),0,iv); return datetime.date(y,mo+1,1)
    return None
def status(r,today=None,mode=None):
    d=due(r,mode)
    if not d: return ''
    today=today or datetime.date.today()
    y,mo=addm(today.year,today.month-1,3); lim=datetime.date(y,mo+1,min(today.day,calendar.monthrange(y,mo+1)[1]))
    return 'red' if d<=today else 'yel' if d<=lim else 'grn'
def load_db():
    idx=json.load(open('data/index.json',encoding='utf-8'))['sheets']
    return {m['name']:json.load(open('data/s/'+m['file'],encoding='utf-8'))['rows'] for m in idx}
RKEYS=['name','type','sn','year','range','cls','thread','interval','date','orient']   # листы «Резерв»
def load_index(): return {m['name']:m for m in json.load(open('data/index.json',encoding='utf-8'))['sheets']}
def save_db(sheets,meta=None):
    meta=meta or {}; os.makedirs('data/s',exist_ok=True); idx=[]
    for i,(n,rows) in enumerate(sheets.items()):
        idx.append({'name':n,'file':f'{i}.json',**meta.get(n,{})})
        json.dump({'rows':rows},open(f'data/s/{i}.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    json.dump({'sheets':idx},open('data/index.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
