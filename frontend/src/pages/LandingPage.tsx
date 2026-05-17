import { Fragment, useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Paperclip, ArrowUp, Zap, Sparkles } from 'lucide-react';
import './LandingPage.css';

type Lang = 'pt' | 'en';
type Phase = 'think' | 'type' | 'hold';

const COPY = {
  pt: {
    eyebrow: 'λόγος',
    eyebrowDef: 'n. palavra, razão, lógica',
    title1: 'A conversa',
    title2: 'que ',
    title3: 'pensa',
    title4: ' com você.',
    sub: 'Logos é o seu copiloto de IA brasileiro. Pergunte, anexe arquivos, gere gráficos — tudo numa interface feita pra estudar, escrever e pensar em voz alta.',
    ctaPrimary: 'Criar minha conta',
    ctaGhost: 'Já tenho conta',
    statusLive: 'AGORA ONLINE',
    fact1: 'Groq · OpenRouter · Ollama',
    fact2: 'PDF · CSV · XLSX · imagens',
    navLogin: 'Entrar',
    footerTag1: 'Pense em voz alta.',
    footerTag2: ' Com ',
    footerTag3: 'razão.',
    footerLeft: '© 2026 — Logos. TCC em Sistemas de Informação.',
    footerRight: 'Construído por João Paulo Souza Dare — UFLA',
    footerSections: [
      {
        title: 'Acadêmico',
        links: [
          { label: 'UFLA · SI', href: 'https://dcc.ufla.br' },
          { label: 'Documentação', href: 'https://github.com/joaopaulodaree/TCC/blob/main/README.md' },
          { label: 'Repositório', href: 'https://github.com/joaopaulodaree/TCC' },
        ],
      },
      {
        title: 'Contato',
        links: [
          { label: 'Email', href: 'mailto:joaopaulodare@gmail.com' },
          { label: 'GitHub', href: 'https://github.com/joaopaulodaree' },
          { label: 'LinkedIn', href: 'https://linkedin.com/in/joaopaulodare' },
          { label: 'Bug report', href: 'https://github.com/joaopaulodaree/TCC/issues' },
        ],
      },
    ],
    demoUrl: 'logos.app — sua conversa',
    demoPlaceholder: 'Digite sua mensagem…',
  },
  en: {
    eyebrow: 'λόγος',
    eyebrowDef: 'n. word, reason, logic',
    title1: 'The chat',
    title2: 'that ',
    title3: 'thinks',
    title4: ' with you.',
    sub: 'Logos is a Brazilian AI copilot. Ask questions, drop in files, plot charts — all inside an interface built to study, write and think out loud.',
    ctaPrimary: 'Create my account',
    ctaGhost: 'I already have one',
    statusLive: 'LIVE NOW',
    fact1: 'Groq · OpenRouter · Ollama',
    fact2: 'PDF · CSV · XLSX · images',
    navLogin: 'Sign in',
    footerTag1: 'Think out loud.',
    footerTag2: ' With ',
    footerTag3: 'reason.',
    footerLeft: '© 2026 — Logos. Information Systems thesis.',
    footerRight: 'Built by João Paulo Souza Dare — UFLA',
    footerSections: [
      {
        title: 'Academic',
        links: [
          { label: 'UFLA · IS', href: 'https://dcc.ufla.br' },
          { label: 'Documentation', href: 'https://github.com/joaopaulodaree/TCC/blob/main/README.md' },
          { label: 'Repository', href: 'https://github.com/joaopaulodaree/TCC' },
        ],
      },
      {
        title: 'Contact',
        links: [
          { label: 'Email', href: 'mailto:joaopaulodare@gmail.com' },
          { label: 'GitHub', href: 'https://github.com/joaopaulodaree' },
          { label: 'LinkedIn', href: 'https://linkedin.com/in/joaopaulodare' },
          { label: 'Bug report', href: 'https://github.com/joaopaulodaree/TCC/issues' },
        ],
      },
    ],
    demoUrl: 'logos.app — your chat',
    demoPlaceholder: 'Type your message…',
  },
} as const;

