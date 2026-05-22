import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  Cloud,
  Droplets,
  Gauge,
  MapPin,
  Minimize2,
  MoonStar,
  RefreshCw,
  Square,
  SunMedium,
  Thermometer,
  TriangleAlert,
  Wifi,
  Wind,
  X,
  ChevronDown,
  CircleGauge,
  Layers3,
  Satellite,
  Compass,
  CloudRain,
} from 'lucide-react';

// ─── Constants ───────────────────────────────────────────────────────────────
const DEFAULT_OPEN = 'wind';

// ─── Pure helpers ─────────────────────────────────────────────────────────────

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function round(n, digits = 0) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  const p = 10 ** digits;
  return (Math.round(Number(n) * p) / p).toFixed(digits);
}

function safeNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// FIX #4: formatTimestampFromApi — added comment explaining ISO 8601 assumption
// Open-Meteo always returns ISO 8601 strings like "2024-05-22T14:00", so the
// T-split is safe; no behavioural change needed here.
function formatTimestampFromApi(ts) {
  if (!ts || typeof ts !== 'string') return '—';
  const [datePart, timePartRaw] = ts.split('T');
  if (!datePart || !timePartRaw) return ts;
  const [y, m, d] = datePart.split('-');
  const timePart = timePartRaw.slice(0, 5);
  return `${d}.${m}.${y} at ${timePart}`;
}

function featureLabel(featureCode = '') {
  const code = String(featureCode || '').toUpperCase();
  const map = {
    AIRP: 'Airport',
    AIRH: 'Heliport',
    PRK: 'Park',
    PPLA: 'Populated place',
    PPLC: 'Capital',
    STNB: 'Station',
    HSP: 'Hospital',
    SCH: 'School',
    BLDG: 'Building',
    MT: 'Mountain',
    LTH: 'Light house',
    RDGE: 'Ridge',
    LCTY: 'Locality',
  };
  return map[code] || (code ? code.replace(/_/g, ' ') : 'Location node');
}

function buildStationLabel(place, fallbackGeo) {
  if (place?.name) {
    const bits = [place.name, place.admin3 || place.admin1, place.country].filter(Boolean);
    return bits.join(', ');
  }
  if (fallbackGeo?.city || fallbackGeo?.region || fallbackGeo?.country_name) {
    return [fallbackGeo.city, fallbackGeo.region, fallbackGeo.country_name].filter(Boolean).join(', ');
  }
  return 'Nearest available node';
}

function groupByDay(series, times, reducer = 'mean') {
  const map = new Map();
  times.forEach((ts, i) => {
    const date = String(ts || '').slice(0, 10);
    const value = safeNum(series?.[i]);
    if (!date || value === null) return;
    if (!map.has(date)) map.set(date, []);
    map.get(date).push(value);
  });

  const days = [...map.entries()].slice(0, 7).map(([date, values]) => {
    const val =
      reducer === 'max'
        ? Math.max(...values)
        : reducer === 'min'
          ? Math.min(...values)
          : reducer === 'sum'
            ? values.reduce((a, b) => a + b, 0)
            : values.reduce((a, b) => a + b, 0) / values.length;
    return { date, value: val };
  });
  return days;
}

function windDirectionText(deg) {
  if (deg === null || deg === undefined || Number.isNaN(Number(deg))) return '—';
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const idx = Math.round(((Number(deg) % 360) / 22.5)) % 16;
  return dirs[idx];
}

function aqiTone(val) {
  const n = safeNum(val);
  if (n === null) return { label: 'Unknown', cls: 'from-slate-300/70 via-white/40 to-slate-500/50', text: 'text-white' };
  if (n <= 20) return { label: 'Good', cls: 'from-emerald-300/90 via-emerald-100/70 to-cyan-200/70', text: 'text-emerald-950' };
  if (n <= 40) return { label: 'Fair', cls: 'from-sky-300/90 via-cyan-200/70 to-teal-200/70', text: 'text-slate-950' };
  if (n <= 60) return { label: 'Moderate', cls: 'from-amber-300/90 via-yellow-200/70 to-orange-200/70', text: 'text-slate-950' };
  if (n <= 80) return { label: 'Poor', cls: 'from-orange-300/90 via-orange-200/70 to-rose-200/70', text: 'text-slate-950' };
  if (n <= 100) return { label: 'Very poor', cls: 'from-rose-400/90 via-rose-300/70 to-fuchsia-300/70', text: 'text-white' };
  return { label: 'Extreme', cls: 'from-red-500/90 via-red-400/80 to-black/70', text: 'text-white' };
}

