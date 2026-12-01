# Ежедневная рассылка push: просрочено / скоро истекает; по понедельникам — ещё и сводка недели
import json,os,sys,datetime
sys.path.insert(0,os.path.dirname(__file__)); from common import *
def build_messages(rows,today):
    red=sum(status(r,today)=='red' for r in rows); yel=sum(status(r,today)=='yel' for r in rows)
    d7=d30=0
    for r in rows:
        d=due(r)
        if d and 0<(d-today).days<=7: d7+=1
        if d and 0<(d-today).days<=30: d30+=1
    out=[]
    if red+yel: out.append({'title':'Учёт СИ','body':f'Просрочено: {red}. Скоро истекает (до 3 мес.): {yel}.','badge':red})
    if today.weekday()==0: out.append({'title':'Учёт СИ: сводка недели','body':f'Истекает в ближайшие 7 дней: {d7}, в ближайшие 30 дней: {d30}. Просрочено: {red}.','badge':red})
    return out
if __name__=='__main__':
    from pywebpush import webpush,WebPushException
    IDX=load_index(); rows=[r for k,v in load_db().items() if not IDX[k].get('reserve') for r in v]   # резерв не считаем
    msgs=build_messages(rows,datetime.date.today()); subs=json.load(open('data/subs.json')); keep=[]
    if msgs:
        for sub in subs.get('subs',[]):
            alive=True
            for m in msgs:
                try: webpush({k:sub[k] for k in('endpoint','keys')},json.dumps(m),vapid_private_key=os.environ['VAPID_PRIVATE'],vapid_claims={'sub':'mailto:admin@example.com'})
                except WebPushException as e:
                    print('push error',e)
                    if e.response is not None and e.response.status_code in(404,410): alive=False; break
            if alive: keep.append(sub)
        subs['subs']=keep; json.dump(subs,open('data/subs.json','w'))
    print('отправлено сообщений на устройство:',len(msgs))