const SCRIPTS = {
  pt: [
    {
      user: 'Explica em uma frase o que significa "logos" em grego.',
      bot: 'Em grego antigo, **λόγος (lógos)** é palavra, razão e princípio — a ideia de que o mundo pode ser compreendido pela linguagem e pela lógica.',
    },
    {
      user: 'Resume esse PDF de 40 páginas em 5 bullets.',
      bot: 'Claro — analisei o arquivo. Aqui estão os pontos principais:\n• Tese central do autor sobre redes neurais\n• Três experimentos com resultados estatisticamente significativos\n• Limitações reconhecidas no capítulo 4\n• Conclusões aplicáveis ao seu projeto\n• Bibliografia com 12 referências relevantes',
    },
    {
      user: 'Gera um gráfico das vendas por trimestre.',
      bot: 'Feito. Gerei um gráfico de barras com os 4 trimestres — o Q3 ficou 18% acima da média anual. Quer que eu explore os dados de Q4 também?',
    },
  ],
  en: [
    {
      user: 'Explain what "logos" means in Greek in one sentence.',
      bot: 'In ancient Greek, **λόγος (lógos)** means word, reason and principle — the idea that the world can be understood through language and logic.',
    },
    {
      user: 'Summarize this 40-page PDF in 5 bullets.',
      bot: "Sure — I went through the file. Here are the main points:\n• Author's central thesis on neural networks\n• Three experiments with statistically significant results\n• Limitations acknowledged in chapter 4\n• Conclusions applicable to your project\n• Bibliography with 12 relevant references",
    },
    {
      user: 'Plot the sales by quarter for me.',
      bot: 'Done. I generated a bar chart for all 4 quarters — Q3 came in 18% above the annual mean. Want me to dig into Q4 too?',
    },
  ],
};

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

function ChatDemo({ lang }: { lang: Lang }) {
  const scripts = SCRIPTS[lang];
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<Phase>('think');
  const [userVisible, setUserVisible] = useState(false);
  const [typed, setTyped] = useState('');
  const [history, setHistory] = useState<(typeof scripts)[number][]>([]);
  const streamRef = useRef<HTMLDivElement>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    setHistory([]);
    setRound(0);
    setPhase('think');
    setUserVisible(false);
    setTyped('');
  }, [lang]);

  useEffect(() => {
    const current = scripts[round % scripts.length];
    const timers = timersRef.current;

    setUserVisible(false);
    setTyped('');
    setPhase('think');

    timers.push(setTimeout(() => setUserVisible(true), 350));
    timers.push(setTimeout(() => setPhase('type'), 1500));

    const reply = current.bot;
    const speed = Math.max(14, Math.min(28, 1400 / reply.length));
    let i = 0;

    const startTyping = () => {
      const tick = () => {
        i += 1;
        setTyped(reply.slice(0, i));
        if (i < reply.length) {
          timers.push(setTimeout(tick, speed + Math.random() * 30 - 10));
        } else {
          setPhase('hold');
          timers.push(
            setTimeout(() => {
              setHistory(h => [...h, current].slice(-2));
              setRound(r => r + 1);
            }, 3200)
          );
        }
      };
      timers.push(setTimeout(tick, 100));
    };

    timers.push(setTimeout(startTyping, 1600));

    return () => {
      timers.forEach(clearTimeout);
      timersRef.current = [];
    };
  }, [round, lang]);

  useEffect(() => {
    if (streamRef.current) {
      streamRef.current.scrollTop = streamRef.current.scrollHeight;
    }
  }, [typed, userVisible, phase, history]);

  const current = scripts[round % scripts.length];
  const copy = COPY[lang];

  return (
    <div className="demo-frame">
      <div className="demo-titlebar">
        <div className="demo-dots">
          <span /><span /><span />
        </div>
        <div className="demo-url">{copy.demoUrl}</div>
        <div style={{ width: 50 }} />
      </div>

      <div className="demo-body">
        <div className="demo-stream" ref={streamRef}>
          <div className="demo-fade" />

          {history.map((h, idx) => (
            <Fragment key={`h-${idx}`}>
              <div className="demo-msg user">
                <div className="demo-bubble">{h.user}</div>
              </div>
              <div className="demo-msg bot">
                <div className="demo-avatar"><Sparkles size={14} strokeWidth={2} /></div>
                <div className="demo-bubble">{renderBubble(h.bot)}</div>
              </div>
            </Fragment>
          ))}

          {userVisible && (
            <div className="demo-msg user">
              <div className="demo-bubble">{current.user}</div>
            </div>
          )}

          {userVisible && phase === 'think' && (
            <div className="demo-msg bot">
              <div className="demo-avatar"><Sparkles size={14} strokeWidth={2} /></div>
              <div className="demo-bubble">
                <div className="demo-thinking"><span /><span /><span /></div>
              </div>
            </div>
          )}

          {userVisible && (phase === 'type' || phase === 'hold') && (
            <div className="demo-msg bot">
              <div className="demo-avatar"><Sparkles size={14} strokeWidth={2} /></div>
              <div className="demo-bubble">
                {renderBubble(typed)}
                {phase === 'type' && <span className="demo-caret" />}
              </div>
            </div>
          )}
        </div>

        <div className="demo-input">
          <Paperclip size={16} strokeWidth={1.6} style={{ color: 'var(--t-faint)', flexShrink: 0 }} />
          <div className="demo-input-text">{copy.demoPlaceholder}</div>
          <div className="demo-input-send"><ArrowUp size={16} strokeWidth={2.4} /></div>
        </div>
      </div>
    </div>
  );
}

