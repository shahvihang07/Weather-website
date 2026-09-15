"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  Search,
  MapPin,
  Wind,
  Droplets,
  Eye,
  Sunrise,
  Sunset,
  Navigation,
  CloudSun,
  CloudRain,
  Sun,
  Cloud,
  CloudLightning,
  LocateFixed,
} from "lucide-react";

type WeatherIconType = "sun" | "rain" | "storm" | "cloud";

type WeatherData = {
  location: {
    name: string;
    country: string;
    state: string | null;
    latitude: number;
    longitude: number;
  };
  current: {
    temperature: number;
    feelsLike: number;
    humidity: number;
    pressure: number;
    visibility: number;
    windSpeed: number;
    windDirection: number;
    precipitationProbability: number;
    uvIndex: number;
    condition: string;
    description: string;
    icon: string;
  };
  hourly: {
    time: number;
    temperature: number;
    feelsLike: number;
    precipitationProbability: number;
    windSpeed: number;
    windDirection: number;
    condition: string;
    description: string;
    icon: string;
  }[];
  daily: {
    date: number;
    temperatureHigh: number;
    temperatureLow: number;
    feelsLike: number;
    precipitationProbability: number;
    humidity: number;
    windSpeed: number;
    windDirection: number;
    uvIndex: number;
    condition: string;
    description: string;
    icon: string;
  }[];
  sun: {
    sunrise: number;
    sunset: number;
  };
  cached: boolean;
  fetchedAt: string;
};

function weatherIconType(condition: string, icon = ""): WeatherIconType {
  const value = `${condition} ${icon}`.toLowerCase();

  if (value.includes("thunder") || value.includes("storm")) return "storm";
  if (
    value.includes("rain") ||
    value.includes("drizzle") ||
    value.includes("shower")
  ) {
    return "rain";
  }
  if (
    value.includes("clear") ||
    value.includes("sunny") ||
    icon.startsWith("01")
  ) {
    return "sun";
  }
  return "cloud";
}

function formatHour(timestamp: number) {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    hour12: true,
  }).format(new Date(timestamp * 1000));
}

function formatDay(timestamp: number, index: number) {
  if (index === 0) return "Today";

  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
  }).format(new Date(timestamp * 1000));
}

function formatTime(timestamp: number) {
  if (!timestamp) return "--:--";

  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(timestamp * 1000));
}

function windDirection(degrees: number) {
  const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return directions[Math.round(degrees / 45) % 8];
}

function WeatherIcon({
  type,
  size = 30,
}: {
  type: WeatherIconType;
  size?: number;
}) {
  if (type === "sun") {
    return <Sun size={size} className="text-amber-300" />;
  }

  if (type === "rain") {
    return <CloudRain size={size} className="text-blue-300" />;
  }

  if (type === "storm") {
    return <CloudLightning size={size} className="text-purple-300" />;
  }

  return <CloudSun size={size} className="text-slate-200" />;
}

function FloatingCloud({
  className,
  scale = 1,
}: {
  className: string;
  scale?: number;
}) {
  return (
    <div
      className={`absolute opacity-[0.08] blur-[1px] ${className}`}
      style={{ transform: `scale(${scale})` }}
    >
      <Cloud size={180} strokeWidth={1} />
    </div>
  );
}

export default function Home() {
  const supabase = createClient();
  const [user, setUser] = useState<any>(null);

useEffect(() => {
  supabase.auth.getUser().then(({ data }) => {
    setUser(data.user);
  });

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    setUser(session?.user ?? null);
  });

  return () => subscription.unsubscribe();
}, []);

