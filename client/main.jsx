import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Coffee, Droplet, Eye, EyeOff, LogOut, Moon, Plus, Sunrise, Utensils } from 'lucide-react';
import { createRoot } from 'react-dom/client';
import { slots } from '../shared/slots.js';
import { request } from './api.js';
import './style.css';

const sessionKey = 'sweety-session';
const firstDate = '0001-02-01';
const slotIcons = [Sunrise, Coffee, Utensils, Moon];

function adjacentDate(date, days) {
  const day = new Date(date);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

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
      <div className="brand"><span className="brand-icon"><Droplet size={19} aria-hidden="true" /></span>Sweety</div>
      {user ? <div className="account"><span>{user.name}</span><button className="outline" onClick={onSignOut}><LogOut size={15} aria-hidden="true" /> Sign out</button></div>
        : <span className="header-label">Personal glucose journal</span>}
    </div>
  </header>;
}

function Auth({ onSignIn }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [showPassword, setShowPassword] = useState(false);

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
        setShowPassword(false);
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
        <div className="auth-copy">
          <h1>Your glucose journal</h1>
          <p>Record your readings and see how they change from day to day and month to month.</p>
        </div>
      </section>
      <section className="panel auth-card">
        <h2>{register ? 'Create an account' : 'Sign in'}</h2>
        <form key={register} onSubmit={submit}>
          {register && <label>Name<input name="name" autoComplete="name" required maxLength={100} /></label>}
          <label>Email<input name="email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
          <div className="password-field">
            <label htmlFor="auth-password">Password</label>
            <div className="input-unit">
              <input id="auth-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 8 : undefined} />
              <button type="button" className="icon-button password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(visible => !visible)}>
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
          </div>
          {error && <p className="feedback error" role="alert">{error}</p>}
          {notice && <p className="feedback success" role="status">{notice}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
        </form>
        <button className="text-button" disabled={busy} onClick={() => {
          setRegister(!register);
          setShowPassword(false);
          setError('');
          setNotice('');
        }}>{register ? 'Already have an account? Sign in' : 'New to Sweety? Create an account'}</button>
      </section>
    </main>
  </>;
}

function Report({ title, report, daily = false }) {
  const { start, end, highest, lowest, average, count } = report;
  return <article className={daily ? 'report report-feature' : 'report report-period'}>
    <h3>{title}</h3>
    <p className="range">{formatDate(start)}{start !== end && ` – ${formatDate(end)}`}</p>
    {count ? <dl className="metrics">
      <div className="metric-average"><dt>Average</dt><dd><span className="average">{average.toFixed(1)}</span> <span className="unit">mg/dl</span></dd></div>
      <div><dt><ArrowUpRight size={14} aria-hidden="true" /> Highest</dt><dd>{highest}</dd></div>
      <div><dt><ArrowDownLeft size={14} aria-hidden="true" /> Lowest</dt><dd>{lowest}</dd></div>
      <div><dt>Readings</dt><dd>{count}</dd></div>
    </dl> : <p className="report-empty">No readings in this period yet.</p>}
  </article>;
}

function ReadingForm({ date, today, editing, selectedSlot, defaultSlot, onSave, onCancel, formRef, busy, error }) {
  const formKey = editing?.id ?? `${date}-${selectedSlot ?? ''}`;
  return <section className="panel entry" aria-labelledby="entry-heading">
    <div className="entry-heading">
      <span className="entry-icon"><Droplet size={20} aria-hidden="true" /></span>
      <h2 id="entry-heading">{editing ? 'Edit reading' : 'Add a reading'}</h2>
    </div>
    <form key={formKey} onSubmit={onSave} noValidate>
      <fieldset disabled={busy}>
        <label>Date<input type="date" name="date" required min={firstDate} max={today} defaultValue={editing?.date ?? date} /></label>
        <label>Time slot<select key={editing?.slot ?? selectedSlot ?? defaultSlot} name="slot" defaultValue={editing?.slot ?? selectedSlot ?? defaultSlot}>
          {slots.map((label, i) => <option key={label} value={i}>{label}</option>)}
        </select></label>
        <label>Glucose value<span className="input-unit"><input ref={formRef} name="value" aria-describedby="glucose-unit" type="number" inputMode="numeric" required min="40" max="600" step="1" placeholder="e.g. 110" defaultValue={editing?.value} /><span className="input-suffix" id="glucose-unit" aria-hidden="true">mg/dl</span></span></label>
        {error && <p role="alert" className="feedback error">{error}</p>}
        <button className="primary">{!editing && !busy && <Plus size={17} aria-hidden="true" />}{busy ? 'Saving…' : editing ? 'Save changes' : 'Save reading'}</button>
        {editing && <button type="button" className="text-button" onClick={onCancel}>Cancel edit</button>}
      </fieldset>
    </form>
  </section>;
}

function DaySlots({ readings, busy, onAdd, onEdit, onDelete }) {
  const bySlot = new Map(readings.map(reading => [reading.slot, reading]));
  return <ul className="reading-list">
    {slots.map((label, slot) => {
      const reading = bySlot.get(slot);
      const Icon = slotIcons[slot];
      return <li key={label}>
        <div className="reading-slot"><span className="slot-icon"><Icon size={18} aria-hidden="true" /></span>{label}</div>
        {reading ? <>
          <div className="reading-value">{reading.value} <span>mg/dl</span></div>
          <div className="row-actions">
            <button className="outline" onClick={() => onEdit(reading)} disabled={busy} aria-label={`Edit ${label}`}>Edit</button>
            <button className="text-button danger" onClick={() => onDelete(reading)} disabled={busy} aria-label={`Delete ${label}`}>Delete</button>
          </div>
        </> : <>
          <div className="reading-value missing">No reading</div>
          <div className="row-actions"><button className="outline" onClick={() => onAdd(slot)} disabled={busy} aria-label={`Add ${label}`}><Plus size={15} aria-hidden="true" /> Add</button></div>
        </>}
      </li>;
    })}
  </ul>;
}

function Dashboard({ session, onSignOut }) {
  const [date, setDate] = useState(session.today);
  const [today, setToday] = useState(session.today);
  const [reports, setReports] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState(null);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [focusRequest, setFocusRequest] = useState(0);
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
    setSelectedSlot(null);
    if (reading) setFocusRequest(request => request + 1);
  }

  function addSlot(slot) {
    edit(null);
    setSelectedSlot(slot);
    setFocusRequest(request => request + 1);
  }

  function changeDate(nextDate) {
    if (!nextDate || nextDate > today || nextDate < firstDate || nextDate === date) return;
    setDate(nextDate);
    setReports(null);
    setNotice('');
    setDeleteError('');
    edit(null);
  }

  useEffect(() => {
    if (focusRequest) formRef.current?.focus();
  }, [focusRequest]);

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
      edit(null);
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

  const occupiedSlots = new Set(reports?.daily.readings.map(reading => reading.slot));
  const firstOpenSlot = slots.findIndex((_slot, index) => !occupiedSlots.has(index));

  return <>
    <Header user={session.user} onSignOut={onSignOut} />
    <main className="dashboard">
      <div className="page-heading">
        <h1>Glucose overview</h1>
        <div className="date-picker">
          <button type="button" className="icon-button" aria-label="Previous day" disabled={busy || date <= firstDate} onClick={() => changeDate(adjacentDate(date, -1))}><ChevronLeft size={19} aria-hidden="true" /></button>
          <label className="report-date"><span>Report date</span><input type="date" value={date} min={firstDate} max={today} disabled={busy} onChange={event => changeDate(event.target.value)} /></label>
          <button type="button" className="icon-button" aria-label="Next day" disabled={busy || date >= today} onClick={() => changeDate(adjacentDate(date, 1))}><ChevronRight size={19} aria-hidden="true" /></button>
        </div>
      </div>
      {loadError && <div className="feedback error" role="alert">{loadError} <button className="text-button" onClick={() => setRefresh(count => count + 1)}>Retry</button></div>}
      <section className="reports" aria-labelledby="reports-heading">
        <h2 id="reports-heading" className="sr-only">Reports</h2>
        {reports ? <div className="report-grid">
          <Report title="Daily" report={reports.daily} daily />
          <div className="period-stack">
            <Report title="Month-to-date" report={reports.monthToDate} />
            <Report title="Previous month" report={reports.monthly} />
          </div>
        </div> : !loadError && <p className="panel loading" role="status">Loading reports…</p>}
      </section>
      <div className="daily-grid">
        <section className="panel daily">
          <div className="section-heading">
            <h2>Daily readings</h2>
            {reports && <div className="day-progress">
              <div className="progress-segments" aria-hidden="true">{slots.map((slot, i) => <span key={slot} className={i < reports.daily.count ? 'filled' : ''} />)}</div>
              <span>{reports.daily.count} of 4 logged</span>
            </div>}
          </div>
          {notice && <p className="feedback success" role="status">{notice}</p>}
          {deleteError && <p className="feedback error" role="alert">{deleteError}</p>}
          {reports && <>
            {!reports.daily.count && <p className="report-empty">No readings for this date. Add a reading to get started.</p>}
            <DaySlots readings={reports.daily.readings} busy={busy} onAdd={addSlot} onEdit={edit} onDelete={remove} />
          </>}
        </section>
        <ReadingForm date={date} today={today} editing={editing} selectedSlot={selectedSlot} defaultSlot={Math.max(firstOpenSlot, 0)} onSave={save} onCancel={() => edit(null)} formRef={formRef} busy={busy} error={formError} />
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