export function LandingPage() {
  const navigate = useNavigate();
  const [lang, setLang] = useState<Lang>(() => {
    const stored = localStorage.getItem('logos-lang');
    return stored === 'en' ? 'en' : 'pt';
  });

  const copy = COPY[lang];

  function switchLang(next: Lang) {
    setLang(next);
    localStorage.setItem('logos-lang', next);
  }

  return (
    <div className="landing-page">
      {/* ── Nav ──────────────────────────────────────────── */}
      <nav className="lp-nav">
        <button className="lp-nav-brand" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <div className="lp-brand-mark"><Zap size={16} color="#fff" /></div>
          <span className="lp-brand-name">Logos</span>
        </button>

        <div className="lp-nav-right">
          <button className="lp-btn lp-btn-ghost lp-nav-login" onClick={() => navigate('/login')}>
            {copy.navLogin}
          </button>
          <div className="lp-lang-toggle">
            <button className={lang === 'pt' ? 'active' : ''} onClick={() => switchLang('pt')}>PT</button>
            <button className={lang === 'en' ? 'active' : ''} onClick={() => switchLang('en')}>EN</button>
          </div>
        </div>
      </nav>

      {/* ── Hero ─────────────────────────────────────────── */}
      <main className="lp-landing">
        <div className="lp-hero">
          <div className="lp-hero-text lp-stagger">
            <div className="lp-hero-meta">
              <span className="lp-ring" />
              <span className="lp-greek">{copy.eyebrow}</span>
              <span>·</span>
              <span>{copy.eyebrowDef}</span>
            </div>

            <h1 className="lp-hero-title">
              {copy.title1}<br />
              {copy.title2}<em>{copy.title3}</em>{copy.title4}
            </h1>

            <p className="lp-hero-sub">{copy.sub}</p>

            <div className="lp-hero-ctas">
              <button
                className="lp-btn lp-btn-primary"
                onClick={() => navigate('/login?tab=register')}
              >
                {copy.ctaPrimary}
                <ArrowRight size={15} strokeWidth={2.2} className="lp-arrow" />
              </button>
              <button className="lp-btn lp-btn-ghost" onClick={() => navigate('/login')}>
                {copy.ctaGhost}
              </button>
            </div>

            <div className="lp-hero-foot">
              <span className="lp-hero-live">
                <span className="lp-dot" />
                <strong>{copy.statusLive}</strong>
              </span>
              <span>{copy.fact1}</span>
              <span>{copy.fact2}</span>
            </div>
          </div>

          <div className="lp-hero-demo">
            <ChatDemo lang={lang} />
          </div>
        </div>
      </main>

      {/* ── Footer ───────────────────────────────────────── */}
      <footer className="lp-footer">
        <div className="lp-footer-orn" aria-hidden="true">
          <svg viewBox="0 0 400 400" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="200" cy="200" r="195" stroke="currentColor" strokeWidth="1" />
            <circle cx="200" cy="200" r="150" stroke="currentColor" strokeWidth="1" strokeDasharray="4 8" />
            <circle cx="200" cy="200" r="105" stroke="currentColor" strokeWidth="1" />
            <circle cx="200" cy="200" r="60" stroke="currentColor" strokeWidth="1" strokeDasharray="4 8" />
            <circle cx="200" cy="200" r="12" fill="currentColor" opacity="0.6" />
          </svg>
        </div>

        <div className="lp-footer-inner">
          <div className="lp-footer-brand">
            <div className="lp-footer-mark-row">
              <div className="lp-brand-mark"><Zap size={16} color="#fff" /></div>
              <span className="lp-brand-name">Logos</span>
            </div>
            <p className="lp-footer-tag">
              {copy.footerTag1}{copy.footerTag2}<em>{copy.footerTag3}</em>
            </p>
          </div>

          {copy.footerSections.map(sec => (
            <div className="lp-footer-col" key={sec.title}>
              <h4>{sec.title}</h4>
              <ul>
                {sec.links.map(link => (
                  <li key={link.label}>
                    <a href={link.href} target={link.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="lp-footer-bottom">
          <span>{copy.footerLeft}</span>
          <span className="lp-footer-built">{copy.footerRight}</span>
        </div>
      </footer>
    </div>
  );
}
