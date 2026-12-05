import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

/**
 * Tell Next.js this handler must run per request, so Cache Components never prerenders a GET.
 * Next's own prerender signals are rethrown; any other failure is ignored because the handler
 * can still answer correctly without it.
 */
export async function runPerRequest(): Promise<void> {
  try {
    await connection();
  } catch (error) {
    unstable_rethrow(error);
  }
}