const handleGoogleSignIn = async () => {
  await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${window.location.origin}/auth/callback`,
    },
  });
};

const saveLocation = async () => {
  if (!user || !weather) return;

  const { data: existing } = await supabase
    .from("saved_locations")
    .select("id")
    .eq("user_id", user.id)
    .eq("city", weather.location.name)
    .maybeSingle();

  if (existing) {
    console.log("Location already saved!");
    return;
  }

  const { error } = await supabase.from("saved_locations").insert({
    user_id: user.id,
    city: weather.location.name,
    latitude: weather.location.latitude,
    longitude: weather.location.longitude,
  });

  if (error) {
    console.error(
      "Error saving location:",
      error.message,
      error.code,
      error.details,
      error.hint
    );
    return;
  }

  console.log("Location saved!");
};
  const [city, setCity] = useState("Mumbai");
  const [search, setSearch] = useState("");
  const [mounted, setMounted] = useState(false);
  const [savedLocations, setSavedLocations] = useState<
  { id: string; city: string }[]
>([]);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadWeather(cityName: string) {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/weather?city=${encodeURIComponent(cityName)}`,
        { cache: "no-store" }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.error || "Unable to load weather.");
      }

      setWeather(data);
      setCity(data.location.name);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading weather."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setMounted(true);
    loadWeather("Mumbai");
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();

    const nextCity = search.trim();
    if (!nextCity) return;

    setSearch("");
    loadWeather(nextCity);
  };

  const hourly = useMemo(() => {
    if (!weather) return [];
    return weather.hourly.slice(0, 8);
  }, [weather]);

  const daily = useMemo(() => {
    if (!weather) return [];
    return weather.daily;
  }, [weather]);

  const current = weather?.current;
  const today = daily[0];

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#07111f] text-white">
      {/* =====================================================
          ANIMATED WEATHER BACKGROUND
      ====================================================== */}

      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,#2563eb_0%,#102a4c_32%,#07111f_72%)]" />

        <div className="absolute -left-40 -top-40 h-[500px] w-[500px] rounded-full bg-blue-500/20 blur-[120px] animate-pulse" />

        <div className="absolute right-[-100px] top-[-100px] h-[450px] w-[450px] rounded-full bg-cyan-300/10 blur-[100px]" />

        <FloatingCloud
          className="left-[5%] top-[12%] animate-cloud-one"
          scale={1.1}
        />

        <FloatingCloud
          className="right-[5%] top-[30%] animate-cloud-two"
          scale={0.8}
        />

        <FloatingCloud
          className="left-[30%] top-[45%] animate-cloud-three"
          scale={0.55}
        />

        <div className="stars" />
      </div>

      {/* =====================================================
          CONTENT
      ====================================================== */}

      <div className="relative z-10 mx-auto max-w-7xl px-5 py-6 sm:px-8 lg:px-10">
        {/* HEADER */}

       <header className="flex items-center justify-between">
  <div className="flex items-center gap-3">

    <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-white/10 backdrop-blur-xl">
      <CloudSun size={23} className="text-cyan-300" />
    </div>

    <div>
      <p className="text-sm font-semibold tracking-[0.2em] text-white">
        PHOENIX
      </p>

      <p className="text-[10px] uppercase tracking-[0.25em] text-white/40">
        Weather Intelligence
      </p>
    </div>

  </div>

  <div className="hidden items-center gap-3 sm:flex">

    <button
      type="button"
      onClick={() => loadWeather(city)}
      disabled={loading}
      className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/70 backdrop-blur-xl transition hover:bg-white/10 disabled:opacity-50"
    >
      <span className="flex items-center gap-2">
        <LocateFixed size={15} />
        Refresh weather
      </span>
    </button>

    {user ? (
  <div className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/70 backdrop-blur-xl">
    {user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      "Signed in"}
  </div>
) : (
  <button
    type="button"
    onClick={handleGoogleSignIn}
    className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/70 backdrop-blur-xl transition hover:bg-white/10"
  >
    Sign in with Google
  </button>
)}

  </div>
</header>

        {/* SEARCH */}

        <div className="mt-8 flex justify-center">
          <form onSubmit={handleSearch} className="w-full max-w-2xl">
            <div className="group relative">
              <Search
                size={20}
                className="absolute left-5 top-1/2 -translate-y-1/2 text-white/40 transition group-focus-within:text-cyan-300"
              />

              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search city..."
                disabled={loading}
                className="h-14 w-full rounded-2xl border border-white/10 bg-white/[0.07] pl-14 pr-5 text-sm text-white outline-none backdrop-blur-2xl transition placeholder:text-white/30 focus:border-cyan-300/30 focus:bg-white/[0.1] disabled:opacity-70"
              />

              <div className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-white/30 sm:block">
                ENTER
              </div>
            </div>
          </form>
        </div>

        {/* ERROR */}

        {error && (
          <div className="mx-auto mt-5 max-w-2xl rounded-2xl border border-red-300/15 bg-red-400/[0.08] px-4 py-3 text-center text-sm text-red-200">
            {error}
          </div>
        )}

        {/* HERO */}

        <section
          className={`mx-auto mt-10 max-w-5xl text-center transition-all duration-1000 ${
            mounted
              ? "translate-y-0 opacity-100"
              : "translate-y-5 opacity-0"
          }`}
        >
          <div className="flex items-center justify-center gap-2 text-white/50">
  <MapPin size={15} />

  <span className="text-sm">
    {weather
      ? `${weather.location.name}, ${weather.location.country}`
      : city}
  </span>

  <span className="mx-1 h-1 w-1 rounded-full bg-white/30" />

  <span className="text-sm">
    {weather
      ? new Intl.DateTimeFormat("en-IN", {
          weekday: "short",
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        }).format(new Date())
      : "Loading..."}
  </span>

  {user && weather && (
    <button
      type="button"
      onClick={saveLocation}
      className="ml-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/70 transition hover:bg-white/10"
    >
      Save Location
    </button>
  )}
