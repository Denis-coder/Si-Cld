// Cloudflare Worker «si-ai»: посредник между приложением «Учёт СИ» и Workers AI.
// Ключей в коде нет: к ИИ он обращается через привязку (binding) AI. Доступ только у тех, кто имеет право записи в репозиторий.
const REPO = 'Denis-coder/Si-Cld';               // репозиторий, доступ к которому проверяется
const ORIGIN = 'https://denis-coder.github.io';   // адрес сайта с приложением (для CORS)
const MODELS = [                                  // по порядку: если первая недоступна/упёрлась в лимит — берётся следующая
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/meta/llama-3.1-8b-instruct-fast',
];
const FIELDS = ['name','type','sn','year','range','cls','place','object','dept','inst','interval','date','kind','thread','orient'];
const KINDS = ['mano','termomano','bimetal','manotherm','thermo_all','electro'];
const S = (extra) => ({ type: 'string', ...extra });
const SCHEMA_CMD = { type: 'object', properties: {
  intent: S({ enum: ['show','count','edit','history','unknown'] }),
  kinds: { type: 'array', items: S({ enum: KINDS }) },
  dept: S(), sheets: { type: 'array', items: S() },
  status: S({ enum: ['','red','yel','grn','none'] }), scope: S({ enum: ['work','res','all'] }),
  conds: { type: 'array', items: { type: 'object', properties: { k: S({ enum: FIELDS }), mode: S({ enum: ['eq','contains','starts','ends'] }), v: S() }, required: ['k','mode','v'] } },
  empties: { type: 'array', items: S({ enum: FIELDS }) }, until: S(), group: S({ enum: ['','dept','type','sheet'] }),
  edit: { type: 'object', properties: { k: S({ enum: FIELDS }), old: S(), nv: S() }, required: ['k','nv'] }, clarify: S(),
  exclude: { type: 'object', properties: { dept: S(), kinds: { type: 'array', items: S({ enum: KINDS }) }, sheets: { type: 'array', items: S() }, reserve: { type: 'boolean' } } },
}, required: ['intent'] };
const SCHEMA_ASSIGN = { type: 'object', properties: {
  assignments: { type: 'array', items: { type: 'object', properties: { dev: { type: 'integer' }, place: { type: 'integer' } }, required: ['dev','place'] } },
  old_to: S({ enum: ['reserve','delete'] }), clarify: S(),
}, required: ['assignments'] };

