import React, { useEffect, useMemo, useState, useRef } from 'react';
import {
  Car, Wrench, FileText, Sparkles,
  ChevronLeft, Check, Loader2,
  Laptop, Zap, BatteryCharging, Settings, ShieldAlert,
  ThermometerSnowflake, Activity, Droplet, Fuel, Cpu,
  Shield, Clock, ClipboardCheck, Phone,
} from 'lucide-react';
import { getMakes, getModels, getYearRange } from '../utils/nhtsa';
import {
  problemCategories,
  onsetOptions,
  severityLabels,
  buildEstimateRange,
} from '../data/estimatorData';
import FEATURES from '../config/features';
import './Estimator.css';

/* ── Rate-limit endpoint ───────────────────────────────────────
   2 free instant estimates per IP per 7-day window.
   The 3rd estimate requires name + phone.
   After that: hard lock, CTA to call. */
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
  ?? 'https://udporjlwjwsmmouvflkk.supabase.co';
const RATE_LIMIT_ENDPOINT = `${SUPABASE_URL}/functions/v1/estimate-rate-limit`;

function getBrowserSignal() {
  if (typeof window === 'undefined') return '';
  try {
    return [
      navigator.language || '',
      `${screen.width}x${screen.height}`,
      screen.colorDepth,
      Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    ].join('|');
  } catch {
    return '';
  }
}

async function callRateLimit(action, extra) {
  try {
    const res = await fetch(RATE_LIMIT_ENDPOINT, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ action, fingerprint: getBrowserSignal(), ...(extra || {}) }),
    });
    if (!res.ok) return { error: `http_${res.status}` };
    return await res.json();
  } catch (err) {
    return { error: 'network', detail: String(err) };
  }
}

const STEPS = [
  { id: 'vehicle', label: 'Vehicle',  icon: <Car /> },
  { id: 'problem', label: 'Problem',  icon: <Wrench /> },
  { id: 'details', label: 'Details',  icon: <FileText /> },
  { id: 'result',  label: 'Result',   icon: <Sparkles /> },
];

const iconMap = {
  Laptop: <Laptop />,
  Zap: <Zap />,
  BatteryCharging: <BatteryCharging />,
  Settings: <Settings />,
  ShieldAlert: <ShieldAlert />,
  ThermometerSnowflake: <ThermometerSnowflake />,
  Activity: <Activity />,
  Wrench: <Wrench />,
  Car: <Car />,
  Fuel: <Fuel />,
  Droplet: <Droplet />,
  Cpu: <Cpu />,
};

const INITIAL_FORM = {
  year: '',
  make: '',
  model: '',
  mileage: '',
  categoryId: '',
  symptoms: [],
  otherSymptoms: '',
  severity: 3,
  onset: '',
  diyAttempted: false,
  diyDetails: '',
  shopVisited: false,
  shopDetails: '',
  // When true, the customer has indicated they already know which service
  // they need — symptom fields become optional and they can skip ahead.
  skipDetails: false,
};

/**
 * Estimator wizard.
 *
 * Props:
 *   onRequestPreciseQuote(payload)
 *     Called when the user clicks "Request a precise quote".
 *     The parent should prefill its main contact form and scroll to it.
 */
