import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { slots } from '../shared/slots.js';
import { request } from './api.js';
import './style.css';

const sessionKey = 'sweety-session';
const reportNames = { daily: 'Daily', monthToDate: 'Month-to-date', monthly: 'Previous month' };

function readSession() {
  try {
    return JSON.parse(sessionStorage.getItem(sessionKey));
  } catch {
    return null;
  }
}

function formatDate(date, options = { dateStyle: 'medium' }) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(new Date(date));
}

function Header({ user, onSignOut }) {
  return <header className="header">
    <div className="header-inner">
      <div className="brand"><span className="brand-icon" aria-hidden="true">✦</span> Sweety</div>
      {user ? <div className="account"><span>{user.name}</span><button className="outline" onClick={onSignOut}>Sign out</button></div>
        : <span className="header-label">Glucose journal</span>}
    </div>
  </header>;
}

function Auth({ onSignIn }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const result = await request(register ? '/auth/register' : '/auth/login', { method: 'POST', data });
      if (register) {
        form.reset();
        setRegister(false);
        setNotice(result.message);
      } else {
        onSignIn(result);
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Header />
    <main className="auth-page">
      <section className="auth-intro">
        <p className="eyebrow">YOUR GLUCOSE JOURNAL</p>
        <h1>See your readings<br />day by day.</h1>
        <p>Log up to four glucose readings a day and review them across daily and monthly reports.</p>
      </section>
      <section className="panel auth-card">
        <h2>{register ? 'Create an account' : 'Sign in'}</h2>
        <form key={register} onSubmit={submit}>
          {register && <label>Name<input name="name" autoComplete="name" required maxLength={100} /></label>}
          <label>Email<input name="email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label>Password<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 8 : undefined} /></label>
          {error && <p className="feedback error" role="alert">{error}</p>}
          {notice && <p className="feedback success" role="status">{notice}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
        </form>
        <button className="text-button" disabled={busy} onClick={() => {
          setRegister(!register);
          setError('');
          setNotice('');
        }}>{register ? 'Already have an account? Sign in' : 'New to Sweety? Create an account'}</button>
      </section>
    </main>
  </>;
}

function Report({ title, report }) {
  const { start, end, highest, lowest, average, count } = report;
  return <article className="report">
    <h3>{title}</h3>
    <p className="range">{formatDate(start)}{start !== end && ` – ${formatDate(end)}`}</p>
    {count ? <dl className="metrics">
      <div><dt>Average</dt><dd className="average">{average.toFixed(1)}</dd></div>
      <div><dt>Highest</dt><dd>{highest}</dd></div>
      <div><dt>Lowest</dt><dd>{lowest}</dd></div>
      <div><dt>Readings</dt><dd>{count}</dd></div>
    </dl> : <p className="report-empty">No readings in this period yet.</p>}
  </article>;
}

function ReadingForm({ date, today, editing, onSave, onCancel, formRef, busy, error }) {
  return <section className="panel entry">
    <h2>{editing ? 'Edit reading' : 'Add a reading'}</h2>
    <form key={editing?.id ?? date} onSubmit={onSave} noValidate>
      <label>Date<input ref={formRef} type="date" name="date" required max={today} defaultValue={editing?.date ?? date} /></label>
      <label>Time slot<select name="slot" defaultValue={editing?.slot ?? 0}>
        {slots.map((label, i) => <option key={label} value={i}>{label}</option>)}
      </select></label>
      <label>Glucose value<span className="input-unit"><input name="value" type="number" inputMode="numeric" min="40" max="600" step="1" placeholder="e.g. 110" defaultValue={editing?.value} /><span>mg/dl</span></span></label>
      {error && <p role="alert" className="feedback error">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save reading'}</button>
      {editing && <button type="button" className="text-button" onClick={onCancel} disabled={busy}>Cancel edit</button>}
    </form>
  </section>;
}

function Dashboard({ session, onSignOut }) {
  const [date, setDate] = useState(session.today);
  const [today, setToday] = useState(session.today);
  const [reports, setReports] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [notice, setNotice] = useState('');
  const formRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError('');
    request(`/reports?date=${encodeURIComponent(date)}`, { token: session.token, signal: controller.signal })
      .then(result => {
        setReports(result);
        setToday(result.today);
      })
      .catch(error => {
        if (error.name === 'AbortError') return;
        if (error.status === 401) onSignOut();
        else setLoadError(error.message);
      });
    return () => controller.abort();
  }, [date, refresh, session.token, onSignOut]);

  function edit(reading) {
    setFormError('');
    setEditing(reading);
  }

  useEffect(() => {
    if (editing) formRef.current?.focus();
  }, [editing]);

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const rawValue = fields.get('value');
    const valueInput = form.elements.namedItem('value');
    setFormError('');
    setNotice('');
    if (valueInput.validity.badInput) {
      setFormError('Enter a whole number between 40 and 600 mg/dl.');
      return;
    }
    const data = { date: fields.get('date'), slot: Number(fields.get('slot')), value: rawValue === '' ? null : Number(rawValue) };
    setBusy(true);
    try {
      await request(editing ? `/readings/${editing.id}` : '/readings', {
        method: editing ? 'PUT' : 'POST', token: session.token, data,
      });
      if (data.date !== date) setReports(null);
      setDate(data.date);
      setEditing(null);
      setRefresh(count => count + 1);
      setNotice(editing ? 'Reading updated.' : 'Reading saved.');
      form.reset();
    } catch (error) {
      if (error.status === 401) onSignOut();
      else setFormError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(reading) {
    if (!window.confirm(`Delete the ${slots[reading.slot]} reading for ${formatDate(reading.date)}?`)) return;
    setBusy(true);
    setDeleteError('');
    setNotice('');
    try {
      await request(`/readings/${reading.id}`, { method: 'DELETE', token: session.token });
      if (editing?.id === reading.id) edit(null);
      setRefresh(count => count + 1);
      setNotice('Reading deleted.');
    } catch (error) {
      if (error.status === 401) onSignOut();
      else setDeleteError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Header user={session.user} onSignOut={onSignOut} />
    <main className="dashboard">
      <div className="page-heading">
        <div><p className="eyebrow">GLUCOSE JOURNAL</p><h1>Glucose overview</h1></div>
        <label className="report-date">Report date<input type="date" value={date} max={today} disabled={busy} onChange={e => {
          const nextDate = e.target.value;
          if (!nextDate || nextDate > today || nextDate < '0001-02-01' || nextDate === date) return;
          setDate(nextDate);
          setReports(null);
          setNotice('');
          setDeleteError('');
          edit(null);
        }} /></label>
      </div>
      {loadError && <div className="feedback error" role="alert">{loadError} <button className="text-button" onClick={() => setRefresh(count => count + 1)}>Retry</button></div>}
      <section className="panel reports" aria-labelledby="reports-heading">
        <div className="section-heading"><h2 id="reports-heading">Reports</h2><span>Glucose in mg/dl</span></div>
        {reports ? <div className="report-grid">
          {Object.entries(reportNames).map(([key, title]) => <Report key={key} title={title} report={reports[key]} />)}
        </div> : !loadError && <p role="status">Loading reports…</p>}
      </section>
      <div className="daily-grid">
        <section className="panel daily">
          <div className="section-heading"><h2>Daily readings</h2><span>{formatDate(date)}</span></div>
          {notice && <p className="feedback success" role="status">{notice}</p>}
          {deleteError && <p className="feedback error" role="alert">{deleteError}</p>}
          {reports && <>
            {!reports.daily.count && <p className="report-empty">No readings for this date. Add a reading to get started.</p>}
            <ul className="reading-list">
              {reports.daily.readings.map(reading => <li key={reading.id}>
                <div className="reading-slot"><span className="slot-dot" aria-hidden="true" />{slots[reading.slot]}</div>
                <div className="reading-value">{reading.value} <span>mg/dl</span></div>
                <div className="row-actions">
                  <button className="outline" onClick={() => edit(reading)} disabled={busy} aria-label={`Edit ${slots[reading.slot]}`}>Edit</button>
                  <button className="text-button danger" onClick={() => remove(reading)} disabled={busy} aria-label={`Delete ${slots[reading.slot]}`}>Delete</button>
                </div>
              </li>)}
            </ul>
          </>}
        </section>
        <ReadingForm date={date} today={today} editing={editing} onSave={save} onCancel={() => edit(null)} formRef={formRef} busy={busy} error={formError} />
      </div>
    </main>
  </>;
}

function App() {
  const [session, setSession] = useState(readSession);
  const signOut = React.useCallback(() => {
    sessionStorage.removeItem(sessionKey);
    setSession(null);
  }, []);
  return session ? <Dashboard session={session} onSignOut={signOut} /> : <Auth onSignIn={result => {
    sessionStorage.setItem(sessionKey, JSON.stringify(result));
    setSession(result);
  }} />;
}

createRoot(document.getElementById('root')).render(<App />);
