import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import LoginPage from "@/app/auth/login/page";
import { ForgotPasswordFlow } from "@/app/auth/forgot-password/ForgotPasswordFlow";
import { ApiError } from "@/app/auth/lib/client/api-error";
import type { PasswordRecoveryClient } from "@/app/auth/lib/client/password-recovery";

// La recuperación manda un enlace al correo: no hay código en pantalla ni datos sensibles que
// guardar en el navegador.

function makeClient(overrides: Partial<PasswordRecoveryClient> = {}): PasswordRecoveryClient {
  return {
    requestReset: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function renderFlow(client: PasswordRecoveryClient) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ForgotPasswordFlow client={client} />
    </QueryClientProvider>,
  );
}

async function submitEmail(user: ReturnType<typeof userEvent.setup>, email: string) {
  if (email) await user.type(screen.getByLabelText("Correo electrónico"), email);
  await user.click(screen.getByRole("button", { name: "Enviar enlace de recuperación" }));
}

describe("Forgot password frontend flow", () => {
  it("links from Login to the recovery page", () => {
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <LoginPage />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("link", { name: /olvidaste tu contraseña/i })).toHaveAttribute(
      "href",
      "/auth/forgot-password",
    );
  });

  it("validates the email before calling the recovery client", async () => {
    const user = userEvent.setup();
    const client = makeClient();
    renderFlow(client);

    await submitEmail(user, "");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ingresa tu correo electrónico.");

    await submitEmail(user, "no-es-correo");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ingresa un correo electrónico válido.");
    expect(client.requestReset).not.toHaveBeenCalled();
  });

  it("normalizes the email, sends the link and confirms without revealing if the account exists", async () => {
    const user = userEvent.setup();
    const client = makeClient();
    renderFlow(client);

    await submitEmail(user, "  Owner@Example.com ");

    expect(await screen.findByRole("heading", { name: "Revisa tu correo" })).toBeInTheDocument();
    expect(screen.getByText(/Si el correo está registrado/)).toBeInTheDocument();
    expect(vi.mocked(client.requestReset).mock.calls[0]?.[0]).toEqual({ email: "owner@example.com" });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("explains rate limiting", async () => {
    const user = userEvent.setup();
    const client = makeClient({
      requestReset: vi.fn().mockRejectedValue(new ApiError({ message: "Too many", status: 429 })),
    });
    renderFlow(client);

    await submitEmail(user, "owner@example.com");

    expect(await screen.findByRole("alert")).toHaveTextContent("Demasiados intentos");
    expect(screen.queryByRole("heading", { name: "Revisa tu correo" })).not.toBeInTheDocument();
  });

  it("shows a generic message for other failures without leaking server details", async () => {
    const user = userEvent.setup();
    const client = makeClient({
      requestReset: vi
        .fn()
        .mockRejectedValue(new ApiError({ message: "internal account detail", status: 500 })),
    });
    renderFlow(client);

    await submitEmail(user, "owner@example.com");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No pudimos procesar la solicitud");
    expect(alert).not.toHaveTextContent(/internal|account detail|500/i);
  });
});
