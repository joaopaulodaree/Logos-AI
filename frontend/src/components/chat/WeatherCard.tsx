import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Sun,
  Thermometer,
  Wind,
  Droplets,
} from 'lucide-react';
import type { WeatherToolResult } from '../../services/chat.service';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../i18n';
import './WeatherCard.css';

type WeatherCardProps = {
  weather: WeatherToolResult;
};

function getWeatherVariant(conditions: string, temperature: number) {
  const normalized = conditions.toLowerCase();

  if (normalized.includes('thunder')) {
    return {
      className: 'storm',
      icon: <CloudLightning size={72} strokeWidth={1.7} />,
    };
  }

  if (normalized.includes('snow')) {
    return {
      className: 'snow',
      icon: <CloudSnow size={72} strokeWidth={1.7} />,
    };
  }

  if (normalized.includes('rain') || normalized.includes('drizzle')) {
    return {
      className: normalized.includes('drizzle') ? 'drizzle' : 'rain',
      icon: normalized.includes('drizzle') ? (
        <CloudDrizzle size={72} strokeWidth={1.7} />
      ) : (
        <CloudRain size={72} strokeWidth={1.7} />
      ),
    };
  }

  if (normalized.includes('fog')) {
    return {
      className: 'fog',
      icon: <CloudFog size={72} strokeWidth={1.7} />,
    };
  }

  if (normalized.includes('cloud') || normalized.includes('overcast')) {
    return {
      className: normalized.includes('partly') ? 'partly-cloudy' : 'cloudy',
      icon: normalized.includes('partly') ? (
        <CloudSun size={72} strokeWidth={1.7} />
      ) : (
        <Cloud size={72} strokeWidth={1.7} />
      ),
    };
  }

  return {
    className: temperature >= 28 ? 'hot-sun' : 'soft-sun',
    icon: <Sun size={72} strokeWidth={1.7} />,
  };
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: 1,
  }).format(value);
}

export function WeatherCard({ weather }: WeatherCardProps) {
  const { settings } = useAuth();
  const language = settings.language;
  const variant = getWeatherVariant(weather.conditions, weather.temperature);

  return (
    <section
      className={`weather-card ${variant.className}`}
      aria-label={t(language, 'weather.ariaLabel', { location: weather.location })}
    >
      <div className="weather-card-hero">
        <div>
          <div className="weather-location">{weather.location}</div>
          <div className="weather-condition">{weather.conditions}</div>
        </div>

        <div className="weather-icon" aria-hidden="true">
          {variant.icon}
        </div>
      </div>

      <div className="weather-temperature">
        {formatNumber(weather.temperature)}
        <span>°C</span>
      </div>

      <div className="weather-metrics">
        <div className="weather-metric">
          <Thermometer size={18} />
          <span>{t(language, 'weather.feelsLike')}</span>
          <strong>{formatNumber(weather.feelsLike)}°C</strong>
        </div>
        <div className="weather-metric">
          <Droplets size={18} />
          <span>{t(language, 'weather.humidity')}</span>
          <strong>{formatNumber(weather.humidity)}%</strong>
        </div>
        <div className="weather-metric">
          <Wind size={18} />
          <span>{t(language, 'weather.wind')}</span>
          <strong>{formatNumber(weather.windSpeed)} km/h</strong>
        </div>
      </div>
    </section>
  );
}