const list = (a) => (Array.isArray(a) ? a : []).slice(0, 250);
function promptCommand(text, c = {}) {
  return [
    { role: 'system', content:
`Ты — разборщик команд для программы учёта средств измерений (манометры и термометры). Преобразуй фразу пользователя в JSON строго по схеме. Ничего не выдумывай.
Поля таблицы (ключ — смысл): name — наименование; type — тип (марка) прибора; sn — заводской номер; year — год выпуска; range — диапазон измерений; cls — класс точности; place — место установки; object — объект установки; dept — подразделение (например «АСУ,А и ТМ (КЦ № 6)»); inst — дата установки; interval — межповерочный интервал, мес.; date — клеймо / дата последней поверки или калибровки (например 4К26 — 4 квартал 2026, 26ДЯУ); kind — вид: П (поверка) или К (калибровка).
Виды приборов (kinds): mano — манометры; termomano — термоманометры; bimetal — биметаллические термометры; manotherm — манометрические термометры; thermo_all — все термометры; electro — электроконтактные манометры.
intent: show — найти и показать; count — посчитать; edit — изменить значение поля у найденных приборов (edit.k — поле, edit.old — прежнее значение, если оно названо, edit.nv — новое значение); history — вопрос об истории изменений; unknown — не удалось понять.
dept — только номера КЦ через запятую (для «6 цех», «КЦ 6», «КЦ № 6» — "6"; для «КЦ 6 и 7» — "6,7"). sheets — только названия из списка листов ниже, точно как там написано.
ВАЖНО: не задавай лишних вопросов. Если лист или подразделение не названы — оставь sheets и dept пустыми (это значит «везде»); запрос «покажи все просроченные манометры» выполняется сразу, без уточнений. Поле clarify используй ТОЛЬКО если пользователь назвал лист, которого нет в списках (тогда предложи варианты из списка), или если вообще невозможно понять, что нужно сделать. status: red — просрочено, yel — скоро истекает, grn — годны, none — без даты. scope: work — рабочие листы (по умолчанию), res — резерв, all — везде. until — дата ГГГГ-ММ-ДД, если задан срок («до конца года»). Сегодня: ${c.today || ''}.${c.prev ? `
Предыдущий запрос пользователя: «${String(c.prev).slice(0, 200)}». Если новая фраза его уточняет («а в КЦ 7?», «из них только термометры», «а теперь …»), объедини условия предыдущего и нового запросов.` : ''}
exclude — что исключить из поиска («кроме КЦ 6» → dept "6"; «кроме термометров» → kinds; «кроме ГПА 61» → sheets; «кроме резерва» или «без резерва» → reserve true). Не путай с условием: «кроме резерва» не означает scope res.
Для edit обязательно заполни edit.k и edit.nv. Если пользователь называет клеймо точно (4К26, 26ДЯУ) — пиши его заглавными. Если он сказал «годное», «действующее», «на 26 год», «продли на год» — передай эти слова в edit.nv дословно, не придумывай клеймо: программа сама вычислит значение по каждому прибору.
Листы: ${list(c.sheets).join('; ')}. Резервные листы: ${list(c.res).join('; ')}. Подразделения (примеры): ${list(c.depts).join('; ')}. Типы приборов (примеры): ${list(c.types).join('; ')}.
Примеры:
«покажи просроченные манометры в КЦ 6» → {"intent":"show","kinds":["mano"],"dept":"6","status":"red"}
«замени клеймо у всех термометров ГПА 61 на 4К26» → {"intent":"edit","kinds":["thermo_all"],"sheets":["ГПА 61"],"edit":{"k":"date","nv":"4К26"}}
«покажи все просроченные манометры» → {"intent":"show","kinds":["mano"],"status":"red"}
«просроченные манометры КЦ 6 и 7» → {"intent":"show","kinds":["mano"],"dept":"6,7","status":"red"}
«где интервал 12, поставь 6, только у манометров» → {"intent":"edit","kinds":["mano"],"conds":[{"k":"interval","mode":"eq","v":"12"}],"edit":{"k":"interval","old":"12","nv":"6"}}
Ответ — только JSON.` },
    { role: 'user', content: text },
  ];
}
function promptAssign(text, c = {}) {
  const devs = list(c.devices).map((d) => `dev ${d.i}: ${d.label}`).join('\n');
  const pls = list(c.places).map((p) => `place ${p.i}: ${p.label}`).join('\n');
  return [
    { role: 'system', content:
`Ты помогаешь распределять приборы по местам установки. Даны приборы (dev) и места установки (place) на одном листе. Пользователь описал, какой прибор куда ставить. Верни список пар {dev, place} (числа из списков).
Правила: ничего не выдумывай; если для прибора место не названо или его нет в списке — не включай пару и коротко спроси об этом в clarify. Прибор можно называть по порядку («первый», «второй» — это dev 0, dev 1 …), по типу или заводскому номеру. Места названы своими словами — подбери самое подходящее по смыслу из списка. old_to: reserve — старые приборы убрать в резерв (по умолчанию), delete — удалить из таблицы. Ответ — только JSON.
Приборы:
${devs}
Места:
${pls}` },
    { role: 'user', content: text },
  ];
}
async function runAI(env, messages, schema, maxTokens) {
  let last;
  for (const model of MODELS) {
    try {
      const out = await env.AI.run(model, { messages, max_tokens: maxTokens, temperature: 0, response_format: { type: 'json_schema', json_schema: schema } });
      let r = out && out.response !== undefined ? out.response : out;
      if (typeof r === 'string') { const a = r.indexOf('{'), b = r.lastIndexOf('}'); r = JSON.parse(r.slice(a, b + 1)); }
      if (r && typeof r === 'object') return { model, result: r };
    } catch (e) { last = e; }
  }
  throw last || new Error('нет ответа модели');
}
export default {
  async fetch(req, env) {
    const cors = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' };
    const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return json({ error: 'только POST' }, 405);
    // доступ: токен GitHub должен давать право записи в репозиторий
    const auth = req.headers.get('Authorization') || '';
    if (!/^Bearer\s+\S+/.test(auth)) return json({ error: 'нет токена' }, 403);
    const gh = await fetch('https://api.github.com/repos/' + REPO, { headers: { Authorization: auth, 'User-Agent': 'si-ai-worker', Accept: 'application/vnd.github+json' } });
    const info = await gh.json().catch(() => ({}));
    if (!gh.ok || !info.permissions || !info.permissions.push) return json({ error: 'нет доступа к репозиторию' }, 403);
    let body; try { body = await req.json(); } catch { return json({ error: 'неверный запрос' }, 400); }
    if (JSON.stringify(body).length > 30000) return json({ error: 'запрос слишком большой' }, 413);
    const text = String(body.text || '').slice(0, 1200);
    try {
      if (body.mode === 'ping') return json({ ok: true, models: MODELS });
      if (body.mode === 'command') { const r = await runAI(env, promptCommand(text, body.ctx), SCHEMA_CMD, 500); return json({ ok: true, ...r }); }
      if (body.mode === 'assign') { const r = await runAI(env, promptAssign(text, body.ctx), SCHEMA_ASSIGN, 700); return json({ ok: true, ...r }); }
      return json({ error: 'неизвестный режим' }, 400);
    } catch (e) { return json({ error: 'ИИ не ответил: ' + String(e && e.message || e).slice(0, 160) }, 502); }
  },
};
