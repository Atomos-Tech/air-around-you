import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import * as provider from "@/data/air-quality";
import { useEnvironment } from "./useEnvironment";

const empty = provider.EMPTY_ENVIRONMENT;

function wind(): provider.WeatherReading {
  return {
    source: "nws",
    area: "Weather station",
    timestamp: Date.now(),
    windSpeed: 0,
    windFrom: null,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("cancels a previous city and ignores late results even if the provider resolves after cancellation", async () => {
  const weather = wind();
  let firstResponse!: (readings: provider.Environment) => void;
  const request = vi
    .spyOn(provider, "fetchEnvironment")
    .mockReturnValueOnce(
      new Promise((resolve) => {
        firstResponse = resolve;
      }),
    )
    .mockResolvedValue({ ...empty, weather });
  const { result, rerender, unmount } = renderHook(useEnvironment, {
    initialProps: { latitude: 40.71, longitude: -74.01 },
  });
  const oldSignal = request.mock.calls[0]?.[1];
  rerender({ latitude: 39.95, longitude: -75.16 });
  await act(async () => firstResponse(empty));
  expect(oldSignal?.aborted).toBe(true);
  expect(result.current.value.weather).toEqual(weather);
  unmount();
  expect(request.mock.calls[1]?.[1].aborted).toBe(true);
});

it("retries a failed official provider and stops on unmount", async () => {
  vi.useFakeTimers();
  const weather = wind();
  const air: provider.AirReading = {
    source: "airnow",
    area: "Station",
    value: 44,
    timestamp: Date.now(),
  };
  const request = vi
    .spyOn(provider, "fetchEnvironment")
    .mockResolvedValueOnce(empty)
    .mockResolvedValue({ ...empty, air, weather });
  const { result, unmount } = renderHook(useEnvironment, {
    initialProps: { latitude: 37.751, longitude: -122.431 },
  });
  await act(async () => {});
  expect(result.current.value.air).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(request).toHaveBeenCalledTimes(2);
  expect(result.current.value).toMatchObject({ air, weather });
  unmount();
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(request).toHaveBeenCalledTimes(2);
});

it("keeps a current official reading through an outage, then uses the labeled fallback", async () => {
  vi.useFakeTimers();
  const timestamp = Date.now() - 114 * 60_000;
  const official = { source: "airnow", area: "Official station", value: 41, timestamp } as const;
  const modeled = () => ({
    source: "cams_global" as const,
    area: "Area estimate",
    value: 51,
    timestamp: Date.now(),
  });
  vi.spyOn(provider, "fetchEnvironment")
    .mockResolvedValueOnce({ air: official, pm25: official, weather: wind() })
    .mockImplementation(async () => ({ air: modeled(), pm25: modeled(), weather: wind() }));
  const { result, unmount } = renderHook(useEnvironment, {
    initialProps: { latitude: 34.053, longitude: -118.25 },
  });
  await act(async () => {});
  expect(result.current.value.air?.source).toBe("airnow");
  await act(async () => vi.advanceTimersByTimeAsync(5 * 60_000));
  expect(result.current.value.air?.source).toBe("airnow");
  await act(async () => vi.advanceTimersByTimeAsync(5 * 60_000));
  expect(result.current.value.air?.source).toBe("cams_global");
  unmount();
});
