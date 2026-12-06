import { QueryClient } from "@tanstack/react-query";
import { z } from "zod";

export const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
const applicationsEndpoint = import.meta.env.VITE_APPLICATIONS_ENDPOINT?.replace(/\/$/, "");
const apiRoot = applicationsEndpoint?.replace(/\/applications$/, "");
export const dashboardApiRoot = import.meta.env.VITE_API_ROOT?.replace(/\/+$/, "") || apiRoot;
export const currency = import.meta.env.VITE_CURRENCY || "EGP";

const validationError = z.object({ detail: z.union([
  z.string(), z.object({ message: z.string() }),
  z.array(z.object({ loc: z.array(z.union([z.string(), z.number()])), msg: z.string() })),
]) });

export async function request<T>(url: string, schema: z.ZodType<T>, options: RequestInit = {}): Promise<T> {
  const timeout = AbortSignal.timeout(15000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  try {
    const response = await fetch(url, { ...options, signal, cache: "no-store" });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const parsed = validationError.safeParse(body);
      if (parsed.success) {
        const detail = parsed.data.detail;
        if (Array.isArray(detail)) {
          throw new Error(detail.map(issue =>
            [issue.loc.filter(part => part !== "body").join("."), issue.msg].filter(Boolean).join(": ")
          ).join("; "));
        }
        throw new Error(typeof detail === "string" ? detail : detail.message);
      }
      throw new Error("Request failed (HTTP " + response.status + ").");
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new Error("The API returned an unexpected response. Check the backend contract.");
    return parsed.data;
  } catch (error) {
    if (timeout.aborted) throw new Error("The server took too long to respond. Please retry.");
    throw error;
  }
}