const Estimator = ({ onRequestPreciseQuote }) => {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(INITIAL_FORM);
  const rootRef = useRef(null);
  const isFirstRender = useRef(true);

  // ── Rate-limit state ──
  // rateCheck.allowed          → may view / log an estimate
  // rateCheck.needsLeadCapture → must submit name+phone before the price shows
  // rateCheck.hasLead          → lead already captured in this window
  const [rateCheck,       setRateCheck]       = useState(null);
  const [rateLoading,     setRateLoading]     = useState(false);
  const [leadForm,        setLeadForm]        = useState({ name: '', phone: '' });
  const [leadSubmitting,  setLeadSubmitting]  = useState(false);
  const [leadError,       setLeadError]       = useState('');

  // When the user moves between steps, scroll the estimator back to the top
  // of the viewport so the step indicator + the new step's heading are
  // immediately visible. Without this, the page keeps the previous scroll
  // position and the user lands somewhere in the middle of the new step.
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (!rootRef.current) return;
    const rect    = rootRef.current.getBoundingClientRect();
    const targetY = window.scrollY + rect.top - 20; // 20px breathing room above
    window.scrollTo({ top: Math.max(targetY, 0), behavior: 'smooth' });
  }, [step]);

  // NHTSA data
  const years = useMemo(() => getYearRange(), []);
  const [makes, setMakes] = useState([]);
  const [makesLoading, setMakesLoading] = useState(false);
  const [models, setModels] = useState([]);
  const [modelsLoading, setModelsLoading] = useState(false);

  // Load makes once
  useEffect(() => {
    let cancelled = false;
    setMakesLoading(true);
    getMakes().then(list => {
      if (!cancelled) { setMakes(list); setMakesLoading(false); }
    });
    return () => { cancelled = true; };
  }, []);

  // Load models when year + make change
  useEffect(() => {
    if (!form.make || !form.year) { setModels([]); return; }
    let cancelled = false;
    setModelsLoading(true);
    getModels(form.make, form.year).then(list => {
      if (!cancelled) { setModels(list); setModelsLoading(false); }
    });
    return () => { cancelled = true; };
  }, [form.make, form.year]);

  // Reset model when year/make changes
  useEffect(() => { setForm(f => ({ ...f, model: '' })); }, [form.make, form.year]);

  const update       = (patch) => setForm(f => ({ ...f, ...patch }));
  const toggleSymptom = (s) => setForm(f => ({
    ...f,
    symptoms: f.symptoms.includes(s)
      ? f.symptoms.filter(x => x !== s)
      : [...f.symptoms, s],
  }));

  const activeCategory = problemCategories.find(c => c.id === form.categoryId);

  const estimate = useMemo(() => {
    if (!form.categoryId) return null;
    return buildEstimateRange(form.categoryId, {
      severity:     form.severity,
      symptomCount: form.symptoms.length || 1,
      shopVisited:  form.shopVisited,
    });
  }, [form.categoryId, form.severity, form.symptoms.length, form.shopVisited]);

  const canProceed = () => {
    if (step === 0) return form.year && form.make && form.model;
    if (step === 1) return !!form.categoryId;
    if (step === 2) {
      // Skip-details shortcut lets customers who already know what they
      // need proceed without picking symptoms or onset.
      if (form.skipDetails) return true;
      return form.symptoms.length > 0 || form.otherSymptoms.trim().length > 0;
    }
    return true;
  };

  const next  = () => { if (canProceed() && step < STEPS.length - 1) setStep(s => s + 1); };
  const prev  = () => { if (step > 0) setStep(s => s - 1); };
  const reset = () => {
    setForm(INITIAL_FORM);
    setStep(0);
    setRateCheck(null);
    setLeadError('');
  };

  /* Rate-limit check when the user reaches the result step.
     Policy: 2 free estimates per IP per 7-day window. 3rd needs name+phone. */
  useEffect(() => {
    if (step !== 3) return;
    if (!FEATURES.ESTIMATOR_SHOW_PRICE) return;
    let cancelled = false;
    (async () => {
      setRateLoading(true);
      setLeadError('');
      const check = await callRateLimit('check');
      if (cancelled) return;
      if (check.error) {
        // Fail open: if the rate-limit service is down, don't block the user.
        setRateCheck({ allowed: true, needsLeadCapture: false, hasLead: false, estimateCount: 0, maxAllowed: 2 });
        setRateLoading(false);
        return;
      }
      if (!check.allowed) {
        // Hard lock — do not log, show lock message.
        setRateCheck(check);
        setRateLoading(false);
        return;
      }
      if (check.needsLeadCapture && !check.hasLead) {
        // Gate: wait for lead submit before logging.
        setRateCheck(check);
        setRateLoading(false);
        return;
      }
      // Allowed + no gate: show price now, log in background. Keeping the
      // "allowed" check-state as the render source avoids a flash where the
      // post-log counter (count = max) accidentally trips the lock branch.
      setRateCheck({ ...check, priceVisible: true });
      setRateLoading(false);
      callRateLimit('log'); // fire-and-forget; errors tolerated
    })();
    return () => { cancelled = true; };
  }, [step]);

  const submitLead = async () => {
    setLeadError('');
    const nameOk  = leadForm.name.trim().length >= 2;
    const phoneOk = leadForm.phone.replace(/\D/g, '').length >= 7;
    if (!nameOk)  { setLeadError('Please enter your name.'); return; }
    if (!phoneOk) { setLeadError('Please enter a valid phone number.'); return; }
    setLeadSubmitting(true);
    const captured = await callRateLimit('capture-lead', { lead: leadForm });
    if (captured.error) {
      setLeadSubmitting(false);
      setLeadError('Something went wrong — please try again, or call us directly.');
      return;
    }
    // Lead captured — reveal the price now, log in background.
    setRateCheck({ ...captured, priceVisible: true });
    setLeadSubmitting(false);
    callRateLimit('log'); // fire-and-forget
  };

  const buildPayload = () => ({
    year:         form.year,
    make:         form.make,
    model:        form.model,
    vehicle:      `${form.year} ${form.make} ${form.model}`.trim(),
    mileage:      form.mileage,
    categoryId:   form.categoryId,
    categoryName: activeCategory?.name || '',
    symptoms:     form.symptoms,
    otherSymptoms:form.otherSymptoms,
    severity:     form.severity,
    severityLabel:severityLabels[form.severity - 1],
    onset:        form.onset,
    onsetLabel:   onsetOptions.find(o => o.value === form.onset)?.label || '',
    diyAttempted: form.diyAttempted,
    diyDetails:   form.diyDetails,
    shopVisited:  form.shopVisited,
    shopDetails:  form.shopDetails,
    estimate,
  });

  const handleRequestQuote = () => {
    if (typeof onRequestPreciseQuote === 'function') {
      onRequestPreciseQuote(buildPayload());
    }
  };

  return (
    <div className="estimator solid-box" ref={rootRef}>
      {/* HEADER */}
      <div className="est-head">
        <div className="est-head-text">
          <span className="subtitle accent-line">Instant Pricing</span>
          <h3>Build Your <span className="title-accent">Estimate.</span></h3>
          <p>Four quick steps. Powered by a live vehicle database &amp; real Ontario repair pricing.</p>
        </div>
        <div className="est-head-trust">
          <div><Shield /><span>No obligation</span></div>
          <div><Clock /><span>90-second form</span></div>
          <div><Phone /><span>Precise quote before work begins</span></div>
        </div>
      </div>

      {/* PROGRESS BAR */}
      <div className="est-progress">
        {STEPS.map((s, i) => (
          <React.Fragment key={s.id}>
            <div
              className={`est-step-indicator${i === step ? ' active' : ''}${i < step ? ' done' : ''}`}
              onClick={() => { if (i < step) setStep(i); }}
            >
              <span className="est-step-dot">
                {i < step ? <Check /> : s.icon}
              </span>
              <span className="est-step-label">{s.label}</span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`est-step-bar${i < step ? ' done' : ''}`} />
            )}
          </React.Fragment>
        ))}
      </div>

      <div className="est-body">
        {/* ── STEP 1: VEHICLE ── */}
        {step === 0 && (
          <div className="est-panel">
            <h4 className="est-panel-title">Tell us about your vehicle.</h4>

            <div className="est-grid">
              <div className="est-field">
                <label>Model Year</label>
                <select value={form.year} onChange={e => update({ year: e.target.value, make: '', model: '' })}>
                  <option value="" disabled hidden>Select year...</option>
                  {years.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>

              <div className="est-field">
                <label>Make {makesLoading && <Loader2 className="spin-icon" />}</label>
                <select
                  value={form.make}
                  onChange={e => update({ make: e.target.value, model: '' })}
                  disabled={!form.year || makesLoading}
                >
                  <option value="" disabled hidden>Select make...</option>
                  {makes.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>

              <div className="est-field">
                <label>Model {modelsLoading && <Loader2 className="spin-icon" />}</label>
                {models.length > 0 ? (
                  <select
                    value={form.model}
                    onChange={e => update({ model: e.target.value })}
                    disabled={!form.make || modelsLoading}
                  >
                    <option value="" disabled hidden>Select model...</option>
                    {models.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder={form.make ? 'Type your model (e.g. 3 Series)' : 'Pick a make first'}
                    value={form.model}
                    onChange={e => update({ model: e.target.value })}
                    disabled={!form.make || modelsLoading}
                  />
                )}
              </div>

              <div className="est-field">
                <label>Mileage (km) — optional</label>
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  placeholder="e.g. 142000"
                  value={form.mileage}
                  onChange={e => update({ mileage: e.target.value })}
                />
              </div>
            </div>
          </div>
        )}

        {/* ── STEP 2: PROBLEM ── */}
        {step === 1 && (
          <div className="est-panel">
            <h4 className="est-panel-title">What&apos;s the issue?</h4>
            <p className="est-panel-hint">Pick the closest match — you&apos;ll add specifics next.</p>

            <div className="est-categories">
              {problemCategories.map(cat => (
                <button
                  type="button"
                  key={cat.id}
                  className={`est-category-card${form.categoryId === cat.id ? ' selected' : ''}`}
                  onClick={() => update({ categoryId: cat.id, symptoms: [] })}
                >
                  <span className="est-category-icon">{iconMap[cat.icon] || <Wrench />}</span>
                  <span className="est-category-name">{cat.name}</span>
                  {FEATURES.ESTIMATOR_SHOW_PRICE && (
                    <span className="est-category-range">${cat.estimate.low} – ${cat.estimate.high}</span>
                  )}
                  <span className="est-category-desc">{cat.description}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ── STEP 3: DETAILS ── */}
        {step === 2 && activeCategory && (
          <div className="est-panel">
            <h4 className="est-panel-title">Details for: <span className="title-accent">{activeCategory.name}</span></h4>
            <p className="est-panel-hint">Check every symptom you&apos;re seeing. More detail = more accurate quote.</p>

            {/* Skip-details shortcut for customers who already know what they need */}
            <label className={`est-skip-row${form.skipDetails ? ' checked' : ''}`}>
              <input
                type="checkbox"
                checked={form.skipDetails}
                onChange={e => update({ skipDetails: e.target.checked })}
              />
              <span className="est-symptom-check"><Check /></span>
              <span className="est-skip-text">
                <strong>I already know which service I need</strong>
                <span className="est-skip-sub">Skip the questions and go straight to the request.</span>
              </span>
            </label>

            {!form.skipDetails && (
              <>
                <div className="est-symptoms">
                  {activeCategory.symptoms.map(s => (
                    <label key={s} className={`est-symptom${form.symptoms.includes(s) ? ' checked' : ''}`}>
                      <input type="checkbox" checked={form.symptoms.includes(s)} onChange={() => toggleSymptom(s)} />
                      <span className="est-symptom-check"><Check /></span>
                      <span>{s}</span>
                    </label>
                  ))}
                </div>

                <div className="est-field">
                  <label>Anything else? (optional)</label>
                  <textarea
                    rows="3"
                    placeholder="Describe the noise, smell, or behaviour in your own words..."
                    value={form.otherSymptoms}
                    onChange={e => update({ otherSymptoms: e.target.value })}
                  />
                </div>

                <div className="est-grid">
                  <div className="est-field">
                    <label>How long has this been happening?</label>
                    <select value={form.onset} onChange={e => update({ onset: e.target.value })}>
                      <option value="" disabled hidden>Select...</option>
                      {onsetOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>

                  <div className="est-field">
                    <label>How severe does it feel?</label>
                    <div className="est-severity">
                      <input
                        type="range" min="1" max="5" value={form.severity}
                        onChange={e => update({ severity: parseInt(e.target.value, 10) })}
                      />
                      <div className="est-severity-readout">
                        <span className="est-severity-num">{form.severity}/5</span>
                        <span className="est-severity-text">{severityLabels[form.severity - 1]}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="est-checks">
                  <label className={`est-check-row${form.diyAttempted ? ' checked' : ''}`}>
                    <input type="checkbox" checked={form.diyAttempted} onChange={e => update({ diyAttempted: e.target.checked })} />
                    <span className="est-symptom-check"><Check /></span>
                    <span>I&apos;ve already attempted a DIY repair</span>
                  </label>
                  {form.diyAttempted && (
                    <textarea rows="2" placeholder="What did you try? (parts swapped, tests done, etc.)"
                      value={form.diyDetails} onChange={e => update({ diyDetails: e.target.value })} />
                  )}

                  <label className={`est-check-row${form.shopVisited ? ' checked' : ''}`}>
                    <input type="checkbox" checked={form.shopVisited} onChange={e => update({ shopVisited: e.target.checked })} />
                    <span className="est-symptom-check"><Check /></span>
                    <span>Another shop has already looked at it</span>
                  </label>
                  {form.shopVisited && (
                    <textarea rows="2" placeholder="What did they say or do?"
                      value={form.shopDetails} onChange={e => update({ shopDetails: e.target.value })} />
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* ── STEP 4: RESULT ── */}
        {step === 3 && (
          <div className="est-panel">
            <h4 className="est-panel-title">
              Your <span className="title-accent">
                {FEATURES.ESTIMATOR_SHOW_PRICE ? 'Instant Estimate.' : 'Request Summary.'}
              </span>
            </h4>
            <p className="est-panel-hint">
              {FEATURES.ESTIMATOR_SHOW_PRICE
                ? 'Based on your vehicle, severity and symptoms. A precise quote is confirmed before work begins — the final price may vary slightly on-site.'
                : 'Your details are ready. Send a quote request and we\'ll get back to you with a precise price.'}
            </p>

            {/* Price range — only if toggle is on */}
            {FEATURES.ESTIMATOR_SHOW_PRICE && estimate && (() => {
              if (rateLoading) {
                return (
                  <div className="est-quote est-quote-loading">
                    <Loader2 className="est-spin" />
                    <span>Preparing your estimate…</span>
                  </div>
                );
              }
              // Short-circuit: once we've decided this estimate is allowed to show,
              // keep showing it even if the post-log counter would trip other branches.
              const priceAllowed = rateCheck?.priceVisible === true;
              if (!priceAllowed && rateCheck && !rateCheck.allowed) {
                return (
                  <div className="est-quote est-quote-locked">
                    <span className="est-quote-label">Estimate limit reached</span>
                    <p className="est-quote-locked-text">
                      You&apos;ve used your free weekly estimates. For more quotes or a precise
                      price on this job, please call us directly.
                    </p>
                    <a href="tel:519-617-7214" className="btn btn-primary btn-arrow est-lock-cta">
                      <Phone /> Call 519-617-7214
                      <span className="btn-arrow-icon">→</span>
                    </a>
                    <span className="est-quote-hint">
                      Limit resets after 7 days. Your vehicle and problem details are still shown below.
                    </span>
                  </div>
                );
              }
              if (!priceAllowed && rateCheck && rateCheck.needsLeadCapture && !rateCheck.hasLead) {
                return (
                  <div className="est-quote est-quote-gated">
                    <span className="est-quote-label">One more step for your estimate</span>
                    <p className="est-quote-gated-text">
                      You&apos;ve already seen 2 instant estimates. Drop us your name and
                      phone to see this one — we only use it to confirm your quote and never share it.
                    </p>
                    <div className="est-lead-form">
                      <input
                        type="text"
                        value={leadForm.name}
                        onChange={e => setLeadForm(f => ({ ...f, name: e.target.value }))}
                        placeholder="Your name"
                        autoComplete="name"
                        maxLength={100}
                      />
                      <input
                        type="tel"
                        value={leadForm.phone}
                        onChange={e => setLeadForm(f => ({ ...f, phone: e.target.value }))}
                        placeholder="Phone (e.g. 519-555-0100)"
                        autoComplete="tel"
                        maxLength={40}
                      />
                      {leadError && <span className="est-lead-error">{leadError}</span>}
                      <button
                        type="button"
                        className="btn btn-primary btn-arrow est-lead-submit"
                        onClick={submitLead}
                        disabled={leadSubmitting}
                      >
                        {leadSubmitting
                          ? (<><Loader2 className="est-spin" /> Unlocking…</>)
                          : (<>Show my estimate <span className="btn-arrow-icon">→</span></>)}
                      </button>
                      <a href="tel:519-617-7214" className="est-lead-callout">or call 519-617-7214</a>
                    </div>
                  </div>
                );
              }
              return (
                <div className="est-quote">
                  <span className="est-quote-label">Preliminary estimate (CAD) — labour + common parts</span>
                  <span className="est-quote-price">
                    ${estimate.low.toLocaleString()} – ${estimate.high.toLocaleString()}
                  </span>
                  <span className="est-quote-hint">
                    Typical range for this category: ${estimate.catLow} – ${estimate.catHigh}.
                    A precise quote is confirmed before any work begins.
                    The final price may vary slightly based on what we find on-site — you always approve first.
                  </span>
                </div>
              );
            })()}

            <div className="est-summary">
              <div className="est-summary-row">
                <span>Vehicle</span>
                <span>{form.year} {form.make} {form.model}{form.mileage ? ` · ${form.mileage} km` : ''}</span>
              </div>
              <div className="est-summary-row">
                <span>Issue</span>
                <span>{activeCategory?.name}</span>
              </div>
              <div className="est-summary-row">
                <span>Severity</span>
                <span>{form.severity}/5 — {severityLabels[form.severity - 1]}</span>
              </div>
              <div className="est-summary-row">
                <span>Symptoms</span>
                <span>{form.symptoms.length} checked{form.otherSymptoms ? ' + notes' : ''}</span>
              </div>
            </div>

            {/* Dual CTA — Book Appointment OR Request a Quote */}
            <div className="est-dual-cta">
              <div className="est-single-cta-card est-cta-book">
                <span className="est-choice-icon"><ClipboardCheck /></span>
                <div className="est-single-cta-text">
                  <h5>Book Appointment</h5>
                  <p>
                    Your vehicle, problem and symptoms are automatically carried over —
                    just pick a date and time.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-arrow est-single-cta-btn"
                  onClick={() => {
                    sessionStorage.setItem('mar_estimate', JSON.stringify(buildPayload()));
                    window.location.href = '/booking';
                  }}
                >
                  Book Appointment
                  <span className="btn-arrow-icon">→</span>
                </button>
              </div>

              <div className="est-single-cta-card est-cta-quote">
                <span className="est-choice-icon"><ClipboardCheck /></span>
                <div className="est-single-cta-text">
                  <h5>Request a Quote</h5>
                  <p>
                    Your details are pre-filled. We&apos;ll send a precise quote
                    before any work begins — no obligation.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost est-single-cta-btn"
                  onClick={handleRequestQuote}
                >
                  Request a Quote →
                </button>
              </div>
            </div>

            <div className="est-result-extra">
              <button type="button" className="est-link-btn" onClick={reset}>← New estimate</button>
              <a href="tel:519-617-7214" className="est-link-btn">Call directly: 519-617-7214</a>
            </div>
          </div>
        )}

        {/* BACK / NEXT NAVIGATION (steps 0–2) */}
        {step < 3 && (
          <div className="est-nav">
            <button type="button" className="btn btn-ghost" onClick={prev} disabled={step === 0}>
              <ChevronLeft /> Back
            </button>
            <button type="button" className="btn btn-primary btn-arrow" onClick={next} disabled={!canProceed()}>
              Next: {STEPS[step + 1].label}
              <span className="btn-arrow-icon">→</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Estimator;
