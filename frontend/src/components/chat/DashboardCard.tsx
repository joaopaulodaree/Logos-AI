import { BarChart3, Settings } from 'lucide-react';
import type { DashboardToolResult } from '../../services/chat.service';
import './DashboardCard.css';

type DashboardCardProps = {
  dashboard: DashboardToolResult;
};

export function DashboardCard({ dashboard }: DashboardCardProps) {
  const height = Math.min(Math.max(dashboard.height, 320), 1200);
  const isReady = dashboard.status === 'ready' && dashboard.url;

  return (
    <section className="dashboard-card" aria-label={dashboard.title}>
      <header className="dashboard-card-header">
        <div className="dashboard-card-title">
          <BarChart3 size={20} />
          <div>
            <h3>{dashboard.title}</h3>
            {dashboard.description && <p>{dashboard.description}</p>}
          </div>
        </div>

      </header>

      {isReady ? (
        <iframe
          className="dashboard-card-frame"
          src={dashboard.url}
          title={dashboard.title}
          style={{ height }}
          loading="lazy"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
        />
      ) : (
        <div className="dashboard-card-setup" style={{ minHeight: height }}>
          <Settings size={28} />
          <p>{dashboard.message}</p>
        </div>
      )}
    </section>
  );
}
