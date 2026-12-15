'use client';

import { useEffect, useRef, useState } from 'react';
import tasks from '../tasks.json';
import legacyTasks from '../tasks-v1.json';

const labels = {service:'Услуга', date:'Дата', time:'Время', category:'Категория', name:'Имя и Фамилия', email:'Почта', message:'Текст обращения'};
const options = {
  service:['Консультация','Выдача справки','Приём документов'],
  date:tasks.appointment.map(t => t.expected.date),
  time:tasks.appointment.map(t => t.expected.time),
  category:tasks.request.map(t => t.expected.category),
};

function Icon({kind}) {
  return <svg viewBox="0 0 24 24" aria-hidden="true">
    {kind === 'date' ? <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 11h18"/></> : kind === 'category' ? <path d="M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1"/> : <path d="m4 12 5 5L20 5"/>}
  </svg>;
}

export default function Page() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [running, setRunning] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const token = useRef('');
  const start = useRef(0);
  const errors = useRef(0);
  const pending = useRef(null);
  const work = useRef(null);
  const starting = useRef(false);

  async function call(payload) {
    const response = await fetch('/api/study', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...payload, token:token.current})});
    if (response.status === 404 && payload.action === 'resume') return null;
    if (!response.ok) throw new Error('Сохранение пока недоступно. Попробуйте ещё раз.');
    return response.json();
  }

  async function restore() {
    setError('');
    try {
      token.current = sessionStorage.getItem('nir-study-session') || crypto.randomUUID();
      const saved = sessionStorage.getItem('nir-study-session');
      if (saved) setSession(await call({action:'resume'}));
      setReady(true);
    } catch { setError('Не удалось открыть сессию. Повторите подключение.'); }
  }
  useEffect(() => { restore(); }, []);
  useEffect(() => { if (running) work.current?.focus(); }, [running]);

  async function join(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      sessionStorage.setItem('nir-study-session', token.current);
      setSession(await call({...data, action:'join', consent:data.consent === 'on'}));
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function submit(payload) {
    if (busy) return;
    pending.current ??= payload;
    setBusy(true);
    setError('');
    try {
      setSession(await call(pending.current));
      pending.current = null;
      setRunning(false);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function begin() {
    if (starting.current || busy) return;
    starting.current = true;
    setBusy(true);
    setError('');
    try {
      await call({action:'start', position:session.position});
      errors.current = 0;
      setExpanded(false);
      setFormError('');
      start.current = performance.now();
      setRunning(true);
    } catch (e) { setError(e.message); }
    finally { starting.current = false; setBusy(false); }
  }

  function finish(reason, form) {
    const answers = form ? Object.fromEntries(new FormData(form)) : {};
    if (reason === 'submit' && Object.keys(task.expected).some(key => !answers[key]?.trim())) {
      errors.current++;
      setFormError('Заполните все поля задания.');
      return;
    }
    submit({action:'save', position:session.position, reason, answers, interactionErrors:errors.current, duration:Math.round(performance.now()-start.current)});
  }

  const scenario = session?.scenario;
  const taskSet = session?.protocolVersion === 1 ? legacyTasks : tasks;
  const task = scenario && taskSet[scenario][session.taskSet];
  const appointment = scenario === 'appointment';
  const hiddenField = appointment ? 'date' : 'category';
  const finalLabel = appointment ? 'Подтвердить запись' : 'Отправить заявку';
  const countWrong = event => { if (event.target.value && event.target.value !== task.expected[event.target.name]) errors.current++; };

  function field(name) {
    return <label key={name}>{labels[name]}{options[name] ? <select name={name} onChange={countWrong}><option value="">Выберите значение</option>{options[name].map(v => <option key={v} value={v}>{name === 'date' ? `${Number(v.slice(-2))} ноября 2026` : v}</option>)}</select> : name === 'message' ? <textarea name={name} maxLength={250} rows={3}/> : <input name={name} maxLength={250} autoComplete="off"/>}</label>;
  }

  return <>
    <header className="site-header"><h1>Влияние визуальных аффордансов</h1></header>
    <main>
      {!session && <section className="panel survey-panel">
        <h2>Перед началом</h2>
        <p>Заполните небольшую анкету и выполните 2 задания.</p>
        <form onSubmit={join}>
          <fieldset disabled={!ready || busy}>
          <div className="grid">
            <label>Возраст<select name="age" required defaultValue=""><option value="">Выберите диапазон</option>{['18–24','25–39','40–59','60+'].map(x => <option key={x}>{x}</option>)}</select></label>
            <label>Пол (необязательно)<select name="sex"><option value="">Не указывать</option><option value="female">Женский</option><option value="male">Мужской</option><option value="other">Другой</option></select></label>
            <label>Как часто вы заполняете веб-формы?<select name="experience" required defaultValue=""><option value="">Выберите ответ</option><option value="rarely">Редко или никогда</option><option value="sometimes">Иногда</option><option value="often">Часто</option></select></label>
          </div>
          <label className="consent"><input type="checkbox" name="consent" required/> Мне 18 лет или больше. Я согласен участвовать и сохранить указанные данные для исследования.</label>
          <button className="primary">{ready ? 'Перейти к заданиям' : 'Подключаемся…'}</button>
          </fieldset>
          {!ready && error && <button type="button" className="secondary" onClick={restore}>Повторить подключение</button>}
        </form>
      </section>}
      {session && session.position < 2 && <section className={'panel task-panel ' + ('BD'.includes(session.variant) ? 'with-border ' : '') + ('AB'.includes(session.variant) ? 'no-label' : '')}>
        <div className="task-heading">
          <div>
            <p className="task-progress">Задание {session.position + 1} из 2</p>
            <h2 className="task-title">{appointment ? 'Запись на приём' : 'Электронная заявка'}</h2>
          </div>
          {running && !pending.current && <button type="button" className="skip-task" disabled={busy} onClick={() => {
            if (window.confirm('Вы точно хотите пропустить это задание?')) finish('skip');
          }}>Пропустить задание</button>}
        </div>
        {running ? <p className="instruction">{task.instruction}</p> : <div className="instruction">{task.instruction.split(/(?<=\.)\s+/).map(sentence => <p key={sentence}>{sentence}</p>)}</div>}
        <p className="hint">{running ? 'Используйте только учебные данные из задания.' : 'Прочитайте условие. Отсчёт времени начнётся после нажатия кнопки.'}</p>
        {!running ? <button className="primary" disabled={busy} onClick={begin}>{busy ? 'Открываем задание…' : 'Начать задание'}</button> :
          <div ref={work} tabIndex={-1}>
            <form key={session.position} id="task-form" noValidate onSubmit={event => {event.preventDefault(); finish('submit',event.currentTarget);}}>
              <fieldset disabled={busy || !!pending.current}>
                <legend>{appointment ? 'Запись на приём' : 'Электронная заявка'}</legend>
                {appointment && field('service')}
                <button type="button" className="experimental" aria-label={appointment ? 'Выбрать дату' : 'Выбрать категорию'} aria-expanded={expanded} aria-controls="choices" onClick={() => setExpanded(!expanded)}><Icon kind={hiddenField}/><span className="visible-label">{appointment ? 'Выбрать дату' : 'Выбрать категорию'}</span></button>
                <div id="choices" hidden={!expanded}>{field(hiddenField)}</div>
                {appointment && field('time')}
                {field('name')}{field('email')}{!appointment && field('message')}
                <p className="error" role="alert">{formError}</p>
                <button className="experimental" aria-label={finalLabel}><Icon kind="confirm"/><span className="visible-label">{finalLabel}</span></button>
              </fieldset>
            </form>
            {pending.current && <button className="secondary" disabled={busy} onClick={() => submit(pending.current)}>{busy ? 'Сохраняем…' : 'Повторить сохранение'}</button>}
          </div>}
      </section>}
      {session?.position === 2 && <section className="panel"><h2>Спасибо за участие</h2><p>Обе попытки сохранены. Страницу можно закрыть.</p></section>}
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  </>;
}