function cardBarColor(val, kind = 'neutral') {
  const n = safeNum(val);
  if (n === null) return 'from-white/40 via-white/20 to-white/10';
  if (kind === 'humidity') return n >= 70 ? 'from-cyan-300 via-sky-200 to-blue-200' : n >= 40 ? 'from-cyan-200 via-white/50 to-cyan-100' : 'from-amber-200 via-white/50 to-orange-100';
  if (kind === 'pressure') return n >= 1015 ? 'from-sky-300 via-cyan-200 to-blue-200' : 'from-slate-200 via-white/40 to-slate-300';
  if (kind === 'wind') return n >= 25 ? 'from-sky-300 via-indigo-200 to-fuchsia-200' : 'from-white/40 via-white/20 to-white/10';
  if (kind === 'pollution') return aqiTone(n).cls;
  return 'from-white/40 via-white/20 to-white/10';
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function MetricsGrid({ children }) {
  return <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{children}</div>;
}

function MetricCard({
  id,
  icon: Icon,
  title,
  subtitle,
  summary,
  accent = 'from-sky-300/70 via-white/25 to-cyan-200/50',
  openId,
  setOpenId,
  series,
  times,
  dailyReducer = 'mean',
  unit = '',
  valueFormatter = (v) => round(v, 1),
  valueLabel = 'Value',
  note,
  extraSummary,
  badged,
  extraMetricRows = [],
}) {
  const open = openId === id;

  // FIX #5: replaced pointless useSelectedHour wrapper with plain useState
  const [hour, setHour] = useState(0);

  const current = series?.[hour];
  const selected = safeNum(current);
  const daily = useMemo(() => groupByDay(series || [], times || [], dailyReducer), [series, times, dailyReducer]);
  const maxVal = useMemo(() => {
    const vals = (series || []).map(safeNum).filter((v) => v !== null);
    return vals.length ? Math.max(...vals) : 1;
  }, [series]);

  useEffect(() => {
    if (series?.length) setHour((h) => clamp(h, 0, Math.max(0, Math.min(23, series.length - 1))));
  }, [series]);

  const hourList = (series || []).slice(0, 24);
  const timeList = (times || []).slice(0, 24);

  return (
    <div className="overflow-hidden rounded-[2rem] border border-white/25 shadow-[0_18px_60px_rgba(10,20,40,0.35)] backdrop-blur-xl"
      style={{ backgroundColor: 'rgba(255,255,255,0.15)' }}>
      <button
        onClick={() => setOpenId(open ? null : id)}
        className="group relative w-full overflow-hidden px-5 py-4 text-left transition hover:bg-white/10"
        aria-expanded={open}
      >
        <div className={`absolute inset-0 bg-gradient-to-br ${accent} opacity-45`} />
        <div className="absolute inset-0 bg-white/10 opacity-0 transition group-hover:opacity-100" />
        <div className="relative flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            {/* FIX #2: replaced bg-white/15 (non-standard) with inline style */}
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/35 shadow-inner shadow-white/30 backdrop-blur-md"
              style={{ backgroundColor: 'rgba(255,255,255,0.15)' }}>
              <Icon className="h-6 w-6 text-white drop-shadow" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-semibold text-white drop-shadow-sm">{title}</h3>
                {badged}
              </div>
              <p className="mt-1 text-xs uppercase tracking-[0.3em] text-white/70">{subtitle}</p>
            </div>
          </div>

          <div className="text-right">
            <div className="text-sm text-white/75">{valueLabel}</div>
            <div className="text-2xl font-semibold text-white drop-shadow-sm">
              {valueFormatter(summary)} {unit}
            </div>
            <div className="mt-1 text-xs text-white/75">{extraSummary}</div>
          </div>
        </div>
      </button>

      {open && (
        <div className="border-t border-white/20 px-5 py-5">
          <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
            {/* FIX #2: replaced bg-white/12 with inline style */}
            <div className="rounded-3xl border border-white/25 p-4 backdrop-blur-md"
              style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}>
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-white">24-hour micro slider</div>
                  <div className="text-xs text-white/65">Drag to inspect each forecast hour.</div>
                </div>
                <div className="rounded-full border border-white/25 bg-black/10 px-3 py-1 text-xs text-white/80">
                  {timeList[hour] ? String(timeList[hour]).slice(11, 16) : `Hour ${hour + 1}`}
                </div>
              </div>

              <input
                type="range"
                min="0"
                max={Math.max(0, Math.min(23, (series || []).length - 1))}
                value={hour}
                onChange={(e) => setHour(Number(e.target.value))}
                className="w-full accent-white"
              />

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-white/20 bg-white/10 p-3">
                  <div className="text-[11px] uppercase tracking-[0.25em] text-white/60">Selected hour</div>
                  <div className="mt-1 text-lg font-semibold text-white">
                    {valueFormatter(selected)} {unit}
                  </div>
                </div>
                <div className="rounded-2xl border border-white/20 bg-white/10 p-3">
                  <div className="text-[11px] uppercase tracking-[0.25em] text-white/60">Reference peak</div>
                  <div className="mt-1 text-lg font-semibold text-white">{valueFormatter(maxVal)} {unit}</div>
                </div>
                <div className="rounded-2xl border border-white/20 bg-white/10 p-3">
                  <div className="text-[11px] uppercase tracking-[0.25em] text-white/60">Live note</div>
                  <div className="mt-1 text-sm text-white/85">{note}</div>
                </div>
              </div>

              {/* FIX #1: replaced grid-cols-24 (non-existent Tailwind class) with inline gridTemplateColumns */}
              {/* FIX #9: added right-edge fade overlay to hint horizontal scroll */}
              <div className="relative mt-4 pb-1">
                <div className="overflow-x-auto">
                  <div
                    className="grid min-w-[720px] gap-2"
                    style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
                  >
                    {hourList.map((v, idx) => {
                      const n = safeNum(v);
                      const normalized = n === null ? 0 : clamp(n / (maxVal || 1), 0.08, 1);
                      return (
                        <button
                          key={`${title}-h-${idx}`}
                          onClick={() => setHour(idx)}
                          // FIX #2: replaced bg-white/8 and hover:bg-white/14 with inline styles
                          className={`flex h-24 flex-col justify-end rounded-2xl border p-2 text-center transition ${
                            idx === hour ? 'border-white/60' : 'border-white/15'
                          }`}
                          style={{
                            backgroundColor: idx === hour ? 'rgba(255,255,255,0.20)' : 'rgba(255,255,255,0.08)',
                          }}
                          onMouseEnter={(e) => {
                            if (idx !== hour) e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.14)';
                          }}
                          onMouseLeave={(e) => {
                            if (idx !== hour) e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.08)';
                          }}
                        >
                          <div
                            className={`mx-auto w-full rounded-full bg-gradient-to-t ${cardBarColor(
                              n,
                              id === 'pollution' ? 'pollution'
                              : id === 'humidity' ? 'humidity'
                              : id === 'pressure' ? 'pressure'
                              : id === 'wind' ? 'wind'
                              : 'neutral'
                            )}`}
                            style={{ height: `${Math.max(10, normalized * 88)}%` }}
                          />
                          <div className="mt-2 text-[10px] uppercase tracking-[0.25em] text-white/70">
                            {timeList[idx] ? String(timeList[idx]).slice(11, 16) : `${idx}h`}
                          </div>
                          <div className="text-xs text-white">{valueFormatter(n)}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                {/* Scroll fade hint */}
                <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-black/30 to-transparent" />
              </div>
            </div>

            <div className="rounded-3xl border border-white/25 bg-white/10 p-4 backdrop-blur-md">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium text-white">7-day breakdown</div>
                  <div className="text-xs text-white/65">Daily summary derived from the hourly stream.</div>
                </div>
                {/* FIX #8: ChevronDown now rotates to reflect open/closed state */}
                <ChevronDown className={`h-4 w-4 text-white/70 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
              </div>
              <div className="space-y-2">
                {daily.map((d, idx) => {
                  const label = new Date(`${d.date}T12:00:00`).toLocaleDateString('en-GB', {
                    weekday: 'short',
                    day: '2-digit',
                    month: '2-digit',
                  });
                  return (
                    // FIX #2: replaced bg-white/8 with inline style
                    <div key={`${title}-d-${idx}`}
                      className="flex items-center justify-between rounded-2xl border border-white/15 px-3 py-2"
                      style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}>
                      <div className="text-sm text-white/90">{label}</div>
                      <div className="text-sm font-semibold text-white">
                        {valueFormatter(d.value)} {unit}
                      </div>
                    </div>
                  );
                })}
              </div>

              {extraMetricRows.length > 0 && (
                <div className="mt-4 grid gap-2">
                  {extraMetricRows.map((row) => (
                    <div key={row.label} className="rounded-2xl border border-white/15 bg-black/10 px-3 py-2">
                      <div className="text-[11px] uppercase tracking-[0.25em] text-white/55">{row.label}</div>
                      <div className="mt-1 text-sm font-semibold text-white">{row.value}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* FIX #2: replaced bg-white/8 with inline style */}
              <div className="mt-4 rounded-2xl border border-white/15 p-3 text-xs leading-5 text-white/80"
                style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}>
                {note}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function HeaderBadge({ sourceType }) {
  const gps = sourceType === 'gps';
  return (
    <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold backdrop-blur-md ${
      gps
        ? 'border-emerald-200/50 bg-emerald-300/25 text-emerald-50'
        : 'border-amber-200/50 bg-amber-300/25 text-amber-50'
    }`}>
      {gps ? <Wifi className="h-3.5 w-3.5" /> : <TriangleAlert className="h-3.5 w-3.5" />}
      {gps ? 'Location Source: High-Accuracy GPS' : 'Location Source: Network IP Relocation'}
    </div>
  );
}

// FIX #3: CompassDial — corrected CSS transform order so the arrow rotates
// around the dial centre. Previously rotate() applied before translateY() due
// to CSS right-to-left evaluation, orbiting the wrong point.
// Fix: use a wrapper div to handle rotation separately from the offset.
function CompassDial({ degrees = 0 }) {
  const dir = safeNum(degrees) ?? 0;
  return (
    <div className="relative mx-auto flex h-32 w-32 items-center justify-center rounded-full border border-white/25 bg-white/10 shadow-inner shadow-white/10 backdrop-blur-md">
      <div className="absolute inset-3 rounded-full border border-white/20" />
      <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.22),transparent_60%)]" />
      <div className="absolute left-1/2 top-2 -translate-x-1/2 text-[10px] font-bold tracking-[0.4em] text-white/80">N</div>
      <div className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold tracking-[0.4em] text-white/80">E</div>
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 text-[10px] font-bold tracking-[0.4em] text-white/80">S</div>
      <div className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold tracking-[0.4em] text-white/80">W</div>
      <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-white/20 backdrop-blur-md">
        <Compass className="absolute h-8 w-8 text-white/75" />
        {/* Outer wrapper rotates the whole arrow around the dial centre */}
        <div
          className="absolute inset-0 flex items-center justify-center transition-transform duration-300"
          style={{ transform: `rotate(${dir}deg)` }}
        >
          {/* Inner wrapper offsets the arrow tip upward within the already-rotated frame */}
          <ArrowUp
            className="h-12 w-12 -translate-y-2.5 text-white drop-shadow-md"
          />
        </div>
      </div>
    </div>
  );
}

function SafetyBar({ value }) {
  const tone = aqiTone(value);
  const n = safeNum(value) ?? 0;
  const pct = clamp((n / 120) * 100, 0, 100);
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs text-white/70">
        <span>{tone.label} air quality</span>
        <span>{round(n, 0)} AQI</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full border border-white/20 bg-black/20">
        <div className={`h-full rounded-full bg-gradient-to-r ${tone.cls}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 grid grid-cols-6 text-[10px] uppercase tracking-[0.2em] text-white/55">
        <span>Good</span>
        <span>Fair</span>
        <span>Mod.</span>
        <span>Poor</span>
        <span>V.poor</span>
        <span>Extreme</span>
      </div>
    </div>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────

export default function App() {
  const [openId, setOpenId] = useState(DEFAULT_OPEN);
  const [locationSource, setLocationSource] = useState('gps');
  const [coords, setCoords] = useState(null);
  const [fallbackGeo, setFallbackGeo] = useState(null);
  const [station, setStation] = useState(null);
  const [captureTimestamp, setCaptureTimestamp] = useState('—');
  const [weather, setWeather] = useState(null);
  const [air, setAir] = useState(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('Booting telemetry station…');
  const [error, setError] = useState('');

  // PWA / meta setup
  useEffect(() => {
    const ensureMeta = (attrs) => {
      let el = document.querySelector(`meta[name="${attrs.name}"]`);
      if (!el) {
        el = document.createElement('meta');
        document.head.appendChild(el);
      }
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    };
    ensureMeta({ name: 'apple-mobile-web-app-capable', content: 'yes' });
    ensureMeta({ name: 'apple-mobile-web-app-status-bar-style', content: 'default' });
    ensureMeta({ name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' });
    document.title = 'Windows 7 Aero Weather Station';
  }, []);

  // ── Step 1: Geolocation ──
  useEffect(() => {
    let cancelled = false;
    const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));

    async function getLocation() {
      setStatus('Requesting browser coordinates…');
      try {
        if (!navigator.geolocation) throw new Error('geolocation unavailable');
        const position = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 9000,
            maximumAge: 0,
          });
        });
        if (cancelled) return;
        setLocationSource('gps');
        setCoords({ lat: position.coords.latitude, lon: position.coords.longitude });
        setStatus('GPS lock acquired.');
      } catch {
        try {
          setStatus('Fallback: resolving network IP relocation…');
          const res = await Promise.race([fetch('https://ipapi.co/json/'), timeout(9000)]);
          const json = await res.json();
          if (cancelled) return;
          const lat = safeNum(json.latitude) ?? safeNum(json.lat);
          const lon = safeNum(json.longitude) ?? safeNum(json.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('ip location missing coords');
          setLocationSource('ip');
          setFallbackGeo(json);
          setCoords({ lat, lon });
          setStatus('Network IP relocation resolved.');
        } catch {
          if (cancelled) return;
          setError('Location could not be resolved. Please allow browser location access and reload.');
          setLoading(false);
        }
      }
    }

    getLocation();
    return () => { cancelled = true; };
  }, []);

  // ── Step 2: Weather + Air Quality fetch ──
  // FIX #6: removed fallbackGeo from deps — it's only used for station label
  // display, not as a trigger for re-fetching. coords is the real trigger.
  useEffect(() => {
    if (!coords) return;
    let cancelled = false;

    const buildUrl = (base, params) => {
      const url = new URL(base);
      Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
      return url.toString();
    };

    async function loadData() {
      try {
        setLoading(true);
        setError('');
        setStatus('Querying Open-Meteo telemetry…');

        // FIX #4: removed duplicate lat/lon params — Open-Meteo reverse geocoding
        // only accepts latitude/longitude, not lat/lon aliases.
        const reverseUrl = buildUrl('https://geocoding-api.open-meteo.com/v1/reverse', {
          latitude: String(coords.lat),
          longitude: String(coords.lon),
          count: '1',
          language: 'en',
          format: 'json',
        });

        const weatherUrl = buildUrl('https://api.open-meteo.com/v1/forecast', {
          latitude: String(coords.lat),
          longitude: String(coords.lon),
          timezone: 'auto',
          forecast_days: '7',
          current:
            'temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover,cape,vapour_pressure_deficit,freezing_level_height,soil_temperature_0cm,soil_temperature_6cm,soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm,soil_moisture_9_to_27cm,soil_moisture_27_to_81cm',
          hourly:
            'temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,cape,vapour_pressure_deficit,freezing_level_height,soil_temperature_0cm,soil_temperature_6cm,soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm,soil_moisture_9_to_27cm,soil_moisture_27_to_81cm',
          daily:
            'temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,uv_index_max',
        });

        const aqUrl = buildUrl('https://air-quality-api.open-meteo.com/v1/air-quality', {
          latitude: String(coords.lat),
          longitude: String(coords.lon),
          timezone: 'auto',
          forecast_days: '7',
          current: 'european_aqi,pm10,pm2_5,uv_index,us_aqi',
          hourly: 'european_aqi,pm10,pm2_5,uv_index,us_aqi',
        });

        const [reverseRes, weatherRes, aqRes] = await Promise.all([
          fetch(reverseUrl),
          fetch(weatherUrl),
          fetch(aqUrl),
        ]);

        const [reverseJson, weatherJson, aqJson] = await Promise.all([
          reverseRes.json(),
          weatherRes.json(),
          aqRes.json(),
        ]);

        if (cancelled) return;

        const place = reverseJson?.results?.[0] || null;
        setStation({
          name: buildStationLabel(place, fallbackGeo),
          feature: featureLabel(place?.feature_code),
          raw: place,
        });
        setWeather(weatherJson);
        setAir(aqJson);
        setCaptureTimestamp(formatTimestampFromApi(weatherJson?.current?.time || aqJson?.current?.time));
        setStatus('Telemetry stream locked.');
      } catch {
        if (cancelled) return;
        setError('Telemetry data could not be loaded right now.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadData();
    return () => { cancelled = true; };
  }, [coords]); // FIX #6: coords only — fallbackGeo intentionally omitted

  // ── Derived data ──
  const times = useMemo(() => weather?.hourly?.time || air?.hourly?.time || [], [weather, air]);

  const series = useMemo(() => {
    const w = weather?.hourly || {};
    const a = air?.hourly || {};
    return {
      windSpeed:      w.wind_speed_10m || [],
      windGusts:      w.wind_gusts_10m || [],
      windDirection:  w.wind_direction_10m || [],
      pollutionAqi:   a.european_aqi || a.us_aqi || [],
      pollutionPm25:  a.pm2_5 || [],
      pollutionPm10:  a.pm10 || [],
      uvIndex:        a.uv_index || w.uv_index || [],
      humidity:       w.relative_humidity_2m || [],
      pressure:       w.pressure_msl || [],
      cape:           w.cape || [],
      soilTemperature: w.soil_temperature_0cm || [],
      soilMoisture:   w.soil_moisture_0_to_1cm || [],
      vpd:            w.vapour_pressure_deficit || [],
      freezing:       w.freezing_level_height || [],
      cloudTotal:     w.cloud_cover || [],
      cloudLow:       w.cloud_cover_low || [],
      cloudMid:       w.cloud_cover_mid || [],
      cloudHigh:      w.cloud_cover_high || [],
      temp:           w.temperature_2m || [],
      apparent:       w.apparent_temperature || [],
      dewPoint:       w.dew_point_2m || [],
    };
  }, [weather, air]);

  const current   = weather?.current || {};
  const aqCurrent = air?.current || {};

  const stationDisplay = station?.name || (fallbackGeo ? buildStationLabel(null, fallbackGeo) : 'Acquiring node…');
  const stationFeature = station?.feature || 'Location node';
  const windDir   = safeNum(current.wind_direction_10m) ?? 0;
  const windSpeed = safeNum(current.wind_speed_10m);
  const windGusts = safeNum(current.wind_gusts_10m);
  const aqi       = safeNum(aqCurrent.european_aqi ?? aqCurrent.us_aqi);
  const pm25      = safeNum(aqCurrent.pm2_5);
  const pm10      = safeNum(aqCurrent.pm10);
  const humidity  = safeNum(current.relative_humidity_2m);
  const pressure  = safeNum(current.pressure_msl);
  const uv        = safeNum(aqCurrent.uv_index);

  const bgStyle = {
    backgroundImage:
      'radial-gradient(circle at 10% 10%, rgba(147,197,253,0.28), transparent 28%), radial-gradient(circle at 85% 8%, rgba(255,255,255,0.20), transparent 20%), radial-gradient(circle at 60% 80%, rgba(134,239,172,0.20), transparent 30%), linear-gradient(180deg, rgba(13,19,33,0.50), rgba(8,10,18,0.72)), linear-gradient(120deg, #0f172a 0%, #173b5f 24%, #3f6f98 42%, #27443b 68%, #132012 100%)',
    backgroundAttachment: 'fixed',
  };

  const ready = !loading && !error && coords && weather && air;

  return (
    <div className="relative min-h-screen overflow-hidden text-white" style={bgStyle}>
      {/* Ambient light blobs */}
      <div className="pointer-events-none absolute inset-0 opacity-60">
        <div className="absolute inset-x-0 bottom-0 h-52 bg-[linear-gradient(180deg,transparent,rgba(20,50,20,0.7))]" />
        <div className="absolute -left-20 top-14 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute right-0 top-24 h-80 w-80 rounded-full bg-sky-300/20 blur-3xl" />
        <div className="absolute bottom-24 left-1/2 h-56 w-[60rem] -translate-x-1/2 rounded-[100%] bg-emerald-300/10 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-7xl flex-col px-4 pb-24 pt-5 sm:px-6 lg:px-8">
        {/* ── Window chrome ── */}
        {/* FIX #2: replaced bg-white/12 with inline style */}
        <div className="overflow-hidden rounded-[2rem] border border-white/25 shadow-[0_20px_80px_rgba(0,0,0,0.42)] backdrop-blur-xl"
          style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}>

          {/* Title bar */}
          <div className="flex items-center justify-between gap-4 border-b border-white/20 bg-gradient-to-b from-white/20 to-white/5 px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-white/95">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-white/20 bg-white/15">
                    <CloudRain className="h-3 w-3" />
                  </span>
                  Windows 7 Aero Weather Station
                </div>
                <HeaderBadge sourceType={locationSource} />
              </div>
              <div className="mt-1 text-xs text-white/70">
                {ready
                  ? `${stationDisplay} · ${stationFeature} · Data capture timestamp: ${captureTimestamp}`
                  : status}
              </div>
            </div>

            {/* FIX #7: window chrome buttons now have real handlers */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-white/20 bg-white/10 text-white/80 hover:bg-white/20"
                aria-label="Scroll to top"
                title="Scroll to top"
              >
                <Minimize2 className="h-4 w-4" />
              </button>
              <button
                onClick={() => {
                  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
                  else document.exitFullscreen?.();
                }}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-white/20 bg-white/10 text-white/80 hover:bg-white/20"
                aria-label="Toggle fullscreen"
                title="Toggle fullscreen"
              >
                <Square className="h-4 w-4" />
              </button>
              <button
                onClick={() => window.location.reload()}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-white/20 bg-white/10 text-white/80 hover:bg-rose-300/30"
                aria-label="Reload"
                title="Reload"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="hidden border-l border-white/20 pl-3 text-right text-[11px] leading-4 text-white/80 md:block">
                <div>Design idea and app idea by Benjamin Zuban</div>
              </div>
            </div>
          </div>

          {/* ── Main content ── */}
          <div className="px-4 py-4 sm:px-5 sm:py-5">
            {error && (
              <div className="mb-4 rounded-[1.6rem] border border-white/20 p-6 backdrop-blur-xl"
                style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}>
                <div className="flex items-start gap-3">
                  <TriangleAlert className="mt-0.5 h-5 w-5 text-amber-200" />
                  <div>
                    <div className="text-lg font-semibold">{error}</div>
                    <div className="mt-1 text-sm text-white/70">
                      The interface is ready, but location and telemetry data could not be fetched.
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Top cockpit row */}
            <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
              {/* Station panel */}
              <div className="rounded-[1.8rem] border border-white/20 bg-white/10 p-4 backdrop-blur-xl sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xl font-semibold text-white sm:text-2xl">Telemetry Station</div>
                    <div className="mt-1 text-sm text-white/70">
                      {coords ? `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}` : 'Resolving position…'}
                    </div>
                  </div>
                  <button
                    onClick={() => window.location.reload()}
                    // FIX #10: replaced hover:bg-white/18 with standard hover:bg-white/20
                    className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white/90 shadow-lg shadow-black/15 transition hover:bg-white/20"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Refresh
                  </button>
                </div>

                <div className="mt-5 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
                  <div className="rounded-[1.6rem] border border-white/20 bg-white/10 p-4 shadow-inner shadow-white/10 backdrop-blur-md">
                    <div className="flex items-center gap-2 text-sm text-white/80">
                      <MapPin className="h-4 w-4" />
                      Closest Reporting Station Node
                    </div>
                    <div className="mt-2 text-2xl font-semibold leading-tight text-white">
                      {stationDisplay}
                    </div>
                    <div className="mt-2 text-sm text-white/70">{stationFeature}</div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-white/15 bg-black/10 p-3">
                        <div className="text-[11px] uppercase tracking-[0.25em] text-white/55">Capture timestamp</div>
                        <div className="mt-1 text-sm font-semibold text-white">{captureTimestamp}</div>
                      </div>
                      <div className="rounded-2xl border border-white/15 bg-black/10 p-3">
                        <div className="text-[11px] uppercase tracking-[0.25em] text-white/55">Status</div>
                        <div className="mt-1 text-sm font-semibold text-white">{status}</div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-[1.6rem] border border-white/20 bg-white/10 p-4 backdrop-blur-md">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="rounded-2xl border border-white/15 bg-white/10 p-3">
                        <div className="text-xs uppercase tracking-[0.25em] text-white/60">Wind Dynamics</div>
                        <div className="mt-2 text-2xl font-semibold text-white">{round(windSpeed, 1)} km/h</div>
                        <div className="text-sm text-white/75">
                          Gusts {round(windGusts, 1)} km/h · {round(windDir, 0)}° {windDirectionText(windDir)}
                        </div>
                      </div>
                      <div className="rounded-2xl border border-white/15 bg-white/10 p-3">
                        <div className="text-xs uppercase tracking-[0.25em] text-white/60">Pollution</div>
                        <div className="mt-2 text-2xl font-semibold text-white">{round(aqi, 0)} AQI</div>
                        <div className="text-sm text-white/75">PM2.5 {round(pm25, 1)} · PM10 {round(pm10, 1)}</div>
                      </div>
                      <div className="rounded-2xl border border-white/15 bg-white/10 p-3">
                        <div className="text-xs uppercase tracking-[0.25em] text-white/60">Humidity</div>
                        <div className="mt-2 text-2xl font-semibold text-white">{round(humidity, 0)}%</div>
                        <div className="text-sm text-white/75">Feels like {round(current.apparent_temperature, 1)}°C</div>
                      </div>
                      <div className="rounded-2xl border border-white/15 bg-white/10 p-3">
                        <div className="text-xs uppercase tracking-[0.25em] text-white/60">Pressure</div>
                        <div className="mt-2 text-2xl font-semibold text-white">{round(pressure, 0)} hPa</div>
                        <div className="text-sm text-white/75">Cloud cover {round(current.cloud_cover, 0)}%</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Aero glass readout panel */}
              <div className="rounded-[1.8rem] border border-white/20 bg-white/10 p-4 backdrop-blur-xl sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-lg font-semibold text-white">Aero Glass Readout</div>
                    <div className="text-sm text-white/70">A compact weather cockpit wrapped in Windows 7 glass.</div>
                  </div>
                  <Satellite className="h-5 w-5 text-white/80" />
                </div>

                <div className="mt-5 rounded-[1.8rem] border border-white/20 bg-white/10 p-4">
                  <div className="text-sm font-medium text-white">Wind compass</div>
                  <div className="mt-4 flex items-center justify-center">
                    <CompassDial degrees={windDir} />
                  </div>
                  <div className="mt-3 text-center text-sm text-white/75">
                    Direction {round(windDir, 0)}° · {windDirectionText(windDir)}
                  </div>
                </div>

                <div className="mt-4 rounded-[1.8rem] border border-white/20 bg-white/10 p-4">
                  <SafetyBar value={aqi} />
                </div>
              </div>
            </div>

            {/* ── Primary metric cards ── */}
            <div className="mt-4 grid gap-4 xl:grid-cols-2">
              <MetricCard
                id="wind"
                icon={Wind}
                title="Wind Dynamics"
                subtitle="speed · gusts · direction"
                summary={windSpeed ?? 0}
                accent="from-sky-300/60 via-white/25 to-indigo-200/50"
                openId={openId}
                setOpenId={setOpenId}
                series={series.windSpeed}
                times={times}
                dailyReducer="mean"
                unit="km/h"
                valueFormatter={(v) => round(v, 1)}
                valueLabel="Current wind"
                extraSummary={`Gusts ${round(windGusts, 1)} km/h · ${round(windDir, 0)}° ${windDirectionText(windDir)}`}
                note="The hourly strip tracks wind speed, and the daily summary uses the mean wind speed. Gusts and direction are shown live in the cockpit ribbon above."
                badged={
                  <span className="rounded-full border border-white/25 bg-white/15 px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] text-white/75">
                    Primary
                  </span>
                }
                extraMetricRows={[
                  { label: 'Live gusts', value: `${round(windGusts, 1)} km/h` },
                  { label: 'Direction', value: `${round(windDir, 0)}° · ${windDirectionText(windDir)}` },
                ]}
              />

              <MetricCard
                id="pollution"
                icon={Cloud}
                title="Pollution"
                subtitle="AQI · PM2.5 · PM10"
                summary={aqi ?? 0}
                accent="from-emerald-300/55 via-white/25 to-amber-200/50"
                openId={openId}
                setOpenId={setOpenId}
                series={series.pollutionAqi}
                times={times}
                dailyReducer="max"
                unit="AQI"
                valueFormatter={(v) => round(v, 0)}
                valueLabel="Current AQI"
                extraSummary={`PM2.5 ${round(pm25, 1)} · PM10 ${round(pm10, 1)}`}
                note="AQI is highlighted with a safety ribbon that adapts from green to red. Daily values here use the maximum hourly AQI per day, matching a strict risk view."
                badged={
                  <span className="rounded-full border border-white/25 bg-white/15 px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] text-white/75">
                    Primary
                  </span>
                }
                extraMetricRows={[
                  { label: 'PM2.5', value: `${round(pm25, 1)} µg/m³` },
                  { label: 'PM10', value: `${round(pm10, 1)} µg/m³` },
                ]}
              />
            </div>

            {/* ── Secondary metric cards ── */}
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <MetricCard
                id="uv"
                icon={SunMedium}
                title="UV Index"
                subtitle="sunload intensity"
                summary={uv ?? 0}
                accent="from-amber-300/60 via-white/25 to-yellow-200/50"
                openId={openId}
                setOpenId={setOpenId}
                series={series.uvIndex}
                times={times}
                dailyReducer="max"
                unit="UV"
                valueFormatter={(v) => round(v, 1)}
                valueLabel="Current UV"
                extraSummary="Skin exposure risk"
                note="UV is sourced from the air-quality stream and displayed as a max-driven daily readout."
              />

              <MetricCard
                id="humidity"
                icon={Droplets}
                title="Humidity"
                subtitle="relative moisture"
                summary={humidity ?? 0}
                accent="from-cyan-300/60 via-white/25 to-blue-200/50"
                openId={openId}
                setOpenId={setOpenId}
                series={series.humidity}
                times={times}
                dailyReducer="mean"
                unit="%"
                valueFormatter={(v) => round(v, 0)}
                valueLabel="Current humidity"
                extraSummary={`Dew point ${round(current.dew_point_2m, 1)}°C`}
                note="Humidity uses the weather model's hourly field and averages into the daily strip."
                extraMetricRows={[{ label: 'Dew point', value: `${round(current.dew_point_2m, 1)} °C` }]}
              />

              <MetricCard
                id="pressure"
                icon={Gauge}
                title="Atmospheric Pressure"
                subtitle="mean sea level"
                summary={pressure ?? 0}
                accent="from-slate-300/60 via-white/25 to-sky-200/50"
                openId={openId}
                setOpenId={setOpenId}
                series={series.pressure}
                times={times}
                dailyReducer="mean"
                unit="hPa"
                valueFormatter={(v) => round(v, 0)}
                valueLabel="Current pressure"
                extraSummary={`Clouds ${round(current.cloud_cover, 0)}%`}
                note="Pressure can help spot fronts and rising/falling systems. The 7-day strip is a daily mean."
              />
            </div>

            {/* ── Extended Diagnostic Drawer ── */}
            <div className="mt-4 overflow-hidden rounded-[1.8rem] border border-white/20 bg-white/10 backdrop-blur-xl">
              <button
                onClick={() => setOpenId(openId === 'diagnostic' ? null : 'diagnostic')}
                className="w-full px-5 py-4 text-left"
              >
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-lg font-semibold text-white">
                      <Layers3 className="h-5 w-5" />
                      Extended Operator Diagnostic Drawer
                    </div>
                    <div className="mt-1 text-sm text-white/70">
                      CAPE · soil temperature · moisture · VPD · freezing level · cloud stack
                    </div>
                  </div>
                  <div className="text-right text-sm text-white/80">
                    {openId === 'diagnostic' ? 'Collapse' : 'Expand'}
                  </div>
                </div>
              </button>

              {openId === 'diagnostic' && (
                <div className="border-t border-white/20 px-5 py-5">
                  <MetricsGrid>
                    <MetricCard
                      id="cape"
                      icon={CircleGauge}
                      title="CAPE"
                      subtitle="storm instability"
                      summary={safeNum(current.cape) ?? 0}
                      accent="from-fuchsia-300/55 via-white/20 to-violet-200/45"
                      openId={openId}
                      setOpenId={setOpenId}
                      series={series.cape}
                      times={times}
                      dailyReducer="max"
                      unit="J/kg"
                      valueFormatter={(v) => round(v, 0)}
                      valueLabel="Current CAPE"
                      extraSummary="Convective energy"
                      note="CAPE reflects convective available potential energy. Higher values generally mean more unstable air."
                    />

                    <MetricCard
                      id="soilTemp"
                      icon={Thermometer}
                      title="Soil Temperature"
                      subtitle="0–7 cm layer"
                      summary={safeNum(current.soil_temperature_0cm) ?? 0}
                      accent="from-orange-300/55 via-white/20 to-rose-200/45"
                      openId={openId}
                      setOpenId={setOpenId}
                      series={series.soilTemperature}
                      times={times}
                      dailyReducer="mean"
                      unit="°C"
                      valueFormatter={(v) => round(v, 1)}
                      valueLabel="Surface soil"
                      extraSummary={`Moisture ${round(current.soil_moisture_0_to_1cm, 2)}`}
                      note="The app surfaces the shallow soil layer so you can inspect surface heat shifts and moisture coupling."
                      extraMetricRows={[{ label: 'Moisture (0–1 cm)', value: `${round(current.soil_moisture_0_to_1cm, 2)}` }]}
                    />

                    <MetricCard
                      id="vpd"
                      icon={TriangleAlert}
                      title="Vapor Pressure Deficit"
                      subtitle="plant stress pressure"
                      summary={safeNum(current.vapour_pressure_deficit) ?? 0}
                      accent="from-teal-300/55 via-white/20 to-cyan-200/45"
                      openId={openId}
                      setOpenId={setOpenId}
                      series={series.vpd}
                      times={times}
                      dailyReducer="mean"
                      unit="kPa"
                      valueFormatter={(v) => round(v, 2)}
                      valueLabel="Current VPD"
                      extraSummary="Humidity-demand balance"
                      note="VPD is useful for agricultural and evapotranspiration context. Lower values mean less atmospheric drying power."
                    />

                    <MetricCard
                      id="freezing"
                      icon={MoonStar}
                      title="Freezing Level Altitude"
                      subtitle="0°C layer height"
                      summary={safeNum(current.freezing_level_height) ?? 0}
                      accent="from-sky-300/55 via-white/20 to-slate-200/45"
                      openId={openId}
                      setOpenId={setOpenId}
                      series={series.freezing}
                      times={times}
                      dailyReducer="mean"
                      unit="m"
                      valueFormatter={(v) => round(v, 0)}
                      valueLabel="Current freezing level"
                      extraSummary="Snow line proxy"
                      note="This shows the altitude where the 0°C layer sits, useful for rain/snow transition estimates."
                    />

                    <MetricCard
                      id="cloudTotal"
                      icon={Cloud}
                      title="Cloud Cover"
                      subtitle="low · mid · high"
                      summary={safeNum(current.cloud_cover) ?? 0}
                      accent="from-white/35 via-white/15 to-slate-300/35"
                      openId={openId}
                      setOpenId={setOpenId}
                      series={series.cloudTotal}
                      times={times}
                      dailyReducer="mean"
                      unit="%"
                      valueFormatter={(v) => round(v, 0)}
                      valueLabel="Current cloud cover"
                      extraSummary={`Low ${round(current.cloud_cover_low, 0)}% · Mid ${round(current.cloud_cover_mid, 0)}% · High ${round(current.cloud_cover_high, 0)}%`}
                      note="Cloud cover is broken into stacked layers so the atmosphere reads like a control-room panel."
                      extraMetricRows={[
                        { label: 'Low clouds',  value: `${round(current.cloud_cover_low,  0)} %` },
                        { label: 'Mid clouds',  value: `${round(current.cloud_cover_mid,  0)} %` },
                        { label: 'High clouds', value: `${round(current.cloud_cover_high, 0)} %` },
                      ]}
                    />

                    <MetricCard
                      id="soilMoisture"
                      icon={Droplets}
                      title="Soil Moisture"
                      subtitle="0–1 cm layer"
                      summary={safeNum(current.soil_moisture_0_to_1cm) ?? 0}
                      accent="from-cyan-300/55 via-white/20 to-emerald-200/45"
                      openId={openId}
                      setOpenId={setOpenId}
                      series={series.soilMoisture}
                      times={times}
                      dailyReducer="mean"
                      unit="m³/m³"
                      valueFormatter={(v) => round(v, 3)}
                      valueLabel="Current moisture"
                      extraSummary="Surface hydration"
                      note="The shallow moisture layer gives a quick read on near-surface water availability."
                    />
                  </MetricsGrid>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Footer bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-white/20 bg-slate-950/35 px-4 py-2 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 text-xs text-white/80">
          <div className="hidden sm:block">Windows 7 Aero glass desktop framing</div>
          <div className="mx-auto text-center font-medium text-white/90 sm:mx-0">
            Design idea and app idea by Benjamin Zuban
          </div>
          <div className="hidden sm:block">
            {coords ? `${coords.lat.toFixed(2)}, ${coords.lon.toFixed(2)}` : 'Waiting for coordinates'}
          </div>
        </div>
      </div>
    </div>
  );
}
