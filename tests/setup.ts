import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { createElement } from "react";
import { afterEach, vi } from "vitest";

const routerPush = vi.fn();

vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "", className: "" }),
  Source_Serif_4: () => ({ variable: "", className: "" }),
}));

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    const safeProps = { ...props };
    delete safeProps.fill;
    delete safeProps.priority;
    return createElement("img", safeProps);
  },
}));

vi.mock("next/link", () => ({
  default: ({ children, ...props }: { children: React.ReactNode; [key: string]: unknown }) => createElement("a", props, children),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush, replace: routerPush, back: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

window.scrollTo = () => undefined;

// jsdom no trae IntersectionObserver: nada "entra en pantalla" salvo que la prueba instale el
// suyo (vi.stubGlobal), como hace recipe-prefetch.
if (typeof window.IntersectionObserver === "undefined") {
  class NeverIntersectingObserver {
    readonly root = null;
    readonly rootMargin = "0px";
    readonly thresholds = [0];
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  window.IntersectionObserver = NeverIntersectingObserver as unknown as typeof IntersectionObserver;
  globalThis.IntersectionObserver = window.IntersectionObserver;
}
