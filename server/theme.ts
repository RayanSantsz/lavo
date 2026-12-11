import "server-only";
import { cookies } from "next/headers";

const COOKIE_NAME = "lavo_theme";

export async function getThemePreference(): Promise<"light" | "dark"> {
  const store = await cookies();
  const value = store.get(COOKIE_NAME)?.value;
  return value === "dark" ? "dark" : "light";
}
