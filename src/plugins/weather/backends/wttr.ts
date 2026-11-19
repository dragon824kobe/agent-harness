/** Keyless weather tool backend over wttr.in. @module */

export interface WeatherPlace {
  readonly location: string
  readonly current: {
    readonly temperature: number
    readonly feelsLike: number
    readonly humidity: number
    readonly wind: number
    readonly description: string
  }
  readonly forecast: ReadonlyArray<{
    readonly date: string
    readonly high: number
    readonly low: number
    readonly description: string
  }>
}

interface WireCondition {
  temp_C?: string
  FeelsLikeC?: string
  humidity?: string
  windspeedKmph?: string
  weatherDesc?: Array<{ value?: string }>
}

interface WireDay {
  date?: string
  maxtempC?: string
  mintempC?: string
  hourly?: Array<{ weatherDesc?: Array<{ value?: string }> }>
}

interface WireWeather {
  current_condition?: WireCondition[]
  weather?: WireDay[]
  nearest_area?: Array<{ areaName?: Array<{ value?: string }> }>
}

const WLTR_URL = 'https://wttr.in'

function numeric(value: string | undefined): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function description(value: Array<{ value?: string }> | undefined): string {
  return value?.[0]?.value ?? ''
}

/** Map the wttr.in JSON document onto the tool's stable shape. */
export function parseWeather(payload: WireWeather, fallbackLocation: string): WeatherPlace {
  const current = payload.current_condition?.[0] ?? {}
  return {
    location: payload.nearest_area?.[0]?.areaName?.[0]?.value ?? fallbackLocation,
    current: {
      temperature: numeric(current.temp_C),
      feelsLike: numeric(current.FeelsLikeC),
      humidity: numeric(current.humidity),
      wind: numeric(current.windspeedKmph),
      description: description(current.weatherDesc),
    },
    forecast: (payload.weather ?? []).map((day) => ({
      date: day.date ?? '',
      high: numeric(day.maxtempC),
      low: numeric(day.mintempC),
      // Midday carries the representative condition for the day.
      description: description(day.hourly?.[4]?.weatherDesc ?? day.hourly?.[0]?.weatherDesc),
    })),
  }
}

/** Current conditions plus a short forecast for one place name. */
export async function fetchWeather(
  location: string,
  signal?: AbortSignal,
  baseUrl = WLTR_URL,
): Promise<WeatherPlace> {
  const response = await fetch(`${baseUrl}/${encodeURIComponent(location)}?format=j1`, {
    signal,
    headers: { 'user-agent': 'curl', accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`weather backend returned ${response.status}`)
  return parseWeather(await response.json() as WireWeather, location)
}
