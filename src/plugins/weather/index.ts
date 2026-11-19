/** Weather tool: keyless structured conditions and forecast. @module */
import { fetchWeather, type WeatherPlace } from './backends/wttr.ts'

export const WEATHER_NAME = 'weather'

export interface WeatherRequest {
  readonly location: string
  /** Forecast days, bounded to the backend's three-day window. */
  readonly days: number
}

export interface WeatherToolOptions {
  /** Override used by tests and offline deployments. */
  readonly baseUrl?: string
}

export function clampDays(value: unknown): number {
  const n = typeof value === 'number' ? Math.trunc(value) : 3
  return Math.min(3, Math.max(1, Number.isFinite(n) ? n : 3))
}

/** Parse untrusted model arguments into a bounded request. */
export function parseWeatherRequest(input: unknown): WeatherRequest {
  if (typeof input !== 'object' || input === null) {
    throw new TypeError('weather arguments must be an object')
  }
  const record = input as Record<string, unknown>
  if (typeof record.location !== 'string' || record.location.trim() === '') {
    throw new TypeError('weather requires a non-empty location')
  }
  return { location: record.location.trim(), days: clampDays(record.days) }
}

/** Model-facing declaration; no backend details leak into the schema. */
export function weatherSpec() {
  return {
    name: WEATHER_NAME,
    description: 'Get current conditions and a short forecast for a place.',
    parameters: {
      type: 'object',
      properties: {
        location: { type: 'string', description: 'City or place name, e.g. 湛江.' },
        days: { type: 'integer', minimum: 1, maximum: 3, description: 'Forecast days.' },
      },
      required: ['location'],
    },
  } as const
}

async function invoke(
  request: WeatherRequest,
  options: WeatherToolOptions,
  signal?: AbortSignal,
): Promise<WeatherPlace> {
  const place = await fetchWeather(request.location, signal, options.baseUrl)
  return { ...place, forecast: place.forecast.slice(0, request.days) }
}

/** Tool definition plus execution body, ready for the agent loop. */
export function defineWeather(options: WeatherToolOptions = {}) {
  const spec = weatherSpec()
  return {
    name: spec.name,
    description: spec.description,
    parameters: spec.parameters,
    run: (args: unknown, signal?: AbortSignal) => invoke(parseWeatherRequest(args), options, signal),
  }
}