</div>
          <div className="mt-6 flex items-center justify-center gap-5">
            <div className="animate-float">
              <WeatherIcon
                type={
                  current
                    ? weatherIconType(current.condition, current.icon)
                    : "cloud"
                }
                size={85}
              />
            </div>

            <div className="text-left">
              <div className="flex items-start">
                <span className="text-[100px] font-extralight leading-none tracking-[-0.08em] sm:text-[130px]">
                  {loading && !current ? "—" : current?.temperature ?? "—"}
                </span>
                <span className="mt-2 text-4xl font-light text-white/60">
                  °
                </span>
              </div>
            </div>
          </div>

          <h1 className="mt-2 text-2xl font-medium tracking-tight">
            {loading && !current
              ? "Loading weather..."
              : current?.condition || "Unknown"}
          </h1>

          <p className="mt-2 text-sm text-white/45">
            Feels like{" "}
            <span className="text-white/70">
              {current?.feelsLike ?? "—"}°
            </span>
            <span className="mx-2 text-white/20">•</span>
            High {today?.temperatureHigh ?? "—"}°
            <span className="mx-2 text-white/20">•</span>
            Low {today?.temperatureLow ?? "—"}°
          </p>
        </section>

        {/* HOURLY FORECAST */}

        <section className="mt-12">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-white/40">
                Forecast
              </p>
              <h2 className="mt-1 text-lg font-medium">Hourly</h2>
            </div>

            <span className="text-xs text-cyan-300/70">
              3-hour intervals
            </span>
          </div>

          <div className="hide-scrollbar flex gap-3 overflow-x-auto pb-2">
            {loading && hourly.length === 0 ? (
              <div className="w-full rounded-2xl border border-white/[0.07] bg-white/[0.04] p-5 text-center text-sm text-white/40">
                Loading forecast...
              </div>
            ) : (
              hourly.map((item, index) => (
                <div
                  key={`${item.time}-${index}`}
                  className={`min-w-[100px] rounded-2xl border p-4 text-center backdrop-blur-xl transition-all duration-300 ${
                    index === 0
                      ? "border-cyan-300/20 bg-cyan-300/[0.10] shadow-[0_0_30px_rgba(34,211,238,0.08)]"
                      : "border-white/[0.07] bg-white/[0.04] hover:bg-white/[0.08]"
                  }`}
                >
                  <p className="text-xs text-white/45">
                    {index === 0 ? "Now" : formatHour(item.time)}
                  </p>

                  <div className="my-4 flex justify-center">
                    <WeatherIcon
                      type={weatherIconType(item.condition, item.icon)}
                      size={28}
                    />
                  </div>

                  <p className="text-lg font-medium">
                    {item.temperature}°
                  </p>

                  {item.precipitationProbability > 0 && (
                    <p className="mt-1 text-[10px] text-blue-300/70">
                      {item.precipitationProbability}% rain
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {/* MAIN GRID */}

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
          {/* FORECAST */}

          <section className="rounded-3xl border border-white/[0.08] bg-white/[0.045] p-5 backdrop-blur-2xl sm:p-6">
            <div className="mb-5">
              <p className="text-xs uppercase tracking-[0.2em] text-white/35">
                Extended
              </p>
              <h2 className="mt-1 text-lg font-medium">
                {daily.length}-Day Forecast
              </h2>
            </div>

            <div className="space-y-1">
              {daily.map((item, index) => (
                <div
                  key={`${item.date}-${index}`}
                  className={`grid grid-cols-[60px_45px_1fr_auto] items-center gap-3 rounded-2xl px-3 py-3 transition hover:bg-white/[0.05] ${
                    index === 0 ? "bg-white/[0.04]" : ""
                  }`}
                >
                  <span
                    className={`text-sm ${
                      index === 0
                        ? "font-medium text-white"
                        : "text-white/50"
                    }`}
                  >
                    {formatDay(item.date, index)}
                  </span>

                  <WeatherIcon
                    type={weatherIconType(item.condition, item.icon)}
                    size={24}
                  />

                  <span className="hidden text-sm text-white/40 sm:block">
                    {item.condition}
                  </span>

                  <div className="flex items-center gap-3 text-sm">
                    <span className="font-medium">
                      {item.temperatureHigh}°
                    </span>
                    <span className="text-white/30">
                      {item.temperatureLow}°
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* WEATHER DETAILS */}

          <section>
            <div className="mb-5">
              <p className="text-xs uppercase tracking-[0.2em] text-white/35">
                Conditions
              </p>
              <h2 className="mt-1 text-lg font-medium">
                Weather Details
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Detail
                icon={<Wind size={20} />}
                label="Wind"
                value={`${current?.windSpeed ?? "—"} km/h`}
                sub={current ? windDirection(current.windDirection) : "—"}
              />

              <Detail
                icon={<Droplets size={20} />}
                label="Humidity"
                value={`${current?.humidity ?? "—"}%`}
                sub={
                  current
                    ? current.humidity >= 70
                      ? "High"
                      : current.humidity >= 40
                        ? "Moderate"
                        : "Low"
                    : "—"
                }
              />

              <Detail
                icon={<Navigation size={20} />}
                label="Pressure"
                value={`${current?.pressure ?? "—"}`}
                sub="hPa"
              />

              <Detail
                icon={<Eye size={20} />}
                label="Visibility"
                value={`${current?.visibility ?? "—"} km`}
                sub={
                  current
                    ? current.visibility >= 10
                      ? "Excellent"
                      : current.visibility >= 5
                        ? "Good"
                        : "Limited"
                    : "—"
                }
              />

              <Detail
                icon={<Sun size={20} />}
                label="UV Index"
                value={
                  current?.uvIndex
                    ? `${current.uvIndex}`
                    : "N/A"
                }
                sub={
                  current?.uvIndex
                    ? current.uvIndex >= 6
                      ? "High"
                      : current.uvIndex >= 3
                        ? "Moderate"
                        : "Low"
                    : "Unavailable"
                }
              />

              <Detail
                icon={<Droplets size={20} />}
                label="Rain"
                value={`${current?.precipitationProbability ?? 0}%`}
                sub="Chance"
              />
            </div>
          </section>
        </div>

        {/* SUN + FOOTER */}

        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          <SunCard
            icon={<Sunrise size={24} className="text-amber-300" />}
            title="Sunrise"
            value={weather ? formatTime(weather.sun.sunrise) : "--:--"}
            progress="18%"
          />

          <SunCard
            icon={<Sunset size={24} className="text-orange-300" />}
            title="Sunset"
            value={weather ? formatTime(weather.sun.sunset) : "--:--"}
            progress="72%"
          />
        </section>

        <footer className="py-10 text-center text-xs text-white/20">
          Phoenix Weather Intelligence
          <span className="mx-2">•</span>
          Data updates automatically
          {weather?.cached && (
            <>
              <span className="mx-2">•</span>
              Cached
            </>
          )}
        </footer>
      </div>

      {/* CSS animation definitions */}

      <style jsx global>{`
        .animate-float {
          animation: float 4s ease-in-out infinite;
        }

        .animate-cloud-one {
          animation: cloudOne 28s ease-in-out infinite alternate;
        }

        .animate-cloud-two {
          animation: cloudTwo 34s ease-in-out infinite alternate;
        }

        .animate-cloud-three {
          animation: cloudThree 40s ease-in-out infinite alternate;
        }

        @keyframes float {
          0%,
          100% {
            transform: translateY(0px);
          }

          50% {
            transform: translateY(-10px);
          }
        }

        @keyframes cloudOne {
          from {
            transform: translateX(-20px);
          }

          to {
            transform: translateX(80px);
          }
        }

        @keyframes cloudTwo {
          from {
            transform: translateX(40px);
          }

          to {
            transform: translateX(-70px);
          }
        }

        @keyframes cloudThree {
          from {
            transform: translateX(-40px);
          }

          to {
            transform: translateX(60px);
          }
        }

        .stars {
          position: absolute;
          inset: 0;
          opacity: 0.25;
          background-image:
            radial-gradient(circle, white 1px, transparent 1px),
            radial-gradient(circle, white 1px, transparent 1px);
          background-position:
            0 0,
            70px 90px;
          background-size:
            140px 140px,
            190px 190px;
          mask-image: linear-gradient(
            to bottom,
            black,
            transparent 70%
          );
        }

        .hide-scrollbar {
          scrollbar-width: none;
        }

        .hide-scrollbar::-webkit-scrollbar {
          display: none;
        }
      `}</style>
    </main>
  );
}

function Detail({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.04] p-4 backdrop-blur-xl transition hover:-translate-y-0.5 hover:bg-white/[0.07]">
      <div className="flex items-center justify-between">
        <span className="text-white/40">{icon}</span>
        <span className="text-[10px] uppercase tracking-wider text-white/25">
          {label}
        </span>
      </div>

      <div className="mt-5">
        <p className="text-xl font-medium">{value}</p>
        <p className="mt-1 text-xs text-white/35">{sub}</p>
      </div>
    </div>
  );
}

function SunCard({
  icon,
  title,
  value,
  progress,
}: {
  icon: React.ReactNode;
  title: string;
  value: string;
  progress: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.04] p-5 backdrop-blur-xl">
      <div className="flex items-center gap-3">
        {icon}

        <div>
          <p className="text-xs text-white/35">{title}</p>
          <p className="mt-1 text-sm font-medium">{value}</p>
        </div>
      </div>

      <div className="mt-5 h-1 overflow-hidden rounded-full bg-white/5">
        <div
          className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-400"
          style={{ width: progress }}
        />
      </div>
    </div>
  );
}
