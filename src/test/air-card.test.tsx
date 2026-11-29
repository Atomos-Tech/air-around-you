import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { EMPTY_ENVIRONMENT, type Environment } from "@/data/air-quality";
import { WORLD_CITIES } from "@/data/cities";
import { useEnvironment } from "@/hooks/useEnvironment";
import { Route } from "@/routes/index";

vi.mock("@/components/AirGlobe", () => ({ default: () => null }));
vi.mock("@/hooks/useEnvironment", () => ({ useEnvironment: vi.fn() }));

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

function openApp() {
  const Home = Route.options.component;
  if (!Home) throw new Error("The home route has no component");
  return render(<Home />);
}

function stationConditions(timestamp: number, pm25 = 17): Environment {
  const reading = { source: "airnow", timestamp, area: "Central Park" } as const;
  return {
    ...EMPTY_ENVIRONMENT,
    air: { ...reading, value: 216 },
    pm25: { ...reading, value: pm25 },
  };
}

it("shows published AirNow AQI and measured PM₂.₅ with their source", () => {
  vi.mocked(useEnvironment).mockReturnValue({
    value: stationConditions(Date.now()),
    loading: false,
  });
  openApp();
  fireEvent.click(screen.getByRole("button", { name: "New Delhi" }));

  const card = within(
    screen.getByRole("complementary", { name: "Air around the selected location" }),
  );
  expect(card.getByText("216 US NowCast AQI")).toBeTruthy();
  expect(card.getByText("17")).toBeTruthy();
  expect(card.getAllByText("EPA AirNow")).toHaveLength(2);
});

it("sets Home only on explicit selection and restores the reference after reopening", () => {
  vi.mocked(useEnvironment).mockReturnValue({
    value: EMPTY_ENVIRONMENT,
    loading: false,
  });
  const firstVisit = openApp();
  fireEvent.click(screen.getByRole("button", { name: "New Delhi" }));
  expect(screen.getByText("Visiting", { exact: true })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Compare with Home" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /^Explore$/ }));
  fireEvent.click(screen.getByRole("button", { name: "Tokyo Japan" }));
  fireEvent.click(screen.getByRole("button", { name: "Set as home" }));
  expect(screen.getByText("Home", { exact: true })).toBeTruthy();
  firstVisit.unmount();

  openApp();
  fireEvent.click(screen.getByRole("button", { name: "Return home" }));
  expect(screen.getByRole("heading", { name: "Tokyo" })).toBeTruthy();
  expect(screen.getByText("Home", { exact: true })).toBeTruthy();
});

it("shows official sources and general guidance when local readings are missing", async () => {
  vi.mocked(useEnvironment).mockReturnValue({ value: EMPTY_ENVIRONMENT, loading: false });
  openApp();
  fireEvent.click(screen.getByRole("button", { name: "New Delhi" }));
  expect(screen.getByText("Air-quality index unavailable.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Air data details" }));
  const details = within(screen.getByRole("dialog", { name: "Air around New Delhi" }));
  expect(details.getByRole("link", { name: "India’s CPCB monitoring map" })).toBeTruthy();
  expect(details.queryByRole("region", { name: "PM₂.₅" })).toBeNull();
  fireEvent.click(details.getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "Today’s plan" }));
  const plan = within(screen.getByRole("dialog", { name: "Today’s air plan" }));
  expect(await plan.findByText("Current air-quality index unavailable")).toBeTruthy();
  expect(
    plan.getByRole("heading", { name: "Check the local advisory before outdoor activity" }),
  ).toBeTruthy();
});

it("compares measured PM₂.₅ for the saved Home and the city being visited", () => {
  const home = WORLD_CITIES.find((city) => city.name === "Tokyo");
  if (!home) throw new Error("Missing featured city Tokyo");
  localStorage.setItem("air-around-you.home", JSON.stringify(home));
  const now = Date.now();
  const visiting = stationConditions(now);
  const homeReadings = stationConditions(now, 12.5);
  const read = vi.mocked(useEnvironment).mockImplementation((point) => ({
    value: point?.latitude === home.latitude ? homeReadings : visiting,
    loading: false,
  }));
  read.mockClear();
  openApp();
  fireEvent.click(screen.getByRole("button", { name: "New Delhi" }));
  expect(read).not.toHaveBeenCalledWith(home);
  fireEvent.click(screen.getByRole("button", { name: "Compare with Home" }));
  const comparison = within(screen.getByRole("dialog", { name: "Compare with home" }));
  expect(comparison.getByRole("heading", { name: "Tokyo" })).toBeTruthy();
  expect(comparison.getByRole("heading", { name: "New Delhi" })).toBeTruthy();
  expect(comparison.getByText("12.5")).toBeTruthy();
  expect(comparison.getByText("17")).toBeTruthy();
  expect(comparison.getAllByText("EPA AirNow")).toHaveLength(2);
});
