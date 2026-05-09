import { useEffect, useState } from 'react';
import { GeneratedArtifactsCard } from '../components/chat/GeneratedArtifactsCard';
import type { GeneratedDashboardToolResult } from '../services/chat.service';
import './GenerateDashboardReplayPage.css';

type ReplayTurn = {
  label: string;
  prompt: string;
  artifact?: GeneratedDashboardToolResult;
  error?: string;
};

type ReplayScenario = {
  id: string;
  description: string;
  turns: ReplayTurn[];
};

type ReplayReport = {
  generatedAt: string;
  scenarios: ReplayScenario[];
};

export function GenerateDashboardReplayPage() {
  const [report, setReport] = useState<ReplayReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    fetch('/generate-dashboard-replay/latest.json')
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('Replay ainda nao gerado.');
        }

        return response.json() as Promise<ReplayReport>;
      })
      .then((nextReport) => {
        if (active) setReport(nextReport);
      })
      .catch((nextError: unknown) => {
        if (!active) return;
        setError(nextError instanceof Error ? nextError.message : 'Falha ao carregar replay.');
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="generate-dashboard-replay-page">
      <header className="generate-dashboard-replay-header">
        <div>
          <h1>Replay de dashboards gerados</h1>
          <p>
            Artefatos renderizados pela mesma interface do chat, sem digitar prompts nem anexar
            arquivos manualmente.
          </p>
        </div>
        {report?.generatedAt ? (
          <span>Gerado em {new Date(report.generatedAt).toLocaleString('pt-BR')}</span>
        ) : null}
      </header>

      {error ? (
        <section className="generate-dashboard-replay-state">
          <strong>{error}</strong>
          <p>Rode o replay do backend para criar `frontend/public/generate-dashboard-replay/latest.json`.</p>
        </section>
      ) : null}

      {!report && !error ? (
        <section className="generate-dashboard-replay-state">Carregando replay...</section>
      ) : null}

      <div className="generate-dashboard-replay-list">
        {report?.scenarios.map((scenario) => (
          <section className="generate-dashboard-replay-scenario" key={scenario.id}>
            <header>
              <h2>{scenario.id}</h2>
              <p>{scenario.description}</p>
            </header>

            {scenario.turns.map((turn) => (
              <article className="generate-dashboard-replay-turn" key={turn.label}>
                <div className="generate-dashboard-replay-turn-header">
                  <div>
                    <h3>{turn.label}</h3>
                    <p>{turn.prompt}</p>
                  </div>
                </div>

                {turn.artifact ? (
                  <GeneratedArtifactsCard artifact={turn.artifact} />
                ) : (
                  <div className="generate-dashboard-replay-state error">
                    {turn.error ?? 'Sem artefato gerado para este turno.'}
                  </div>
                )}
              </article>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}
