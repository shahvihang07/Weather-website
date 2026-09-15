import { NextRequest, NextResponse } from "next/server";

const CACHE_TTL = 10 * 60 * 1000;
const MAX_REQUESTS = 30;
const RATE_WINDOW = 60 * 1000;

const cache = new Map<string,{
    data: Record<string, unknown>;
    expiresAt: number;
  }
>();

const rateLimit = new Map<
  string,
  {
    count: number;
    resetAt: number;
  }
>();

function getClientIdentifier(request: NextRequest) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "development-client"
  );
}

export async function GET(request: NextRequest) {
  try {
    // ------------------------------------------
    // CITY
    // ------------------------------------------

    const city = request.nextUrl.searchParams.get("city")?.trim();

    if (!city) {
      return NextResponse.json(
        { error: "City is required." },
        { status: 400 }
      );
    }

    if (city.length > 80) {
      return NextResponse.json(
        { error: "City name is too long." },
        { status: 400 }
      );
    }

    // ------------------------------------------
    // RATE LIMIT
    // ------------------------------------------

    const identifier = getClientIdentifier(request);
    const now = Date.now();

    const existingLimit = rateLimit.get(identifier);

    if (!existingLimit || now > existingLimit.resetAt) {
      rateLimit.set(identifier, {
        count: 1,
        resetAt: now + RATE_WINDOW,
      });
    } else {
      existingLimit.count += 1;

      if (existingLimit.count > MAX_REQUESTS) {
        return NextResponse.json(
          {
            error: "Too many requests. Please try again later.",
          },
          {
            status: 429,
            headers: {
              "Retry-After": "60",
            },
          }
        );
      }
    }

    // ------------------------------------------
    // CACHE
    // ------------------------------------------

    const cacheKey = city.toLowerCase();

    const cached = cache.get(cacheKey);

    if (cached && cached.expiresAt > now) {
      return NextResponse.json(
        {
          ...cached.data,
          cached: true,
        },
        {
          headers: {
            "Cache-Control": "private, max-age=60",
            "X-Weather-Cache": "HIT",
          },
        }
      );
    }

    // ------------------------------------------
    // API KEY
    // ------------------------------------------

    const apiKey = process.env.WEATHER_API_KEY;

    if (!apiKey) {
      console.error("WEATHER_API_KEY is missing.");

      return NextResponse.json(
        {
          error: "Weather service is not configured.",
        },
        { status: 500 }
      );
    }

    // ------------------------------------------
    // GEOCODING
    // ------------------------------------------

    const geoUrl =
      `https://api.openweathermap.org/geo/1.0/direct` +
      `?q=${encodeURIComponent(city)}` +
      `&limit=1` +
      `&appid=${apiKey}`;

    const geoResponse = await fetch(geoUrl, {
      cache: "no-store",
    });

    if (!geoResponse.ok) {
      const errorText = await geoResponse.text();

      console.error("OpenWeather geocoding error:", errorText);

      return NextResponse.json(
        {
          error: "Unable to find this location.",
        },
        { status: 502 }
      );
    }

    const locations = await geoResponse.json();

    if (!locations?.length) {
      return NextResponse.json(
        {
          error: `Could not find "${city}".`,
        },
        { status: 404 }
      );
    }

    const location = locations[0];

    // ------------------------------------------
    // CURRENT WEATHER
    // ------------------------------------------

    const currentUrl =
      `https://api.openweathermap.org/data/2.5/weather` +
      `?lat=${location.lat}` +
      `&lon=${location.lon}` +
      `&units=metric` +
      `&appid=${apiKey}`;

    const currentResponse = await fetch(currentUrl, {
      cache: "no-store",
    });

    if (!currentResponse.ok) {
      const errorText = await currentResponse.text();

      console.error("OpenWeather current weather error:", errorText);

      return NextResponse.json(
        {
          error: "Weather provider request failed.",
        },
        { status: 502 }
      );
    }

    const current = await currentResponse.json();

    // ------------------------------------------
    // 5 DAY / 3 HOUR FORECAST
    // ------------------------------------------

    const forecastUrl =
      `https://api.openweathermap.org/data/2.5/forecast` +
      `?lat=${location.lat}` +
      `&lon=${location.lon}` +
      `&units=metric` +
      `&appid=${apiKey}`;

    const forecastResponse = await fetch(forecastUrl, {
      cache: "no-store",
    });

    if (!forecastResponse.ok) {
      const errorText = await forecastResponse.text();

      console.error("OpenWeather forecast error:", errorText);

      return NextResponse.json(
        {
          error: "Weather forecast request failed.",
        },
        { status: 502 }
      );
    }

    const forecast = await forecastResponse.json();

    // ------------------------------------------
    // HOURLY DATA
    //
    // Free API provides 3-hour intervals.
    // We expose the available forecast points.
    // ------------------------------------------

    const hourly = (forecast.list ?? []).map((item: any) => ({
      time: item.dt,
      temperature: Math.round(item.main?.temp ?? 0),
      feelsLike: Math.round(item.main?.feels_like ?? 0),
      precipitationProbability: Math.round(
        (item.pop ?? 0) * 100
      ),
      windSpeed: Math.round(
        (item.wind?.speed ?? 0) * 3.6
      ),
      windDirection: item.wind?.deg ?? 0,
      condition:
        item.weather?.[0]?.main ?? "Unknown",
      description:
        item.weather?.[0]?.description ?? "",
      icon:
        item.weather?.[0]?.icon ?? "01d",
    }));

    // ------------------------------------------
    // DAILY DATA
    //
    // The free forecast has 3-hour records.
    // Group them by local calendar date.
    // ------------------------------------------

    const dailyMap = new Map<string, any[]>();

    for (const item of forecast.list ?? []) {
      const date = new Date(item.dt * 1000)
        .toISOString()
        .slice(0, 10);

      if (!dailyMap.has(date)) {
        dailyMap.set(date, []);
      }

      dailyMap.get(date)!.push(item);
    }

    const daily = Array.from(dailyMap.entries())
      .slice(0, 5)
      .map(([date, items]) => {
        const temperatures = items.map(
          (item) => item.main?.temp ?? 0
        );

        const midday =
          items.find((item) =>
            new Date(item.dt * 1000)
              .toISOString()
              .includes("12:00")
          ) ?? items[Math.floor(items.length / 2)];

        const precipitationProbability = Math.max(
          ...items.map((item) =>
            Math.round((item.pop ?? 0) * 100)
          )
        );

        return {
          date: Math.floor(
            new Date(`${date}T12:00:00Z`).getTime() / 1000
          ),

          temperatureHigh: Math.round(
            Math.max(...temperatures)
          ),

          temperatureLow: Math.round(
            Math.min(...temperatures)
          ),

          feelsLike: Math.round(
            midday?.main?.feels_like ?? 0
          ),

          precipitationProbability,

          humidity: Math.round(
            midday?.main?.humidity ?? 0
          ),

          windSpeed: Math.round(
            (midday?.wind?.speed ?? 0) * 3.6
          ),

          windDirection:
            midday?.wind?.deg ?? 0,

          uvIndex: 0,

          condition:
            midday?.weather?.[0]?.main ?? "Unknown",

          description:
            midday?.weather?.[0]?.description ?? "",

          icon:
            midday?.weather?.[0]?.icon ?? "01d",
        };
      });

    // ------------------------------------------
    // NORMALIZED RESPONSE
    // ------------------------------------------

    const normalized = {
      location: {
        name: location.name,
        country: location.country,
        state: location.state ?? null,
        latitude: location.lat,
        longitude: location.lon,
      },

      current: {
        temperature: Math.round(
          current.main?.temp ?? 0
        ),

        feelsLike: Math.round(
          current.main?.feels_like ?? 0
        ),

        humidity:
          current.main?.humidity ?? 0,

        pressure:
          current.main?.pressure ?? 0,

        visibility: Math.round(
          (current.visibility ?? 0) / 1000
        ),

        windSpeed: Math.round(
          (current.wind?.speed ?? 0) * 3.6
        ),

        windDirection:
          current.wind?.deg ?? 0,

        precipitationProbability: 0,

        uvIndex: 0,

        condition:
          current.weather?.[0]?.main ?? "Unknown",

        description:
          current.weather?.[0]?.description ?? "",

        icon:
          current.weather?.[0]?.icon ?? "01d",
      },

      hourly,

      daily,

      sun: {
        sunrise: current.sys?.sunrise ?? 0,
        sunset: current.sys?.sunset ?? 0,
      },

      cached: false,

      fetchedAt: new Date().toISOString(),
    };

    // ------------------------------------------
    // STORE CACHE
    // ------------------------------------------

    cache.set(cacheKey, {
      data: normalized,
      expiresAt: now + CACHE_TTL,
    });

    return NextResponse.json(normalized, {
      headers: {
        "Cache-Control": "private, max-age=60",
        "X-Weather-Cache": "MISS",
      },
    });
  } catch (error) {
    console.error("Weather API error:", error);

    return NextResponse.json(
      {
        error: "Something went wrong while loading weather data.",
        details:
          error instanceof Error
            ? error.message
            : String(error),
      },
      { status: 500 }
    );
  }
}