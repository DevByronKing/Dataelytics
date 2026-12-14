import React, { useEffect, useState } from 'react';
import elisLogo from '../assets/elis-logo.png';

const LoadingScreen: React.FC = () => {
  const [progress, setProgress] = useState(20);
  const [statusText, setStatusText] = useState('CONECTANDO TELEMETRIA & SUPABASE...');

  useEffect(() => {
    const sequence = [
      { p: 55, text: 'SINCRONIZANDO FAROL DE EXPEDIÇÃO & D-1...' },
      { p: 85, text: 'ATIVANDO COPILOTO IA 360°...' },
      { p: 100, text: 'PLANTA REGIONAL CNN ONLINE.' },
    ];

    let currentStep = 0;
    const interval = setInterval(() => {
      if (currentStep < sequence.length) {
        setProgress(sequence[currentStep].p);
        setStatusText(sequence[currentStep].text);
        currentStep++;
      } else {
        clearInterval(interval);
      }
    }, 260);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="w-full h-full bg-[#050810] flex flex-col items-center justify-center font-mono overflow-hidden relative">
      <div
        className="relative z-10 w-full max-w-md p-8 rounded-2xl backdrop-blur-md"
        style={{
          background: 'rgba(11, 17, 32, 0.88)',
          border: '1px solid rgba(0, 155, 152, 0.3)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.55), 0 0 40px rgba(0, 155, 152, 0.12)',
        }}
      >
        <div className="flex items-center justify-center mb-7">
          <img
            src={elisLogo}
            alt="Elis Logo"
            className="w-14 h-14 object-contain drop-shadow-[0_0_16px_rgba(0,155,152,0.45)]"
          />
          <div className="ml-4">
            <h1 className="text-2xl font-extrabold tracking-widest text-[#F1F5F9]">
              DATAELYTICS
            </h1>
            <p className="text-[10px] tracking-widest text-[#00C9C5] font-semibold">
              ELIS • REGIONAL CNN
            </p>
          </div>
        </div>

        <div className="h-5 mb-3 flex items-center justify-between text-[#00C9C5] text-xs font-semibold tracking-wider">
          <span className="truncate mr-4">{statusText}</span>
          <span className="text-[#F1F5F9] flex-shrink-0">{progress}%</span>
        </div>

        <div className="w-full h-1.5 bg-[#1A2235] rounded-full overflow-hidden">
          <div
            className="h-full transition-all duration-300 ease-out"
            style={{
              width: `${progress}%`,
              background: 'linear-gradient(90deg, #007A78, #00C9C5)',
              boxShadow: '0 0 12px rgba(0, 201, 197, 0.7)',
            }}
          />
        </div>

        <div className="mt-6 flex justify-between text-[10px] text-[#64748B] tracking-widest">
          <span>COALA_ISOLATION: ACTIVE</span>
          <span>BRT_SYNC: v2.5</span>
        </div>
      </div>
    </div>
  );
};

export default LoadingScreen;
