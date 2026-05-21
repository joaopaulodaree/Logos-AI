import { useEffect, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import './LoginAIDemo.css';

type Phase = 'think' | 'type' | 'hold';

const SCRIPTS = [
  {
    user: 'Explica em uma frase o que é "logos" em grego.',
    bot: 'Em grego, **λόγος** é palavra, razão e princípio — a ideia de que o mundo pode ser compreendido pela lógica.',
  },
  {
    user: 'Resume os 3 pontos principais do meu PDF.',
    bot: 'Analisei o arquivo. Pontos-chave:\n• Tese central sobre redes neurais\n• Três experimentos com resultados significativos\n• Conclusões aplicáveis ao seu projeto',
  },
  {
    user: 'Gera um gráfico de vendas por trimestre.',
    bot: 'Feito — gerei um gráfico de barras. O **Q3** ficou 18% acima da média anual. Quer analisar o Q4 também?',
  },
];

function renderBubble(text: string) {
  const nodes: React.ReactNode[] = [];
  text.split('\n').forEach((line, li, arr) => {
    line.split(/(\*\*[^*]+\*\*)/g).forEach((seg, si) => {
      if (seg.startsWith('**') && seg.endsWith('**')) {
        nodes.push(<strong key={`${li}-${si}`}>{seg.slice(2, -2)}</strong>);
      } else if (seg) {
        nodes.push(<span key={`${li}-${si}`}>{seg}</span>);
      }
    });
    if (li < arr.length - 1) nodes.push(<br key={`br-${li}`} />);
  });
  return nodes;
}

export function LoginAIDemo() {
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<Phase>('think');
  const [userVisible, setUserVisible] = useState(false);
  const [typed, setTyped] = useState('');
  const [history, setHistory] = useState<(typeof SCRIPTS)[number][]>([]);
  const [mounted, setMounted] = useState(false);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 120);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const current = SCRIPTS[round % SCRIPTS.length];
    const timers = timersRef.current;

    setUserVisible(false);
    setTyped('');
    setPhase('think');

    timers.push(setTimeout(() => setUserVisible(true), 400));
    timers.push(setTimeout(() => setPhase('type'), 1600));

    const reply = current.bot;
    const speed = Math.max(16, Math.min(30, 1600 / reply.length));
    let i = 0;

    const startTyping = () => {
      const tick = () => {
        i += 1;
        setTyped(reply.slice(0, i));
        if (bodyRef.current) {
          bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
        }
        if (i < reply.length) {
          timers.push(setTimeout(tick, speed + Math.random() * 24 - 8));
        } else {
          setPhase('hold');
          timers.push(
            setTimeout(() => {
              setHistory(h => [...h, current].slice(-2));
              setRound(r => r + 1);
            }, 3400)
          );
        }
      };
      timers.push(setTimeout(tick, 80));
    };

    timers.push(setTimeout(startTyping, 1700));

    return () => {
      timers.forEach(clearTimeout);
      timersRef.current = [];
    };
  }, [round]);

  const current = SCRIPTS[round % SCRIPTS.length];

  return (
    <div className={`lai-wrap ${mounted ? 'mounted' : ''}`} aria-hidden="true">
      {/* Floating background nodes (neural net feel) */}
      <div className="lai-nodes">
        {Array.from({ length: 18 }).map((_, i) => (
          <div key={i} className={`lai-node lai-node-${i % 6}`} />
        ))}
      </div>

      <div className="lai-window">
        {/* Title bar */}
        <div className="lai-titlebar">
          <div className="lai-dots">
            <span /><span /><span />
          </div>
          <div className="lai-brand">
            <div className="lai-brand-icon"><Zap size={11} /></div>
            <span>Logos</span>
          </div>
          <div className="lai-status">
            <span className="lai-status-dot" />
            ao vivo
          </div>
        </div>

        {/* Chat body */}
        <div className="lai-body" ref={bodyRef}>
          {/* History */}
          {history.map((item, idx) => (
            <div key={idx} className="lai-exchange lai-faded">
              <div className="lai-user-msg">{item.user}</div>
              <div className="lai-bot-msg">{renderBubble(item.bot)}</div>
            </div>
          ))}

          {/* Current exchange */}
          <div className="lai-exchange">
            {userVisible ? (
              <div className="lai-user-msg lai-slide-in">{current.user}</div>
            ) : null}

            {phase === 'think' && userVisible ? (
              <div className="lai-bot-thinking">
                <span className="lai-thinking-dot" />
                <span className="lai-thinking-dot" />
                <span className="lai-thinking-dot" />
              </div>
            ) : phase !== 'think' ? (
              <div className="lai-bot-msg lai-slide-in">
                {renderBubble(typed)}
                {phase === 'type' ? <span className="lai-caret" /> : null}
              </div>
            ) : null}
          </div>
        </div>

        {/* Input bar (decorative) */}
        <div className="lai-input-bar">
          <div className="lai-input-fake">
            <span className="lai-input-placeholder">Digite sua mensagem…</span>
          </div>
          <button className="lai-send-btn" tabIndex={-1}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M7 12V2M7 2L3 6M7 2L11 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
