import React, { useEffect, useState } from 'react';
import elisLogo from '../assets/elis-logo.png';
import { useLanguage } from '../i18n/LanguageContext';
import type { TKey } from '../i18n/translations';

const STEPS: { p: number; key: TKey }[] = [
  { p: 18, key: 'loading.step1' },
  { p: 42, key: 'loading.step2' },
  { p: 68, key: 'loading.step3' },
  { p: 88, key: 'loading.step4' },
  { p: 100, key: 'loading.step5' },
];

const LoadingScreen: React.FC = () => {
  const { t } = useLanguage();
  const [step, setStep] = useState(0);

  useEffect(() => {
    let i = 0;
    const interval = setInterval(() => {
      i++;
      if (i < STEPS.length) setStep(i);
      else clearInterval(interval);
    }, 520);
    return () => clearInterval(interval);
  }, []);

  const progress = STEPS[step].p;
  const current = STEPS[step];

  return (
    <div className="ls-root">
      {/* Soft brand blobs */}
      <div className="ls-blob ls-blob-a" />
      <div className="ls-blob ls-blob-b" />
      <div className="ls-dots" />

      <div className="ls-card">
        {/* Logo with animated ring */}
        <div className="ls-logo-wrap">
          <div className="ls-ring" />
          <div className="ls-logo-inner">
            <img src={elisLogo} alt="Elis" className="ls-logo" />
          </div>
        </div>

        <h1 className="ls-title">
          Data<span>lytics</span>
        </h1>
        <p className="ls-tagline">{t('loading.tagline')}</p>

        {/* Progress */}
        <div className="ls-progress-head">
          <span key={current.key} className="ls-status">{t(current.key)}{progress < 100 ? '…' : ''}</span>
          <span className="ls-pct">{progress}%</span>
        </div>
        <div className="ls-track">
          <div className="ls-fill" style={{ width: `${progress}%` }} />
        </div>

        {/* Steps checklist */}
        <ul className="ls-steps">
          {STEPS.slice(0, 4).map((s, idx) => {
            const done = step > idx || step === STEPS.length - 1;
            const active = step === idx;
            return (
              <li key={s.key} className={`ls-step ${done ? 'done' : ''} ${active ? 'active' : ''}`}>
                <span className="ls-step-icon">{done ? '✓' : active ? '' : ''}</span>
                {t(s.key)}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="ls-footer">
        <span className="ls-lock">🔒</span> {t('loading.secure')} · Elis Brasil · v3.0
      </div>

      <style>{`
        .ls-root {
          width: 100%; height: 100%; min-height: 100dvh;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          position: relative; overflow: hidden; padding: 16px 0 44px;
          background: linear-gradient(160deg, #F7FBFE 0%, #EAF4FB 55%, #E3EEF9 100%);
          font-family: var(--font-sans);
        }
        .ls-blob { position: absolute; border-radius: 9999px; filter: blur(90px); pointer-events: none; }
        .ls-blob-a { width: 520px; height: 520px; top: -160px; left: -140px; background: #18C3DA; opacity: .22; animation: ls-float 7s ease-in-out infinite; }
        .ls-blob-b { width: 460px; height: 460px; bottom: -160px; right: -120px; background: #2B3A9E; opacity: .14; animation: ls-float 9s ease-in-out infinite reverse; }
        .ls-dots {
          position: absolute; inset: 0; opacity: .5;
          background-image: radial-gradient(rgba(30,111,184,.12) 1px, transparent 1px);
          background-size: 22px 22px;
          mask-image: radial-gradient(ellipse at center, #000 30%, transparent 75%);
          -webkit-mask-image: radial-gradient(ellipse at center, #000 30%, transparent 75%);
        }
        .ls-card {
          position: relative; z-index: 1;
          width: min(420px, calc(100% - 28px));
          padding: clamp(24px, 5vw, 40px) clamp(20px, 5vw, 36px) clamp(22px, 4vw, 30px);
          background: rgba(255,255,255,.82);
          backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
          border: 1px solid rgba(30,111,184,.10);
          border-radius: 24px;
          box-shadow: 0 30px 70px -20px rgba(22, 60, 130, .25), 0 2px 6px rgba(22,60,130,.05);
          text-align: center;
          animation: ls-in .6s cubic-bezier(.16,1,.3,1);
        }
        .ls-logo-wrap { position: relative; width: 96px; height: 96px; margin: 0 auto 20px; }
        .ls-ring {
          position: absolute; inset: 0; border-radius: 9999px;
          background: conic-gradient(from 0deg, #18C3DA, #1E6FB8, #23237E, transparent 70%);
          animation: ls-spin 1.4s linear infinite;
          -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px));
                  mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px));
        }
        .ls-logo-inner {
          position: absolute; inset: 8px; border-radius: 9999px; background: #fff;
          display: flex; align-items: center; justify-content: center;
          box-shadow: 0 8px 22px rgba(30,111,184,.18);
        }
        .ls-logo { width: 52px; height: 52px; object-fit: contain; animation: ls-pulse 2s ease-in-out infinite; }
        .ls-title { margin: 0; font-size: 30px; font-weight: 800; letter-spacing: -.02em; color: #1B2A6B; }
        .ls-title span { background: linear-gradient(90deg, #18C3DA, #1E6FB8); -webkit-background-clip: text; background-clip: text; color: transparent; }
        .ls-tagline { margin: 4px 0 28px; font-size: 12px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: #6B7FA6; }
        .ls-progress-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-size: 13px; }
        .ls-status { color: #1E3A7B; font-weight: 600; animation: ls-fade .35s ease-out; text-align: left; }
        .ls-pct { color: #1E6FB8; font-weight: 700; font-variant-numeric: tabular-nums; }
        .ls-track { height: 8px; background: #E6EEF7; border-radius: 9999px; overflow: hidden; }
        .ls-fill {
          height: 100%; border-radius: 9999px;
          background: linear-gradient(90deg, #18C3DA, #1E6FB8 60%, #23237E);
          transition: width .5s cubic-bezier(.4,0,.2,1);
          position: relative;
        }
        .ls-fill::after {
          content: ''; position: absolute; inset: 0;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,.55), transparent);
          background-size: 200% 100%; animation: shimmer 1.4s infinite;
        }
        .ls-steps { list-style: none; padding: 0; margin: 22px 0 0; display: grid; gap: 8px; text-align: left; }
        .ls-step { display: flex; align-items: center; gap: 10px; font-size: 12.5px; color: #9AA9C4; transition: color .3s; }
        .ls-step.active { color: #1E3A7B; font-weight: 600; }
        .ls-step.done { color: #3A4F7E; }
        .ls-step-icon {
          width: 18px; height: 18px; border-radius: 9999px; flex-shrink: 0;
          display: inline-flex; align-items: center; justify-content: center;
          font-size: 10px; font-weight: 800; color: #fff;
          border: 2px solid #D6E1EE; background: #fff; transition: all .3s;
        }
        .ls-step.active .ls-step-icon { border-color: #18C3DA; border-top-color: transparent; animation: ls-spin .8s linear infinite; }
        .ls-step.done .ls-step-icon { background: linear-gradient(135deg, #18C3DA, #1E6FB8); border-color: transparent; }
        .ls-footer { position: absolute; bottom: 24px; font-size: 11px; color: #7B8BAA; letter-spacing: .04em; z-index: 1; }
        .ls-lock { filter: grayscale(.2); }
        @keyframes ls-spin { to { transform: rotate(360deg); } }
        @keyframes ls-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(.92); } }
        @keyframes ls-float { 0%,100% { transform: translate(0,0); } 50% { transform: translate(30px, 20px); } }
        @keyframes ls-in { from { opacity: .92; transform: translateY(10px) scale(.985); } to { opacity: 1; transform: none; } }
        @keyframes ls-fade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
      `}</style>
    </div>
  );
};

export default LoadingScreen;
