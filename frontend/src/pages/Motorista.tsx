import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../contexts/ToastContext';

export default function Motorista() {
  const [status, setStatus] = useState<'pendente' | 'em_local' | 'concluido'>('pendente');
  const [horario, setHorario] = useState<string | null>(null);
  const toast = useToast();

  const handleAction = () => {
    const now = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (status === 'pendente') {
      setStatus('em_local');
      setHorario(now);
      toast.info('Check-in registrado na doca', `Chegada no Hospital São Lucas às ${now}.`);
    } else if (status === 'em_local') {
      setStatus('concluido');
      setHorario(now);
      toast.success('Romaneio finalizado!', `Entrega de 300 kg confirmada às ${now}.`);
    }
  };

  return (
    <div className="min-h-screen min-h-[100dvh] bg-[#050810] flex flex-col items-center justify-start sm:justify-center p-0 sm:p-4 relative">
      <div className="w-full sm:max-w-[400px] px-4 py-3 sm:px-0 sm:py-0 sm:mb-4 flex items-center justify-between bg-[#050810]">
        <Link
          to="/logistica"
          className="text-xs font-bold px-3.5 py-2 rounded-lg no-underline transition-colors"
          style={{
            background: 'rgba(255,255,255,0.08)',
            color: '#F1F5F9',
            border: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          ← Voltar ao Painel Logístico
        </Link>
        <span className="text-[11px] font-mono text-[#00C9C5] font-semibold">
          LAST-MILE • ELIS
        </span>
      </div>

      {/* Mobile Interface: Full-bleed native on phones (<640px), device mockup frame on desktop (>=640px) */}
      <div className="w-full sm:max-w-[400px] flex-1 sm:flex-initial sm:h-[740px] bg-white rounded-t-3xl sm:rounded-[2.5rem] overflow-hidden shadow-2xl relative border-0 sm:border-[6px] sm:border-slate-800 flex flex-col">
        <div className="text-white p-5 sm:p-6 pt-6 sm:pt-10 rounded-b-3xl shadow-md" style={{ backgroundColor: '#009B98' }}>
          <div className="flex justify-between items-center mb-3">
            <h1 className="text-xl font-bold m-0">Elis Driver App</h1>
            <div className="w-9 h-9 bg-white/20 rounded-full flex items-center justify-center text-sm font-bold">
              CS
            </div>
          </div>
          <p className="text-sm opacity-95 font-medium">Motorista: Carlos Silva</p>
          <p className="text-xs font-mono mt-1 opacity-80">Veículo: FROTA-01 • Planta CNN</p>
        </div>

        <div className="p-5 sm:p-6 space-y-4 sm:space-y-5 bg-slate-50 flex-1 flex flex-col">
          <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200">
            <div className="flex justify-between items-center mb-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Parada Prioritária</span>
              <span className="text-xs font-mono bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-semibold">
                Janela: 14:30
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-800 m-0">Hospital São Lucas</h2>
            <p className="text-xs text-slate-500 mt-1">Doca Assistencial B • Contrato Crítico SLA</p>
          </div>

          <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3 m-0">
              Romaneio Conferido via RFID
            </h3>
            <ul className="space-y-3 m-0 p-0 list-none">
              <li className="flex items-center gap-3">
                <input type="checkbox" className="w-4 h-4 accent-teal-600" checked={status === 'concluido'} readOnly />
                <span className="text-sm text-slate-700">Enxoval Cirúrgico Esterilizado (250 kg)</span>
              </li>
              <li className="flex items-center gap-3">
                <input type="checkbox" className="w-4 h-4 accent-teal-600" checked={status === 'concluido'} readOnly />
                <span className="text-sm text-slate-700">Uniformes Privativos UTI (50 kg)</span>
              </li>
            </ul>
          </div>

          <div className="mt-auto pt-4">
            {status === 'pendente' && (
              <button
                onClick={handleAction}
                className="w-full bg-[#002D72] text-white font-bold text-base py-4 rounded-2xl shadow-lg active:scale-95 transition-all"
              >
                📍 Confirmar Chegada na Doca
              </button>
            )}

            {status === 'em_local' && (
              <div className="space-y-2.5">
                <p className="text-center text-xs font-bold text-[#002D72]">
                  Check-in confirmado às {horario}
                </p>
                <button
                  onClick={handleAction}
                  className="w-full bg-[#009B98] text-white font-bold text-base py-4 rounded-2xl shadow-lg active:scale-95 transition-all"
                >
                  ✅ Finalizar Entrega & Coletar Assinatura
                </button>
              </div>
            )}

            {status === 'concluido' && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl text-center shadow-sm">
                <p className="text-2xl mb-1">✅</p>
                <p className="font-bold text-sm">Entrega Sincronizada com a Planta!</p>
                <p className="text-xs mt-1">Baixa registrada às {horario} BRT.</p>
                <button
                  className="mt-3 text-xs font-bold underline text-emerald-700"
                  onClick={() => setStatus('pendente')}
                >
                  Simular próxima parada
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
